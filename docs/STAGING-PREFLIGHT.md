# CHT-19: Staging preflight (design, no deployment)

## Responsibility boundary

The shipped game remains player-hosted: the static Web client is served by
Pages, and the participating clients execute the game simulation. A separately
operated signaling service may arrange WebRTC connections; it is not a
dedicated gameplay server, a ranking service or managed Cheetah Consensus.
A TURN relay, if ever needed, is a separate capacity and cost decision. Do
not assume that successful local direct WebRTC implies WAN connectivity.

This repository supplies tested, revision-addressed client artifacts only.
Server implementation, staging configuration, credentials, DNS and deployment
automation belong to separate backend/infrastructure repositories. No host,
domain, account, credential, port mapping or public relay is selected here.
The existing public demo stays Solo-only.

## Prerequisites before a staging deployment

- An explicitly approved staging target and service identity, with separate
  staging and production credentials and scoped deployment permissions.
- An approved DNS name, valid TLS certificate, reverse-proxy WebSocket support,
  restricted network rules, and a verified way to undo DNS/routing changes.
- Versioned server and client artifacts, immutable hashes and explicit protocol
  compatibility; never infer compatibility from a shared branch name.
- Defined admission policy, allowed origins, resource ceilings and log/privacy
  policy. A browser origin or room code alone is not authentication.
- Independent test clients, including the intended browser and network paths;
  document whether a direct connection succeeds or a relay is needed.
- Sufficient service capacity and a known-good previous revision with its
  configuration. No gameplay server on the VM is required for this pilot.

## Candidate, promotion and rollback

1. Build from the exact reviewed revisions; require successful CI, verified
   artifact digests and the captured compatibility tuple. Record the current
   healthy service revision and configuration hash first.
2. Start the immutable candidate in isolation without replacing the active
   route. Run the existing service-specific health check and an actual two-client
   test: Host, Join, native room lock, matching confirmed state, leave/rejoin,
   and continued data-channel traffic after signaling disconnect. Test a
   rejected join separately. A successful HTTP status alone is not enough.
3. On failure, leave the prior route untouched and retain the failing report.
   After an explicit staging authorization, verify the expected current
   revision before a single atomic routing promotion. Re-run health and
   client checks on the target. Avoid changing the routing and server code in
   separate uncoordinated operations.
4. If checks fail after promotion, restore the previous healthy route and
   verify that revision again. Keep both revisions until the rollback check
   succeeds. Record acceptance, failure and restoration; do not treat rollback
   as preserving active sessions or upgrading both clients in an existing match.

The switching mechanism and health command are deliberately not implemented
in the game repository. Prove them first using a local disposable target,
including an unhealthy candidate, a stale promotion attempt and rollback.
The real staging/WAN test, security review and explicit release approval are
separate gates. No workflow in this repository has been granted staging
credentials or new deployment permissions by this document.

## Verified baseline, 2026-12-29

- The [main client revision](https://github.com/erfan-robot/multiplayer_cheetah_lab/commit/2cf1e37776c82974765a73182700bac5bfdbb977)
  completed the [Pages build and deployment](https://github.com/erfan-robot/multiplayer_cheetah_lab/actions/runs/52493709999).
  The public manifest matched that revision; native suite and exported
  Chromium Solo smoke passed, with no browser diagnostics or external requests.
- CHT-18 passed an isolated two-browser local Host/Join, movement, switch,
  lock, leave and rejoin. It is not a public admission or WAN test.
- CHT-19 has documented prerequisites only. Staging health checks and actual
  atomic switch/rollback remain unverified; no deployment has been authorized.
  The owner playtest CHT-22 remains independent.
