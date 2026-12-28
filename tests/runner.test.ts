import {
  cleanupProcess,
  finishProcess,
  type ProcessResult,
  requirePairAgreement,
  startProcess,
  validateResult,
} from "./run.ts";
const assert = (v: boolean, message = "assertion failed") => {
  if (!v) throw Error(message);
};
const throws = (f: () => unknown) => {
  let hit = false;
  try {
    f();
  } catch {
    hit = true;
  }
  assert(hit, "expected failure");
};
const result = (stdout: string, stderr = "", code = 0): ProcessResult => ({
  stdout,
  stderr,
  code,
  success: code === 0,
});
Deno.test("strict existing failure patterns and actual status/role witnesses", () => {
  assert(
    validateResult(result("PASS status\n"), undefined, "PASS status") === "",
  );
  assert(
    validateResult(result("STATE 1 0\nPASS solo\n"), "solo") === "STATE 1 0",
  );
  const pair = validateResult(
    result("STATE [2 (0,0)]\nHASH 24 a86365f415818c7f\nPASS client\n"),
    "client",
  );
  requirePairAgreement(pair, pair);
  for (
    const [a, role] of [[result("PASS solo\n"), "solo"], [
      result("STATE x\nHASH 24 0000000000000000\nPASS client\n"),
      "client",
    ], [result("STATE x\nPASS host\n"), "host"]] as const
  ) {
    throws(() => validateResult(a, role));
  }
  throws(() =>
    validateResult(
      result("PASS status\n", "WARNING: bad"),
      undefined,
      "PASS status",
    )
  );
  throws(() =>
    validateResult(
      result("PASS status\n", "ERROR: bad"),
      undefined,
      "PASS status",
    )
  );
  throws(() =>
    validateResult(
      result("PASS status\n", "FAIL status"),
      undefined,
      "PASS status",
    )
  );
  throws(() =>
    validateResult(result("PASS status\n", "", 1), undefined, "PASS status")
  );
  throws(() => requirePairAgreement(pair, pair + "x"));
  throws(() => requirePairAgreement("STATE 1", "STATE 1"));
});
Deno.test("timeout kills and collects both pipes from own child process", async () => {
  const child = startProcess(Deno.execPath(), [
    "eval",
    "console.log('started');await new Promise(r=>setTimeout(r,30000))",
  ]);
  let timedOut = false;
  try {
    await finishProcess(child, 100);
  } catch (e) {
    timedOut = String(e).includes("Process timeout");
  } finally {
    await cleanupProcess(child);
  }
  assert(timedOut);
  assert(!(await child.result).success);
});
Deno.test("reads stdout and stderr together without a blocked pipe", async () => {
  const p = startProcess(Deno.execPath(), [
    "eval",
    "console.log('x'.repeat(70000));console.error('y'.repeat(70000))",
  ]);
  const r = await finishProcess(p, 5000);
  assert(r.success && r.stdout.length > 70000 && r.stderr.length > 70000);
});
