# Local planner trial: CHT-4 (28 Dec 2026)

A bounded local Qwen3.5 4B text-only request used a frozen brief drawn from
the existing public LabSession/menu source (432 input tokens, 486 output
tokens; 32.03 seconds including load; 4,096 context, temperature 0,
seed 42, no thinking). Brief SHA-256:
`59d1ecc066cfa43150d42cc29987f321dcee4a420537290a742f1da37fabf8c6`.
Independent rubric SHA-256:
`c53bd449075a4bdc91f835355cfc0cbdde03bca97745904aff2ea957b6da4e2a`.
No model code was generated or executed; no ticket was auto-admitted.

The model returned three distinct small steps and an acyclic ordering:
status contract, menu refactor, status tests. It correctly intended to
preserve existing snapshot() Dictionary consumers, proposed default checks
and the existing tests/run.py gate, and excluded gameplay or network changes.

It **failed** the required acceptance-array schema (all three fields were
strings), proposed a nonexistent Session.adapter.snapshot() API, and described
a "typed" contract as a raw Dictionary missing room/tick fields. The plan was
not sufficient for direct use. Three of six frozen compound criteria met:
compatibility, test intent and scope/order. The schema, complete adapter
boundary and typed full field contract failed.

Reviewed useful structure manually into CHT-8 (encapsulation) and CHT-9
(typed DTO with deterministic tests), each with an explicit full regression
gate. Do not count this as an independently successful model plan or a
measured labor reduction. Model inference time is known; isolated active
review/rescue time was not measured, and the project parent ticket was
already known to the reviewer. Future compare similar new work against the
same independent quality gate, including correction and waiting time.
