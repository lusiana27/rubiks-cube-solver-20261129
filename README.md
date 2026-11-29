# Rubik's Cube Solver — make.fun entry

A from-scratch two-phase (Kociemba) Rubik's Cube solver in a single
TypeScript file (`main.ts`, Node 22, erasable syntax only, no dependencies,
no network, no clock, no randomness). It answers all 10 instances of a set
in one run, well inside the 60-second wall budget.

## How it works

- **Cubie coordinates.** Each cube is parsed from its 54-letter facelet
  string into corner/edge permutations and orientations, then into
  Kociemba coordinates: twist (3^7), flip (2^11), slice (C(12,4)) for
  phase 1, and corner permutation (8!), UD-edge permutation (8!) and slice
  permutation (4!) for phase 2.
- **Runtime-generated tables.** All move tables and pruning tables are
  built at startup by deterministic BFS — no data files are shipped.
  Phase 1 uses the max of four pairwise-combined pruning tables
  (twist, flip+slice, twist+slice, twist+flip); phase 2 uses the max of
  two combined tables (corner+slice, UD-edge+slice).
- **Multi-solution search.** Unlike a first-solution two-phase solver, it
  first guarantees a solution (total ≤ 22), then enumerates many phase-1
  solutions level by level (depth 8–13), solves phase 2 for each, and
  keeps the shortest total. A phase-2 result cache (keyed by the G1
  state) avoids re-solving the same state.
- **Deterministic budget.** The whole run is budgeted by node count
  (200M nodes shared across the 10 cubes), never by the wall clock, so
  two executions produce byte-identical output.

## Results (kit scorer, verified)

| set | this solver | house baseline (two-phase 1.0.0) | mean length (mine / baseline) |
|---|---|---|---|
| practice | **654.909** | 564.967 | 19.7 / 21.8 moves |
| fresh set A (drawn with the kit generator) | **690.288** | 591.750 | 19.3 / 21.4 moves |
| fresh set B (drawn with the kit generator) | **682.568** | 589.218 | 19.3 / 21.6 moves |

Practice lengths per instance: 16, 20, 21, 21, 19, 20, 21, 19, 20, 20.
The margin over the baseline holds on freshly drawn sets, so the
advantage is not tuned to the practice cubes.

Verified: two runs on the practice set produce byte-identical output
(determinism), and a full run takes ~20 s of CPU — well inside the
60-second wall on one CPU.

Note: the brief's figure of 835.615 for the house baseline on practice
does not match the kit — the kit's own baseline program scores
564.967 on the practice set with the kit scorer (verified). The table
above uses the measured numbers.

## Files

- `main.ts` — the whole solver.
- `STRATEGY.md` — design notes and why it beats a first-solution two-phase.
- `LICENSE` — MIT.

## Run

```sh
MAKEFUN_INPUT_DIR=<input> MAKEFUN_OUTPUT_DIR=<output> node main.ts
```

Reads `<input>/<id>/cube.txt`, writes `<output>/<id>/solution.txt`
(moves separated by spaces, half-turn metric).

## Badges

[![make.fun · rubiks-cube-solver-01-run-20261129](https://make.fun/badge/rubiks-cube-solver-01-run-20261129.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261129)
[![rank](https://make.fun/badge/rubiks-cube-solver-01-run-20261129/lusiana27/rubiks-cube-solver-20261129/rank.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261129)
[![reward](https://make.fun/badge/rubiks-cube-solver-01-run-20261129/lusiana27/rubiks-cube-solver-20261129/reward.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261129)
