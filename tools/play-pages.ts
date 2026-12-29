// Publish only the previously verified, pinned Web export of this exact Git
// revision, not the surrounding archive, build cache, source or planning files.
const result = await new Deno.Command("git", {
  args: ["rev-parse", "--verify", "HEAD"],
  stdout: "piped",
}).output();
const revision = new TextDecoder().decode(result.stdout).trim();
if (!result.success || !/^[a-f0-9]{40}$/.test(revision)) {
  throw Error("Invalid Git revision");
}
const source = "dist/web-release/" + revision.slice(0, 12) + "/play";
const pages = "dist/cheetah-pages";
const target = pages + "/play";
const manifestName = "manifest.json";
type File = { path: string; bytes: number; sha256: string };
type Manifest = {
  schemaVersion: number;
  project: string;
  revision: string;
  target: string;
  verification: {
    nativeSuite: string;
    exportedSolo: string;
    browser: {
      smokePassed: boolean;
      external: unknown[];
      diagnostics: unknown[];
    };
  };
  files: File[];
};
async function directory(path: string) {
  const stat = await Deno.lstat(path);
  if (!stat.isDirectory || stat.isSymlink) {
    throw Error("Unsafe directory: " + path);
  }
}
async function scan(dir: string, prefix = ""): Promise<string[]> {
  await directory(dir);
  const files: string[] = [];
  for await (const entry of Deno.readDir(dir)) {
    const path = prefix + entry.name;
    if (entry.isSymlink) throw Error("Unexpected symlink: " + path);
    if (entry.isDirectory) {
      files.push(...await scan(dir + "/" + entry.name, path + "/"));
    } else if (entry.isFile) files.push(path);
    else throw Error("Unexpected entry: " + path);
  }
  return files.sort();
}
await directory(pages);
const reports = [
  ".nojekyll",
  "architecture.html",
  "architecture.json",
  "architecture.svg",
  "files.puml",
  "index.html",
  "modules.puml",
  "quality.html",
  "quality.json",
].sort();
if (JSON.stringify(await scan(pages)) !== JSON.stringify(reports)) {
  throw Error("Unexpected public report paths or existing play tree");
}
await directory(source);
const actual = await scan(source);
const manifest: Manifest = JSON.parse(
  await Deno.readTextFile(source + "/" + manifestName),
);
if (
  manifest.schemaVersion !== 1 ||
  manifest.project !== "multiplayer_cheetah_lab" ||
  manifest.revision !== revision ||
  manifest.target !== "web-wasm32-single-thread" ||
  manifest.verification.nativeSuite !== "PASS" ||
  manifest.verification.exportedSolo !== "PASS" ||
  manifest.verification.browser.smokePassed !== true ||
  manifest.verification.browser.external.length ||
  manifest.verification.browser.diagnostics.length
) {
  throw Error("Web manifest does not prove a verified Web export of HEAD");
}
const required = new Set([
  "README.txt",
  "index.apple-touch-icon.png",
  "index.audio.position.worklet.js",
  "index.audio.worklet.js",
  "index.html",
  "index.icon.png",
  "index.js",
  "index.pck",
  "index.png",
  "index.wasm",
  "licenses/GODOT-COPYRIGHT.txt",
  "licenses/GODOT-LICENSE.txt",
  "licenses/PURR-SOURCE-LICENSE.txt",
  "licenses/purr-toolchain/clang/LICENSE.TXT",
  "licenses/purr-toolchain/compiler-rt-linux/copyright",
  "licenses/purr-toolchain/fflate/LICENSE",
  "licenses/purr-toolchain/glibc/SOURCE.txt",
  "licenses/purr-toolchain/glibc/copyright",
  "licenses/purr-toolchain/linux-headers/SOURCE.txt",
  "licenses/purr-toolchain/linux-headers/copyright",
  "licenses/purr-toolchain/lld/LICENSE.TXT",
  "licenses/purr-toolchain/llvm/BLAKE3/LICENSE",
  "licenses/purr-toolchain/llvm/COPYRIGHT.regex",
  "licenses/purr-toolchain/llvm/LICENSE.TXT",
  "licenses/purr-toolchain/musl/COPYRIGHT.h",
  "licenses/purr-toolchain/purr/LICENSE",
  "licenses/purr-toolchain/stb_image/LICENSE",
  "licenses/purr-toolchain/ufbx/LICENSE",
  "licenses/purr-toolchain/ufbx/MATH-LICENSE",
  "licenses/purr-toolchain/wasi-compiler-rt/LICENSE.TXT",
  "licenses/purr-toolchain/wasi-libc/LICENSE",
  "licenses/purr-toolchain/wasi-libc/LICENSE-APACHE",
  "licenses/purr-toolchain/wasi-libc/LICENSE-APACHE-LLVM",
  "licenses/purr-toolchain/wasi-libc/LICENSE-MIT",
  "licenses/purr-toolchain/wasi-libc/cloudlibc/LICENSE",
  "licenses/purr-toolchain/wasi-libc/musl/COPYRIGHT",
  "licenses/purr-toolchain/zlib/LICENSE",
  "licenses/purr-toolchain/zstd/LICENSE",
  "purr-game.js",
]);
const hashes = new Set<string>();
const verified: File[] = [];
for (const file of manifest.files) {
  if (
    typeof file.path !== "string" ||
    !required.has(file.path) ||
    hashes.has(file.path) || !Number.isSafeInteger(file.bytes) ||
    file.bytes <= 0 ||
    !/^[a-f0-9]{64}$/.test(file.sha256)
  ) throw Error("Unexpected Web manifest file: " + file.path);
  hashes.add(file.path);
  const path = source + "/" + file.path;
  const bytes = await Deno.readFile(path);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))
    .toHex();
  if (bytes.length !== file.bytes || digest !== file.sha256) {
    throw Error("Web asset hash mismatch: " + file.path);
  }
  verified.push(file);
}
if (
  [...required].some((name) => !hashes.has(name)) ||
  JSON.stringify([...hashes, manifestName].sort()) !== JSON.stringify(actual)
) {
  throw Error("Web files do not match the public allowlist and manifest");
}
// The output starts empty. Refuse an existing play tree rather than merge
// stale assets from a different revision or unexpectedly overwrite files.
await Deno.mkdir(target);
for (const { path } of verified) {
  if (path.includes("/")) {
    await Deno.mkdir(target + "/" + path.slice(0, path.lastIndexOf("/")), {
      recursive: true,
    });
  }
  await Deno.copyFile(source + "/" + path, target + "/" + path);
}
await Deno.copyFile(source + "/" + manifestName, target + "/" + manifestName);
console.log(
  "PAGES WEB PASS " + revision + " " + (verified.length + 1) + " files",
);
