# Strategy

## Goal

Score as high as possible on 10 cubes per set (par = scramble length − 2,
14–16). A solution of `par + 2` moves scores ~820, `par + 1` scores ~900.
The house baseline (two-phase, first solution ≤ 22) averages 21.8 moves
on the practice set (score 564.967). Every move saved on one instance is
worth ~8 points of total score.

## Design: two-phase, but multi-solution

The solver is Herbert Kociemba's two-phase algorithm, implemented from
scratch (cubie model, coordinates, move tables, pruning tables, IDA*
search — no copied solver code):

- **Phase 1** (IDA*): bring the cube into the subgroup G1
  (corners/edges oriented, slice edges in the slice) using twist, flip and
  slice coordinates.
- **Phase 2** (IDA*): solve inside G1 with the 10 moves
  U, U2, U′, D, D2, D′, R2, L2, F2, B2, using corner permutation, UD-edge
  permutation and slice permutation.

The difference from the baseline is what happens after the first solution:

1. **Guarantee first.** A plain first-solution search (total ≤ 22) runs
   first, so no cube is ever left unanswered.
2. **Then improve.** Phase-1 solutions are enumerated level by level
   (depth 8–13), and phase 2 is solved for *each* of them; the shortest
   total wins. The move order is rotated by a deterministic hash of the
   node state, so a node-budgeted run samples many different branches
   instead of exhausting one subtree.
3. **Cache.** Phase-2 results are cached per G1 state (and failures are
   cached per limit), because the same G1 state is reached by many
   phase-1 paths.

## Why the pruning tables are strong

Phase 1 uses the max of four pairwise-combined BFS tables
(twist, flip+slice, twist+slice, twist+flip) instead of three separate
ones; on the practice cubes this raises the initial heuristic from 5–8
to 7–8, shrinking the phase-1 tree by one to two orders of magnitude.
Phase 2 uses the max of two combined tables (corner+slice, UD-edge+slice,
diameters 14 and 12), which makes most phase-2 calls prune instantly.

## Budgeting

The run is budgeted by node count (200M nodes for 10 cubes, split
evenly with redistribution of unused budget), never by the clock:
a clock cut-off would make the two graded executions differ. Table
generation costs ~2.5 s; the search runs at ~9M nodes/s, so a full run
takes ~20 s of CPU — well inside the 60 s wall on one CPU.

## Honest limits

Two-phase has a floor: phase 1 needs ~11–12 moves and the phase-2
completion of a typical G1 state is ~8, so the average lands near
19–20 moves (practice 19.7, fresh sets 19.3) — about 2 moves better
than the baseline, but still ~3 moves above the cubes' optimal
(~16). A true optimal solver would need pattern databases far larger
than the 1 MiB repo limit allows to generate at runtime, so this entry
trades the last few moves for reliability: every cube is always solved,
and the result is deterministic.
