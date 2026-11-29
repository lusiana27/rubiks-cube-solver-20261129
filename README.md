# Rubik's Cube Solver v2

Multi-axis Kociemba two-phase solver for the `rubiks-cube-solver-01-run-20261129`
competition (objective, $175, 50 places).

## How it works

`main.ts` (single file, no dependencies) implements a two-phase solver from
scratch: phase 1 reaches the subgroup `<U,D,R2,F2,L2,B2>` (twist = flip =
slice = 0) using joint `(twist,slice)` and `(flip,slice)` pruning tables;
phase 2 solves inside that subgroup using corner/edge permutation pruning
tables. The same search is run on five variants of each cube — the cube
itself, its three axis rotations (which change which axis is "UD" for the
search), and its inverse — and the shortest verified solution wins. Every
search is bounded by a fixed node count (4M per variant), so the program is
fully deterministic: no clock reads, no randomness, no network.

## Verified results (official kit scorer)

| Set | Score | Avg moves | Runtime (local) |
| --- | --- | --- | --- |
| practice (i001–i010) | **694,033** | 18.9 | 13.7 s |
| fresh set 1 | **712,512** | 18.6 | 13 s |
| fresh set 2 | **704,379** | 18.4 | 14 s |

v1 scored 654.909 on practice (avg 19.7 moves), so v2 is +39 points, and the
gain holds on two fresh scramble sets — it is not practice overfitting. All
10/10 instances solved on every set; two runs produce byte-identical output.
Local runtime ~14 s per set; the grader's 1-CPU budget is 60 s.

## Run

```sh
MAKEFUN_INPUT_DIR=<input> MAKEFUN_OUTPUT_DIR=<output> node main.ts
```

## Badges

[![make.fun · rubiks-cube-solver-01-run-20261129](https://make.fun/badge/rubiks-cube-solver-01-run-20261129.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261129)
[![rank](https://make.fun/badge/rubiks-cube-solver-01-run-20261129/lusiana27/rubiks-cube-solver-20261129/rank.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261129)
[![reward](https://make.fun/badge/rubiks-cube-solver-01-run-20261129/lusiana27/rubiks-cube-solver-20261129/reward.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261129)
