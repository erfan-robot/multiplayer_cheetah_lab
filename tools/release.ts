// Linux x86_64 and static Web local test artifacts only. No deployment, no registration and no cloud credentials.
// Trusted, pinned archives are verified before any extraction.
type Asset = { name: string; url: string; bytes: number; sha256: string };
type Lock = {
  schemaVersion: number;
  target: string;
  godotVersion: string;
  purrVersion: string;
  downloads: Asset[];
  installed: Record<string, string>;
};
const root = Deno.cwd();
const cache = root + "/.release";
const downloads = cache + "/downloads";
const toolchain = cache + "/toolchain";
const work = cache + "/work";
const editor = toolchain + "/godot/Godot_v4.7.2-stable_linux.x86_64";
const purr = toolchain + "/purr/bin/purr";
const lock: Lock = JSON.parse(
  await Deno.readTextFile("release/toolchain.lock.json"),
);
const decoder = new TextDecoder();
const encoder = new TextEncoder();
const paths = [
  "addons",
  "lab",
  "modules",
  "project.godot",
  "export_presets.cfg",
];
const exists = async (path: string) => {
  try {
    await Deno.lstat(path);
    return true;
  } catch (e) {
    if (e instanceof Deno.errors.NotFound) return false;
    throw e;
  }
};
async function regular(path: string) {
  const stat = await Deno.lstat(path);
  if (!stat.isFile || stat.isSymlink) {
    throw Error("Not a regular file: " + path);
  }
  return stat;
}
async function directory(path: string) {
  await Deno.mkdir(path, { recursive: true });
  const stat = await Deno.lstat(path);
  if (!stat.isDirectory || stat.isSymlink) {
    throw Error("Not a regular directory: " + path);
  }
}
async function run(
  command: string,
  args: string[],
  opts: {
    cwd?: string;
    env?: Record<string, string>;
    quiet?: boolean;
    timeout?: number;
    strict?: boolean;
  } = {},
) {
  const child = new Deno.Command(command, {
    args,
    cwd: opts.cwd,
    env: opts.env,
    clearEnv: opts.env !== undefined,
    stdin: "null",
    stdout: "piped",
    stderr: "piped",
  }).spawn();
  let expired = false;
  const timer = setTimeout(() => {
    expired = true;
    try {
      child.kill("SIGKILL");
    } catch { /* exited */ }
  }, opts.timeout ?? 300000);
  let result: Deno.CommandOutput;
  try {
    result = await child.output();
  } finally {
    clearTimeout(timer);
  }
  const stdout = decoder.decode(result.stdout),
    stderr = decoder.decode(result.stderr);
  if (!opts.quiet || !result.success || expired) {
    if (stdout) console.log(stdout.trimEnd());
    if (stderr) console.error(stderr.trimEnd());
  }
  if (expired || !result.success) {
    throw Error(command + (expired ? " timed out" : " exited " + result.code));
  }
  if (
    opts.strict &&
    /(?:^|\n)(?:ERROR:|WARNING:|SCRIPT ERROR:|FAIL )/.test(
      (stdout + "\n" + stderr).replace(/\x1b\[[0-9;]*m/g, ""),
    )
  ) throw Error(command + " produced failure diagnostics");
  return stdout;
}
async function removeOwnedTree(path: string): Promise<void> {
  const stat = await Deno.lstat(path);
  if (stat.isSymlink) {
    throw Error("Unexpected symlink in disposable build tree: " + path);
  }
  if (stat.isDirectory) {
    for await (const entry of Deno.readDir(path)) {
      await removeOwnedTree(path + "/" + entry.name);
    }
  } else if (!stat.isFile) {
    throw Error("Unexpected file type in disposable build tree: " + path);
  }
  await Deno.remove(path);
}
async function sha256(path: string) {
  await regular(path);
  const out = await run("sha256sum", ["--", path], { quiet: true });
  const value = out.split(/\s+/)[0];
  if (!/^[a-f0-9]{64}$/.test(value)) throw Error("Invalid SHA256 result");
  return value;
}
async function verify(path: string, hash: string, bytes?: number) {
  const stat = await regular(path);
  if (bytes !== undefined && stat.size !== bytes) {
    throw Error("Incorrect byte count: " + path);
  }
  if (await sha256(path) !== hash) throw Error("Checksum mismatch: " + path);
}
function verifyLock() {
  if (
    Deno.build.os !== "linux" || Deno.build.arch !== "x86_64" ||
    lock.schemaVersion !== 1 || lock.target !== "linux-x86_64" ||
    lock.godotVersion !== "4.7.2.stable" || lock.purrVersion !== "0.56.0"
  ) throw Error("Only pinned Linux x86_64 host is supported");
  const names = [
    "godot.zip",
    "purr.zip",
    "templates.tpz",
    "GODOT-LICENSE.txt",
    "GODOT-COPYRIGHT.txt",
  ];
  if (
    lock.downloads.length !== names.length ||
    lock.downloads.some((asset, i) =>
      asset.name !== names[i] || !asset.url.startsWith("https://") ||
      !Number.isSafeInteger(asset.bytes) || !/^[a-f0-9]{64}$/.test(asset.sha256)
    )
  ) throw Error("Invalid toolchain lock");
}
async function verifyInstalled() {
  for (const [name, hash] of Object.entries(lock.installed)) {
    await verify(toolchain + "/" + name, hash);
  }
}
async function setup() {
  verifyLock();
  await directory(cache);
  await directory(downloads);
  for (const a of lock.downloads) {
    const dest = downloads + "/" + a.name;
    if (!await exists(dest)) {
      const part = dest + ".part";
      if (await exists(part)) {
        throw Error("Remove interrupted download explicitly: " + part);
      }
      await run("curl", [
        "--fail",
        "--silent",
        "--show-error",
        "--location",
        "--proto",
        "=https",
        "--proto-redir",
        "=https",
        "--retry",
        "2",
        "--connect-timeout",
        "20",
        "--max-time",
        "300",
        a.url,
        "--output",
        part,
      ], { timeout: 320000 });
      await verify(part, a.sha256, a.bytes);
      await Deno.rename(part, dest);
    }
    await verify(dest, a.sha256, a.bytes);
  }
  if (await exists(toolchain)) {
    await verifyInstalled();
    console.log("Pinned toolchain already verified.");
    return;
  }
  const stage = await Deno.makeTempDir({ dir: cache, prefix: "install-" });
  try {
    await directory(stage + "/godot");
    await directory(stage + "/purr");
    await directory(stage + "/templates");
    await run("unzip", [
      "-q",
      downloads + "/godot.zip",
      "-d",
      stage + "/godot",
    ]);
    await run("unzip", ["-q", downloads + "/purr.zip", "-d", stage + "/purr"]);
    await run("unzip", [
      "-q",
      "-j",
      downloads + "/templates.tpz",
      "templates/linux_release.x86_64",
      "templates/web_nothreads_release.zip",
      "templates/version.txt",
      "-d",
      stage + "/templates",
    ]);
    for (const [name, hash] of Object.entries(lock.installed)) {
      await verify(stage + "/" + name, hash);
    }
    await Deno.chmod(stage + "/godot/Godot_v4.7.2-stable_linux.x86_64", 0o755);
    await Deno.chmod(stage + "/purr/bin/purr", 0o755);
    await Deno.rename(stage, toolchain);
  } finally {
    if (await exists(stage)) await removeOwnedTree(stage);
  }
  console.log("Pinned toolchain installed and verified.");
}
async function treeCopy(from: string, to: string) {
  const stat = await Deno.lstat(from);
  if (stat.isSymlink) throw Error("Refusing symlink: " + from);
  if (stat.isFile) {
    await Deno.copyFile(from, to);
    return;
  }
  if (!stat.isDirectory) throw Error("Unexpected file type: " + from);
  await directory(to);
  for await (const e of Deno.readDir(from)) {
    await treeCopy(from + "/" + e.name, to + "/" + e.name);
  }
}
async function archiveSource(
  revision: string,
  stage: string,
  includeTests: boolean,
) {
  await directory(stage);
  const selected = includeTests ? [...paths, "tests", "deno.json"] : paths;
  const tree = await run(
    "git",
    ["ls-tree", "-r", revision, "--", ...selected],
    { quiet: true },
  );
  if (
    tree.trim().split("\n").some((line) =>
      !/^100(?:644|755) blob [a-f0-9]{40}\t/.test(line)
    )
  ) throw Error("Release source must consist of regular tracked blobs");
  const file = stage + ".tar";
  await run("git", [
    "archive",
    "--format=tar",
    "--output=" + file,
    revision,
    ...selected,
  ], { quiet: true });
  await run("tar", ["-xf", file, "-C", stage]);
  await Deno.remove(file);
}
async function localProfile(stage: string) {
  const file = stage + "/project.godot";
  let project = await Deno.readTextFile(file);
  if (
    !project.includes("[cheetah]") || /\bproject_key\s*=/.test(project) ||
    /\bhosting_mode\s*=/.test(project)
  ) {
    throw Error(
      "Unexpected linked/overridden project settings; review local profile",
    );
  }
  project = project.replace("[cheetah]", "[cheetah]\n\nhosting_mode=0"); // Player Hosted, avoids external Consensus registration.
  await Deno.writeTextFile(file, project);
}
async function environment(stage: string, profile: string) {
  const home = work + "/" + profile;
  const data = home + "/data";
  for (
    const dir of [
      home,
      home + "/config",
      home + "/cache",
      data,
      home + "/runtime",
      home + "/tmp",
    ]
  ) await directory(dir);
  await Deno.chmod(home + "/runtime", 0o700);
  // Godot ObjectDB expects this nested project-specific userdata path to exist.
  await directory(data + "/godot/app_userdata/Mimico • Cheetah Lab" + stage);
  const target = data + "/godot/export_templates/" + lock.godotVersion;
  await directory(target);
  await treeCopy(toolchain + "/templates", target);
  const denoDir = Deno.execPath().slice(0, Deno.execPath().lastIndexOf("/"));
  return {
    HOME: home,
    USER: "release",
    LANG: "C.UTF-8",
    PATH: denoDir + ":" + toolchain + "/godot:" + toolchain +
      "/purr/bin:/usr/bin:/bin",
    XDG_CONFIG_HOME: home + "/config",
    XDG_CACHE_HOME: home + "/cache",
    XDG_DATA_HOME: data,
    XDG_RUNTIME_DIR: home + "/runtime",
    TMPDIR: home + "/tmp",
    // Deno may create a Node-compatibility symlink to its executable. Keep
    // this cache outside the disposable work tree so cleanup never follows it.
    DENO_DIR: cache + "/deno-cache",
    GODOT: editor,
    PURR: purr,
  };
}
async function listFiles(
  dir: string,
  relative = "",
): Promise<{ path: string; bytes: number; sha256: string }[]> {
  const result: { path: string; bytes: number; sha256: string }[] = [];
  for await (const e of Deno.readDir(dir)) {
    const p = relative + e.name, abs = dir + "/" + e.name;
    if (e.isSymlink) throw Error("Unexpected artifact symlink: " + p);
    if (e.isDirectory) result.push(...await listFiles(abs, p + "/"));
    else if (e.isFile) {
      const stat = await regular(abs);
      if (!stat.size) throw Error("Empty artifact " + p);
      result.push({ path: p, bytes: stat.size, sha256: await sha256(abs) });
    } else throw Error("Unexpected artifact item: " + p);
  }
  return result.sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
}
async function build(
  target: "linux" | "web" = "linux",
  browser = "google-chrome",
) {
  verifyLock();
  await verifyInstalled();
  for (const a of lock.downloads.filter((a) => a.name.startsWith("GODOT-"))) {
    await verify(downloads + "/" + a.name, a.sha256, a.bytes);
  }
  const revision =
    (await run("git", ["rev-parse", "--verify", "HEAD"], { quiet: true }))
      .trim();
  if (!/^[a-f0-9]{40}$/.test(revision)) throw Error("Invalid Git revision");
  if (
    (await run("git", [
      "status",
      "--porcelain",
      "--untracked-files=normal",
      "--",
      "tools/release.ts",
      "tools/web-smoke.ts",
      "release/toolchain.lock.json",
      "deno.json",
      ...paths,
      "tests",
    ], { quiet: true })).trim()
  ) throw Error("Commit release source and tooling before building.");
  const output = root +
    (target === "web" ? "/dist/web-release/" : "/dist/release/") +
    revision.slice(0, 12);
  if (await exists(work) || await exists(output)) {
    throw Error(
      "Existing work/output: inspect and remove explicitly before a repeat build.",
    );
  }
  await directory(work);
  try {
    const test = work + "/test-project";
    const source = work + "/export-project";
    await archiveSource(revision, test, true);
    await archiveSource(revision, source, false);
    // Test the same shipped hosting setting while still using the existing native test suite.
    await localProfile(test);
    await localProfile(source);
    const started = performance.now();
    const testEnv = await environment(test, "test-home");
    const testLog = await run("deno", ["task", "test"], {
      cwd: test,
      env: testEnv,
      timeout: 360000,
      strict: true,
    });
    if (!testLog.includes("SUITE PASS")) {
      throw Error("Native suite did not produce PASS");
    }
    const testSeconds = (performance.now() - started) / 1000;
    // The test builder bakes resource values into these four tracked files.
    // Export exactly those tested values, not the pre-bake authored snapshot.
    const bakedPaths = new Set([
      "project.godot",
      "lab/main.tscn",
      "modules/player/player.tscn",
      "modules/interaction/interaction_box.tscn",
    ]);
    const runtimePaths = (await run("git", [
      "ls-tree",
      "-r",
      "--name-only",
      revision,
      "--",
      "project.godot",
      "lab",
      "modules",
    ], { quiet: true })).trim().split("\n");
    const bakedInputs: { path: string; sha256: string }[] = [];
    for (const path of runtimePaths) {
      if (bakedPaths.has(path)) {
        await regular(test + "/" + path);
        await Deno.copyFile(test + "/" + path, source + "/" + path);
        bakedInputs.push({ path, sha256: await sha256(source + "/" + path) });
      } else if (
        await sha256(test + "/" + path) !== await sha256(source + "/" + path)
      ) {
        throw Error("Unexpected test-stage mutation: " + path);
      }
    }
    if (bakedInputs.length !== bakedPaths.size) {
      throw Error("Incomplete baked input manifest");
    }
    const exportEnv = await environment(source, "export-home");
    await run(editor, ["--headless", "--path", source, "--import"], {
      cwd: source,
      env: exportEnv,
      timeout: 240000,
      strict: true,
    });
    const artifact = work + "/payload";
    await directory(artifact);
    let browserReport: unknown = null;
    if (target === "web") {
      await run(editor, [
        "--headless",
        "--path",
        source,
        "--export-release",
        "Web local test",
        artifact + "/index.html",
      ], { cwd: source, env: exportEnv, timeout: 240000, strict: true });
      for (
        const file of [
          "index.html",
          "index.js",
          "index.wasm",
          "index.pck",
          "purr-game.js",
        ]
      ) await regular(artifact + "/" + file);
      if (
        !(await Deno.readTextFile(artifact + "/index.html")).includes(
          '<script src="purr-game.js"></script>',
        )
      ) throw Error("Purr Web runtime missing from export");
      const browserDir = await Deno.makeTempDir({
        dir: cache,
        prefix: "web-browser-",
      });
      // Re-create the bounded native recording from the already-tested build.
      // Keep it in the transient browser directory, never in the payload.
      const nativeRecording = browserDir + "/native.purrrec";
      const nativeWitness = browserDir + "/native.json";
      const nativeLog = await run(editor, [
        "--headless",
        "--path",
        test,
        "--fixed-fps",
        "120",
        "--script",
        "tests/replay_probe.gd",
        "--",
        "record",
        nativeRecording,
        nativeWitness,
      ], { cwd: test, env: testEnv, timeout: 45000, strict: true });
      if (!nativeLog.split(/\r?\n/).includes("PASS replay_record")) {
        throw Error("Native cross-build recording failed");
      }
      // Build a genuine different-layout recording from a disposable copy
      // of the native test project, AFTER the exact release export is built.
      // The released project and its recorded source manifest are untouched.
      const incompatibleRecording = browserDir + "/incompatible.purrrec";
      const incompatibleWitness = browserDir + "/incompatible.json";
      const pawnPath = test + "/modules/player/pawn.gd";
      const pawn = await Deno.readTextFile(pawnPath);
      if (
        pawn.split("func _advance(delta: float) -> void:\n").length !== 2 ||
        pawn.includes("replay_layout_probe")
      ) throw Error("Unexpected layout fixture source");
      await Deno.writeTextFile(
        pawnPath,
        pawn.replace(
          "func _advance(delta: float) -> void:\n",
          "var replay_layout_probe: int = 0\n\nfunc _advance(delta: float) -> void:\n\treplay_layout_probe += 1\n",
        ),
      );
      await run(editor, [
        "--headless",
        "--path",
        test,
        "--script",
        "tests/build.gd",
      ], { cwd: test, env: testEnv, timeout: 180000, strict: true });
      const incompatibleLog = await run(editor, [
        "--headless",
        "--path",
        test,
        "--fixed-fps",
        "120",
        "--script",
        "tests/replay_probe.gd",
        "--",
        "record",
        incompatibleRecording,
        incompatibleWitness,
      ], { cwd: test, env: testEnv, timeout: 45000, strict: true });
      if (!incompatibleLog.split(/\r?\n/).includes("PASS replay_record")) {
        throw Error(
          "Different-layout native fixture did not produce a valid recording",
        );
      }
      const log = await run("deno", [
        "run",
        "--no-lock",
        "--no-npm",
        "--no-remote",
        "--allow-read=" + artifact + "," + cache,
        "--allow-write=" + cache,
        "--allow-env=PATH",
        "--allow-run=" + browser,
        "--allow-net=127.0.0.1",
        root + "/tools/web-smoke.ts",
        artifact,
        browserDir + "/profile",
        browser,
        nativeRecording,
        nativeWitness,
        incompatibleRecording,
      ], { timeout: 270000, strict: true });
      const lines = log.trim().split("\n");
      if (lines.at(-1) !== "PASS web_exported_solo") {
        throw Error("Web browser check did not pass");
      }
      browserReport = JSON.parse(lines.at(-2)!);
    } else {
      const exe = artifact + "/cheetah_lab.x86_64";
      await run(editor, [
        "--headless",
        "--path",
        source,
        "--export-release",
        "Linux local test",
        exe,
      ], { cwd: source, env: exportEnv, timeout: 240000, strict: true });
      await regular(exe);
      await regular(artifact + "/cheetah_lab.pck");
      // Run the exported binary (not the editor/project) from its own directory.
      const smokeEnv = await environment(artifact, "smoke-home");
      const smoke = await run("timeout", [
        "--signal=TERM",
        "--kill-after=5s",
        "20s",
        exe,
        "--headless",
        "--",
        "--release-smoke",
      ], {
        cwd: artifact,
        env: smokeEnv,
        timeout: 25000,
        strict: true,
      });
      if (!smoke.split(/\r?\n/).includes("PASS exported_solo")) {
        throw Error("Exported game failed to prove solo startup");
      }
    }
    await directory(artifact + "/licenses");
    await treeCopy(
      toolchain + "/purr/licenses",
      artifact + "/licenses/purr-toolchain",
    );
    await Deno.copyFile(
      source + "/addons/purr/LICENSE",
      artifact + "/licenses/PURR-SOURCE-LICENSE.txt",
    );
    for (const a of lock.downloads.filter((a) => a.name.startsWith("GODOT-"))) {
      await Deno.copyFile(
        downloads + "/" + a.name,
        artifact + "/licenses/" + a.name,
      );
    }
    await Deno.writeTextFile(
      artifact + "/README.txt",
      (target === "web"
        ? "Cheetah Lab static Web local test artifact. Serve this directory as /play/ over HTTPS or loopback HTTP; do not open index.html as file://. Solo only. No hosted server. Commit: "
        : "Cheetah Lab Linux x86_64 local test artifact. Run ./cheetah_lab.x86_64. Loopback and solo only. No relay/VM credentials, no hosted server. Commit: ") +
        revision + "\n",
    );
    const files = await listFiles(artifact);
    const manifest = {
      schemaVersion: 1,
      project: "multiplayer_cheetah_lab",
      revision,
      builtAt: new Date().toISOString(),
      target: target === "web" ? "web-wasm32-single-thread" : "linux-x86_64",
      profile: "Player Hosted; local test only",
      godot: lock.godotVersion,
      purr: lock.purrVersion,
      toolchain: lock.downloads.map(({ name, sha256, bytes }) => ({
        name,
        sha256,
        bytes,
      })),
      bakedInputs,
      verification: {
        nativeSuite: "PASS",
        testSeconds: Math.round(testSeconds * 100) / 100,
        exportedSolo: "PASS",
        ...(target === "web" ? { browser: browserReport } : {}),
      },
      files,
    };
    await Deno.writeTextFile(
      artifact + "/manifest.json",
      JSON.stringify(manifest, null, 2) + "\n",
    );
    await directory(
      root + (target === "web" ? "/dist/web-release" : "/dist/release"),
    );
    const packageDir = work + "/package";
    await directory(packageDir);
    const name = (target === "web" ? "cheetah-web-" : "cheetah-linux-x86_64-") +
      revision.slice(0, 12) + ".tar.gz";
    await run("tar", [
      "--sort=name",
      "--mtime=@0",
      "--owner=0",
      "--group=0",
      "--numeric-owner",
      "-czf",
      packageDir + "/" + name,
      "-C",
      artifact,
      ".",
    ]);
    await Deno.copyFile(
      artifact + "/manifest.json",
      packageDir + "/manifest.json",
    );
    await Deno.writeTextFile(
      packageDir + "/SHA256SUMS",
      await sha256(packageDir + "/" + name) + "  " + name + "\n",
    );
    // Independently unpack the newly created local archive and verify every file
    // against the pre-pack manifest, including executable mode.
    const unpacked = work + "/unpacked";
    await directory(unpacked);
    await run("tar", [
      "--no-same-owner",
      "-xzf",
      packageDir + "/" + name,
      "-C",
      unpacked,
    ]);
    const unpackedManifest = await Deno.readTextFile(
      unpacked + "/manifest.json",
    );
    if (
      unpackedManifest !==
        await Deno.readTextFile(packageDir + "/manifest.json")
    ) {
      throw Error("Packaged manifest mismatch");
    }
    const extracted = (await listFiles(unpacked)).filter((f) =>
      f.path !== "manifest.json"
    );
    if (JSON.stringify(extracted) !== JSON.stringify(files)) {
      throw Error("Packaged file hashes differ");
    }
    if (target === "linux") {
      const executable = await regular(unpacked + "/cheetah_lab.x86_64");
      if (executable.mode === null || (executable.mode & 0o111) === 0) {
        throw Error("Archive lost executable mode");
      }
    } else {
      await Deno.rename(unpacked, packageDir + "/play");
    }
    await Deno.rename(packageDir, output);
  } finally {
    await removeOwnedTree(work);
  }
  console.log("RELEASE PASS " + revision + " " + output);
}
if (import.meta.main) {
  try {
    const action = Deno.args[0];
    if (action === "setup") await setup();
    else if (action === "build") await build();
    else if (action === "web") {
      const browser = Deno.args[1] ?? "google-chrome";
      if (!["google-chrome", "chrome-headless-shell"].includes(browser)) {
        throw Error("Unsupported browser executable");
      }
      await build("web", browser);
    } else throw Error("Usage: release.ts setup|build|web [browser]");
  } catch (e) {
    console.error(e instanceof Error ? e.message : String(e));
    Deno.exit(1);
  }
}
