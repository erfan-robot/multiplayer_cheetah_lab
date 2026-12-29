// Deno-first equivalent of the supplied Python headless baseline runner.
// The native Godot process executes project code; never run untrusted candidates.
import { fileURLToPath } from "node:url";

export interface ProcessResult {
  success: boolean;
  code: number;
  stdout: string;
  stderr: string;
}
export interface Running {
  child: Deno.ChildProcess;
  result: Promise<ProcessResult>;
}
export type Role = "solo" | "client" | "host";
export function startProcess(
  executable: string,
  args: string[],
  cwd?: string,
): Running {
  const child = new Deno.Command(executable, {
    args,
    cwd,
    stdout: "piped",
    stderr: "piped",
  }).spawn();
  // Consume both pipes concurrently even when a host is waiting for its client.
  const result = Promise.all([
    child.status,
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
  ])
    .then(([status, stdout, stderr]) => ({
      success: status.success,
      code: status.code,
      stdout,
      stderr,
    }));
  return { child, result };
}
export async function cleanupProcess(running: Running): Promise<void> {
  try {
    running.child.kill("SIGKILL");
  } catch { /* child already exited */ }
  await running.result;
}
export async function finishProcess(
  running: Running,
  limitMs: number,
): Promise<ProcessResult> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      running.result,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("Process timeout after " + limitMs + " ms")),
          limitMs,
        );
      }),
    ]);
  } catch (error) {
    await cleanupProcess(running);
    throw error;
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}
export function processLog(result: ProcessResult): string {
  return result.stdout + (result.stderr ? "\n" + result.stderr : "");
}
export function validateResult(
  result: ProcessResult,
  role?: Role,
  requiredMarker?: string,
): string {
  const log = processLog(result);
  if (
    !result.success || result.code !== 0 || /ERROR:|WARNING:|FAIL /.test(log)
  ) {
    throw new Error("Godot failed: " + (role ?? requiredMarker ?? "setup"));
  }
  const lines = log.split(/\r?\n/);
  if (requiredMarker && !lines.includes(requiredMarker)) {
    throw new Error("Missing " + requiredMarker);
  }
  if (!role) return "";
  if (!lines.includes("PASS " + role)) throw new Error("Missing PASS " + role);
  const state = lines.find((line) => line.startsWith("STATE "));
  if (!state) throw new Error("Missing STATE " + role);
  if (role === "solo") return state;
  const digest = lines.find((line) => line.startsWith("HASH "));
  if (
    !digest || !/^HASH \d+ [a-fA-F0-9]{16}$/.test(digest) ||
    digest.endsWith("0000000000000000")
  ) {
    throw new Error("Missing or invalid confirmed HASH " + role);
  }
  return state + digest;
}
export function requirePairAgreement(host: string, client: string): void {
  if (host !== client || !host.includes("2 (")) {
    throw new Error("Different settled states or missing second player");
  }
}
export function sameTickWitness(
  result: ProcessResult,
  role: "host" | "client",
): string {
  validateResult(result, undefined, "PASS same_tick " + role);
  const lines = processLog(result).split(/\r?\n/);
  const attempts = lines.filter((line) => /^ATTEMPTS /.test(line));
  const evidence = attempts.length === 1
    ? /^ATTEMPTS \[(\d+), (\d+)\] target=(\d+) changes=1 actor=[1-9]\d*$/.exec(
      attempts[0],
    )
    : null;
  const hashes = lines.filter((line) => /^SAME_TICK_HASH /.test(line));
  if (
    !evidence || evidence[1] !== evidence[2] ||
    Number(evidence[1]) < Number(evidence[3]) ||
    hashes.length !== 1 ||
    !/^SAME_TICK_HASH \d+ [a-fA-F0-9]{16}$/.test(hashes[0]) ||
    hashes[0].endsWith("0000000000000000")
  ) {
    throw new Error(
      "Missing or invalid same-tick action/confirmed hash witness: " + role,
    );
  }
  return attempts[0] + hashes[0];
}
const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));
async function runBaseline(): Promise<void> {
  const root = new URL("../", import.meta.url);
  // Deno runner stores only transient coordination files in the ignored Godot cache.
  const cache = new URL(".godot/", root);
  await Deno.mkdir(cache, { recursive: true });
  const temp = await Deno.makeTempDir({
    dir: fileURLToPath(cache),
    prefix: "lab-test-",
  });
  const extensionList = new URL("extension_list.cfg", cache);
  const ext = "res://addons/purr/purr.gdextension";
  try {
    let list = "";
    try {
      list = await Deno.readTextFile(extensionList);
    } catch (error) {
      if (!(error instanceof Deno.errors.NotFound)) throw error;
    }
    if (!list.split(/\r?\n/).includes(ext)) {
      await Deno.writeTextFile(
        extensionList,
        (list && !list.endsWith("\n") ? "\n" : "") + ext + "\n",
        { append: true },
      );
    }
    const exe = Deno.env.get("GODOT") ?? "godot";
    const start = (...args: string[]) =>
      startProcess(
        exe,
        ["--headless", ...args],
        fileURLToPath(root),
      );
    const finish = async (
      proc: Running,
      limit = 45000,
      role?: Role,
      marker?: string,
    ) => {
      const result = await finishProcess(proc, limit);
      console.log(processLog(result));
      return validateResult(result, role, marker);
    };
    const probe = (role: Role, mode: number) =>
      start(
        "--script",
        "tests/probe.gd",
        "--",
        role,
        String(mode),
        temp + "/" + mode,
      );
    await finish(start("--import"), 240000);
    await finish(start("--script", "tests/build.gd"), 180000);
    await finish(
      start("--script", "tests/status_probe.gd"),
      45000,
      undefined,
      "PASS status",
    );
    await finish(
      start("--script", "tests/visual_projection_probe.gd"),
      45000,
      undefined,
      "PASS visual_projection",
    );
    await finish(
      start("--fixed-fps", "120", "--script", "tests/native_geometry_probe.gd"),
      45000,
      undefined,
      "PASS native_geometry",
    );
    await finish(probe("solo", 0), 45000, "solo");
    console.log("REPLAY NATIVE");
    for (const id of ["a", "b"]) {
      const recording = temp + "/replay-" + id + ".purrrec";
      const witness = temp + "/replay-" + id + ".json";
      const replay = (mode: "record" | "verify") =>
        start(
          "--fixed-fps",
          "120",
          "--script",
          "tests/replay_probe.gd",
          "--",
          mode,
          recording,
          witness,
        );
      await finish(replay("record"), 45000, undefined, "PASS replay_record");
      await finish(replay("verify"), 45000, undefined, "PASS replay_verify");
    }
    const a = await Deno.readFile(temp + "/replay-a.purrrec");
    const b = await Deno.readFile(temp + "/replay-b.purrrec");
    if (
      a.length === 0 || a.length !== b.length ||
      !a.every((byte, i) => byte === b[i])
    ) {
      throw new Error("Independent native recordings differ");
    }
    if (
      await Deno.readTextFile(temp + "/replay-a.json") !==
        await Deno.readTextFile(temp + "/replay-b.json")
    ) throw new Error("Independent replay state witnesses differ");
    console.log("PASS replay_pair");
    for (let mode = 0; mode < 5; mode++) {
      console.log("MODE", mode);
      const host = probe("host", mode);
      try {
        await sleep(1300);
        const clientState = await finish(
          probe("client", mode),
          45000,
          "client",
        );
        const hostState = await finish(host, 45000, "host");
        requirePairAgreement(hostState, clientState);
      } finally {
        await cleanupProcess(host);
      }
    }
    console.log("SAME_TICK LATENCY");
    const competing = (role: "host" | "client") =>
      start(
        "--script",
        "tests/same_tick_probe.gd",
        "--",
        role,
        temp + "/same-tick",
      );
    const simultaneousHost = competing("host");
    try {
      await sleep(1300);
      const clientResult = await finishProcess(competing("client"), 45000);
      console.log(processLog(clientResult));
      const hostResult = await finishProcess(simultaneousHost, 45000);
      console.log(processLog(hostResult));
      if (
        sameTickWitness(clientResult, "client") !==
          sameTickWitness(hostResult, "host")
      ) {
        throw new Error("Competing-action witnesses differ across peers");
      }
    } finally {
      await cleanupProcess(simultaneousHost);
    }
    console.log("SUITE PASS");
  } finally {
    await Deno.remove(temp, { recursive: true });
  }
}
if (import.meta.main) await runBaseline();
