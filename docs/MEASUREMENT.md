# Cheetah Lab: real-project productivity experiment

Imported user-provided Mimico-Cheetah-0.1(1).zip (SHA-256
b10de508153127bc43a241a7b188f83ea37304e6f01b842be5eb3570c3e447a1).
The original archive has 357 files and prior Linux Godot 4.7.2 test logs
under tests/. Those logs are historical input, not a fresh verification.
The cloud currently reports Godot 4.8; exact runtime/toolchain and vendor
provenance need validation before executing the provided native binaries
or compiler. No external service or account credential is needed.

Plantool is pinned to 4ac2ea89aabee55b75926a46009ba4ba6f8c1c71 (PR 82),
an independently CI-checked draft. The local planning projection is
language-neutral; the experimental Deno technical graph in Factory is for
Deno/TypeScript and is not a full GDScript call graph. Do not invent
language-specific graph facts.

Measurement begins with CHT-1 baseline import: archive inspection, dependency
verification, repository transfer and planning setup are one-time setup, not
ticket coding time. No active effort estimate is backfilled. For fresh
implementation tickets record wall-clock phase boundaries separately:
requirements and context, code authoring, independent tests, correction,
review, CI and tool wait, and any rescue/rework. Compare comparable tickets
under a common quality gate, alternating serial ordinary next/context vs
batch/L0 when possible; record exact revision, acceptance criteria, test
coverage, tool calls, output bytes, failures and remaining uncertainties.
A cached lookup benefit or smaller JSON is not equal to productivity.
Only fully accepted results count as completed. Keep failed attempts and
report active effort as a wall-clock proxy, not exact model computation.
