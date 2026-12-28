# CHT-6 · Native Cheetah 3D collision experiment

This is the original experiment from PR #1, now transferred into a separate
candidate based on the merged feature-first layout and standalone architecture
generator. Main keeps the analytic movement until the candidate is reviewed.
The fixture is purpose-built lab geometry, not an imported Mimico level.

## Ownership and model

- The player extends the pinned add-on's documented `SimulatedCharacterBody3D`.
  It owns one capsule (radius 0.4 m, height 1.4 m, local center offset 0.7 m).
  Its simulated tick applies input, jump, gravity and `move_and_slide()`;
  no second movement controller or Godot physics process drives the figure.
- The level has authored static BoxShape3D floor, boundary walls, original
  raised deck, a low step, two doorposts and an inclined ramp. The step,
  posts and ramp have matching view meshes. Static layer 1 and player
  layer 2/mask 1 preserve the earlier non-colliding player/player behavior.
  The lab switch is still a logical interaction, not a physical obstacle.
- The simulated pawn exposes grounded / wall contact and sampled vertical
  velocity. Once grounded, downward velocity is cleared to avoid a
  false airborne projection. LabAvatarView still reads values only.
- Interaction reach is evaluated at the authoritative **start-of-tick**
  pose, because the documented character move applies its displacement later
  in that tick. A valid attempt records its Match.tick, whether the cooldown
  accepts it or not. Cooldown and state changes remain in LabSwitch.
- The native fixture dimensions are fixed for the experiment: a changed
  arena width/depth, deck height or capsule radius is rejected by the build
  instead of silently giving the display and collider different geometry.
- Pinned API reference: [Physics](../addons/purr/docs/physics.md#a-character)
  and [Testing](../addons/purr/docs/testing.md). No modifications to
  vendor source or binaries, no parallel networking stack.

## Acceptance checks

`deno task test` exercises the existing strict runner tests, original
status/visual witnesses, solo movement and boundary, and five host/client
impairment profiles with the same exact settled-state and confirmed-hash
checks as main. The experiment adds:

1. Native geometry probe: ground at spawn, 0.2 m step, open narrow doorway,
   slope ascent, jump and landing, plus solid doorpost blocking. All movement
   derives from the native character's tick and contact samples. The test
   runs solo at fixed 120 frames/s for speed; it does not pretend to be a
   live-rendering performance benchmark.
2. Same-tick network probe: two peers actually enter reach, coordinate an
   input tick, press E, observe both legitimate attempts on the same
   simulated tick, exactly one accepted switch change, replay on the
   latency client, and equal confirmed hash at a shared confirmed tick.
   It fails if the driver misses the planned tick, if the attempts differ,
   or if either signature/hash witness is missing.
3. Native tick profiling through the same pinned PurrProfile data API used by
   the editor debugger (systems + after, divided by recorded ticks).
   Network bytes/rates and replay counters are captured outside simulation.
   Report the measured sample, not a universal performance claim.

The first candidate run exposed different displayed vertical velocities
for a settled pawn even though hashes agreed. Clearing downward velocity
when the simulated contact reports grounded fixed the behavior; the original
strict comparison was preserved. The first competing-action tests also
exposed a driver flaw: the client was not yet in reach; the new driver waits
for actual owned position and fails if it cannot enter range.

## Limits

Local Linux x86_64 Godot 4.7.2 Standard and Purr 0.56.0, loopback only.
Synthetic geometry and a two-player sample cannot establish suitability for a
production level, collision between players, large populations, real-world
latency or visual stability. Authenticated Relay, Web and Apple Silicon
remain separate acceptance work. Windows startup is separately blocked by
CHT-11. No user security settings or network services changed.

The exact run measurements, failure history and limitations are recorded in
`tests/evidence/cht6-native-physics-2026-12-28.json`.
