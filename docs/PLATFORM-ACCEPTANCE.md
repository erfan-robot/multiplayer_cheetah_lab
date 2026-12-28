# CHT-7 · Platform and transport acceptance

Keep the native local lab, a different native platform, internet relay,
and Web builds as separate results. Passing one is not evidence for another.
Main and an experiment branch must use identical commits/builds per peer;
do not mix the analytical main pawn with the native-physics branch.

## Evidence currently available

| Environment / transport | Result | Scope |
|---|---|---|
| Linux x86_64 native, Solo + two processes on loopback | Tested | Godot 4.7.2 Standard, Purr 0.56.0; see tests/evidence for exact observed commits and confirmed hashes. |
| Linux native-physics candidate | Tested separately, draft | CHT-6 draft branch; native step, doorway, ramp, one accepted same-tick interaction under latency; not merged into main. |
| Windows x86_64 editor | Blocked | CHT-11 confirmed Smart App Control policy block of the unsigned vendor GDExtension. Do not treat this as a failed physics or network test. |
| Apple Silicon native | Not tested | Requires an approved second device and the pinned tools. |
| Direct network between two devices | Not tested | Existing lab deliberately binds to loopback; a separate explicitly configured network mode would be needed. |
| Managed Relay | Not tested | External service; only with explicit owner authorization. |
| Browser | Not tested | Export and solo startup first; multiplayer requires a compatible documented transport and separate authorization. |

## Apple Silicon (local)

1. Use the same source revision, Godot 4.7.2 Standard and Purr 0.56.0.
   The official compiler manifest `addons/purr/purr.json` includes the
   macOS arm64 archive and SHA-256:
   `103f0c4f480cff3090926be5563361a2ab0686d908409116b56fb88fd816cd8e`.
   Download only from the pinned official installer, verify integrity,
   and leave operating system security as-is.
2. Run `deno task test` with `GODOT` pointing to the standard editor
   executable. The Deno runner allow-list covers **Godot** on macOS;
   put the actual executable's directory on PATH. The compiler can be
   selected via `PURR_COMMAND` according to the build implementation.
   Ensure no other lab instances are using the loopback ports.
3. Save the commit, tool versions, result of type/runner tests, all five
   confirmed hash comparisons and rejoin behavior. If a security policy
   blocks startup, record a separate blocker without changing the policy.
4. For a visual check, open two local instances, walk, jump, toggle E,
   leave and rejoin. Check responsive local pose and no independent
   movement. This is separate from headless acceptance.

Do not reuse Mac credentials or install additional tools on a user's device
without the user's decision.

## Relay (separate)

The pinned [network](../addons/purr/docs/network.md) and
[link project](../addons/purr/docs/link-project.md) documentation distinguishes
editor test rooms from exported project-linked rooms. The local adapter's
`host(false)` uses direct loopback and `host(true)` uses the external
service. The impairment proxy is neither a Relay server nor evidence of
Internet multiplayer. A build may need a linked project. Before performing
an external test, confirm which authorized account/test project to use.
Do not place tokens, room codes, or private logs in public Git.

Acceptance: matching builds connect and both receive authoritative
state, same confirmed tick/hash (where supported by the test driver),
leave/rejoin, and no unexplained disconnect or resync. Record any costs or
service limits separately.

## Browser (separate)

Use the exact pinned Godot Web export templates and the vendor's
[Web guide](../addons/purr/docs/share-link.md). Export first to an isolated
local folder, not into the GitHub Pages roadmap artifact. The warning about
no wasm32 GDExtension is documented by upstream; it is not proof of a
successful Web build. Serve locally, check startup and solo movement, then
assess compatible rooms. Browser builds do not use the local Godot UDP
buttons; the unlinked consensus test rooms are documented for temporary
Purr-hosted links, and a linked project is required for exported rooms
outside that path. No external publication, account linkage, or publisher
token without separate authorization.

For any later browser multiplayer test, use two independent browser
sessions, same build, and the same interaction/rejoin checks. Record
loaded build revision, errors and actual transport. Keep the public Pages
deployment limited to the sanitized roadmap and architecture view.

## Decision needed

The concrete next verification is local Apple Silicon. Then decide whether
the native collision experiment is adopted and whether managed Relay or
browser tests are worth doing. No platform is marked successful before
actual execution.
