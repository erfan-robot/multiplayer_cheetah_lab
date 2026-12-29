# CHT-24 · native and Web replay proof

The existing Cheetah Lab (Godot 4.7.2 stable official ed1daf0bf, pinned Purr
0.56.0) is the test subject. The normal Solo menu, player movement and
multiplayer routes are unchanged. This is a local/CI test, not a new public
replay interface or a claim that Scriptfighter's separate combat is portable.

## Native

The existing Session API supports time-travel history, pause, step, seek,
recording, save, replay and return to match. The new
`tests/replay_probe.gd` runs the actual authored scene, not a mock. Fixed
120 FPS outer frames, 60 Hz simulation, pause at tick 1. Send real Godot
keyboard events, advance exactly one simulation tick, verify state and hash
on each of the 220 scripted ticks. Right/left movement, jump and interaction
with the box must actually occur. Two separate recording processes and two
separate replay processes, with no relay or external network.

- Both recordings are **73,146 bytes**, byte-identical:
  SHA-256 `987afe677d20a8c9d93b47ed832413f54ec7c12d905e374f7f401dc9ee142d63`.
- All 221 sampled ticks have matching hash and state. Final tick 221 hash
  `575bd72646018dbe`, pawn approximately (-1.333333, 0.003, 0), switch
  changed once, actor 1, timer 0, beacon phase 41; jump observed.
- Fresh native processes load the saved file, seek forwards and backwards,
  validate all selected states and engine checked=221, differs=0, unreadable=0.
  They reject invalid four-byte input without changing the prior paused match;
  end_replay restores that original match. JSON round-trip numeric fields use
  exact hash and integer equality; floating presentation values only tolerate
  1e-9 to account for serialization. No checksum tolerance.
- Deno runner compares both actual recordings and full JSON witnesses bytewise.
  Four runner units, existing native status/visual/geometry/Solo, five native
  host/client modes and same-tick action tests passed, including the new
  replay_pair. Two existing local-room preview unit tests and release
  typechecking passed.

## Actual Web export

Tested the actual public Solo export of exact revision
`3a8ab51b9d60bba0db20c980f15730feafd66f3f`, copied and SHA-256 verified
against all 39 payload manifest entries. Served locally with unchanged payload
except the already existing explicit CI smoke argument. Chromium headless
151.0.7922.34 / SwiftShader, WebGL 2, no browser GDExtension, no cross-origin
isolation. Existing Godot smoke reaches owned grounded pawn. The test only
uses the pinned export's existing Purr Web bridge locally; no public command
route or new user interface.

Three browser runs produced their own 99,442-byte recording after 104
single-step ticks with varying CDP keyboard events. Each compared 105 sampled
state hashes before/after replay and returned to the original paused match,
with zero differences/unreadable states. Initial ticks varied (44, 39, 55)
because the actual browser loop starts asynchronously; these are not
cross-run byte-identical input captures. This check is a Web runtime replay
witness, not a proof of every browser player's gameplay input event.

**Native → Web:** the same 73,146-byte native recording was opened by the
actual Web export and replayed there. The final Deno browser harness compared
all 221 native tick hashes exactly, engine checked 221, differs 0,
unreadable 0, final hash `575bd72646018dbe`. The bridge reports
`otherBuild=1` (different target build); the recorded run still reproduced.
It restored the original browser match at exit. No console errors, failed
HTTP requests or outside-origin requests. A separate local Playwright probe
also reproduced the final native hash in Web. This is evidence for these
pinned builds and scene only: not a guarantee of other versions or arbitrary
cross-platform physics, network replay, real-time WAN or user-level file save
through IndexedDB (unavailable in the local test environment).

## Regression in CI

`deno task test` runs the native recordings and fresh verification processes.
The existing web smoke also checks native-to-Web using a separately generated
bounded native recording from the same commit's tested/baked project. The
`.purrrec` and witness bytes remain only in the disposable test workspace;
the normal manifest includes only summarized timing/verification data. No
recording content, private data, or code from other projects is published.
The [measured evidence](evidence/cht24-replay-2026-12-29.json) is a compact
sample and digest from the actual local tests. Full pipeline rebuild/CI is the
final gate, not inferred from testing the prior exported payload.

The local editor import initially reported an ObjectDB snapshot storage
error with noncanonical paths involving `..`; using canonical writable
XDG/HOME paths removed the error without changing the app or loosening test
validation. Final native suite contained no errors/warnings.
