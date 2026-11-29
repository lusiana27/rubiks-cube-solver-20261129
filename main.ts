// Rubik's Cube solver v2: multi-axis Kociemba two-phase search.
// Written from scratch. One run answers all 10 instances of a set.
// Deterministic: every search is bounded by node counts, never the clock.
// No network, no clock reads, no randomness. Reads /input, writes /output.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// ---------------------------------------------------------------- cube model
// Faces U,R,F,D,L,B. Corner slots URF UFL ULB UBR DFR DLF DBL DRB (0..7),
// edge slots UR UF UL UB DR DF DL DB FR FL BL BR (0..11).
const FACES = 'URFDLB';
const URF = 0, UFL = 1, ULB = 2, UBR = 3, DFR = 4, DLF = 5, DBL = 6, DRB = 7;
const UR = 0, UF = 1, UL = 2, UB = 3, DR = 4, DF = 5, DL = 6, DB = 7, FR = 8, FL = 9, BL = 10, BR = 11;

// The six quarter-turns: cp[to] = slot the corner now at `to` came from,
// co[to] = twist added there; same for edges. The competition's move definition.
const BASIC = [
  { cp: [UBR, URF, UFL, ULB, DFR, DLF, DBL, DRB], co: [0, 0, 0, 0, 0, 0, 0, 0],
    ep: [UB, UR, UF, UL, DR, DF, DL, DB, FR, FL, BL, BR], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [DFR, UFL, ULB, URF, DRB, DLF, DBL, UBR], co: [2, 0, 0, 1, 1, 0, 0, 2],
    ep: [FR, UF, UL, UB, BR, DF, DL, DB, DR, FL, BL, UR], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [UFL, DLF, ULB, UBR, URF, DFR, DBL, DRB], co: [1, 2, 0, 0, 2, 1, 0, 0],
    ep: [UR, FL, UL, UB, DR, FR, DL, DB, UF, DF, BL, BR], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] },
  { cp: [URF, UFL, ULB, UBR, DLF, DBL, DRB, DFR], co: [0, 0, 0, 0, 0, 0, 0, 0],
    ep: [UR, UF, UL, UB, DF, DL, DB, DR, FR, FL, BL, BR], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [URF, ULB, DBL, UBR, DFR, UFL, DLF, DRB], co: [0, 1, 2, 0, 0, 2, 1, 0],
    ep: [UR, UF, BL, UB, DR, DF, FL, DB, FR, UL, DL, BR], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [URF, UFL, UBR, DRB, DFR, DLF, ULB, DBL], co: [0, 0, 1, 2, 0, 0, 2, 1],
    ep: [UR, UF, UL, BR, DR, DF, DL, BL, FR, FL, UB, DB], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] },
];
const moveName = (m) => FACES[(m / 3) | 0] + ['', '2', "'"][m % 3];

class Cube {
  constructor() {
    this.cp = [0, 1, 2, 3, 4, 5, 6, 7];
    this.co = [0, 0, 0, 0, 0, 0, 0, 0];
    this.ep = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
    this.eo = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  }
  clone() {
    const c = new Cube();
    c.cp = this.cp.slice(); c.co = this.co.slice();
    c.ep = this.ep.slice(); c.eo = this.eo.slice();
    return c;
  }
  cornerMultiply(m) {
    const cp = new Array(8), co = new Array(8);
    for (let to = 0; to < 8; to++) {
      const from = m.cp[to];
      cp[to] = this.cp[from];
      co[to] = (this.co[from] + m.co[to]) % 3;
    }
    this.cp = cp; this.co = co;
    return this;
  }
  edgeMultiply(m) {
    const ep = new Array(12), eo = new Array(12);
    for (let to = 0; to < 12; to++) {
      const from = m.ep[to];
      ep[to] = this.ep[from];
      eo[to] = (this.eo[from] + m.eo[to]) % 2;
    }
    this.ep = ep; this.eo = eo;
    return this;
  }
  turn(m) {
    const face = BASIC[(m / 3) | 0];
    for (let k = 0; k <= m % 3; k++) this.cornerMultiply(face).edgeMultiply(face);
    return this;
  }
  apply(moves) { for (const m of moves) this.turn(m); return this; }
  isSolved() {
    for (let i = 0; i < 8; i++) if (this.cp[i] !== i || this.co[i] !== 0) return false;
    for (let i = 0; i < 12; i++) if (this.ep[i] !== i || this.eo[i] !== 0) return false;
    return true;
  }
}

// Facelet string (Kociemba's 54-letter order, faces U,R,F,D,L,B).
const f = (face, n) => 9 * FACES.indexOf(face) + n - 1;
const CORNER_FACELET = [
  [f('U', 9), f('R', 1), f('F', 3)], [f('U', 7), f('F', 1), f('L', 3)],
  [f('U', 1), f('L', 1), f('B', 3)], [f('U', 3), f('B', 1), f('R', 3)],
  [f('D', 3), f('F', 9), f('R', 7)], [f('D', 1), f('L', 9), f('F', 7)],
  [f('D', 7), f('B', 9), f('L', 7)], [f('D', 9), f('R', 9), f('B', 7)],
];
const EDGE_FACELET = [
  [f('U', 6), f('R', 2)], [f('U', 8), f('F', 2)], [f('U', 4), f('L', 2)], [f('U', 2), f('B', 2)],
  [f('D', 6), f('R', 8)], [f('D', 2), f('F', 8)], [f('D', 4), f('L', 8)], [f('D', 8), f('B', 8)],
  [f('F', 6), f('R', 4)], [f('F', 4), f('L', 6)], [f('B', 6), f('L', 4)], [f('B', 4), f('R', 6)],
];
const CORNER_COLOR = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOR = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

function cubeFromFacelets(s) {
  if (typeof s !== 'string' || !/^[URFDLB]{54}$/.test(s)) return null;
  for (let i = 0; i < 6; i++) if (s[9 * i + 4] !== FACES[i]) return null;
  const c = new Cube();
  const seenC = new Set();
  for (let i = 0; i < 8; i++) {
    let ori = 0;
    while (ori < 3 && s[CORNER_FACELET[i][ori]] !== 'U' && s[CORNER_FACELET[i][ori]] !== 'D') ori++;
    if (ori === 3) return null;
    const col1 = s[CORNER_FACELET[i][(ori + 1) % 3]];
    const col2 = s[CORNER_FACELET[i][(ori + 2) % 3]];
    const j = CORNER_COLOR.findIndex((cc) => cc[0] === s[CORNER_FACELET[i][ori]] && cc[1] === col1 && cc[2] === col2);
    if (j < 0 || seenC.has(j)) return null;
    seenC.add(j);
    c.cp[i] = j;
    c.co[i] = ori;
  }
  const seenE = new Set();
  for (let i = 0; i < 12; i++) {
    const a = s[EDGE_FACELET[i][0]];
    const b = s[EDGE_FACELET[i][1]];
    let j = EDGE_COLOR.findIndex((ec) => ec[0] === a && ec[1] === b);
    let o = 0;
    if (j < 0) {
      j = EDGE_COLOR.findIndex((ec) => ec[0] === b && ec[1] === a);
      o = 1;
    }
    if (j < 0 || seenE.has(j)) return null;
    seenE.add(j);
    c.ep[i] = j;
    c.eo[i] = o;
  }
  return c;
}
function cubeToFacelets(c) {
  const out = new Array(54);
  for (let i = 0; i < 6; i++) out[9 * i + 4] = FACES[i];
  for (let i = 0; i < 8; i++) for (let n = 0; n < 3; n++) out[CORNER_FACELET[i][(n + c.co[i]) % 3]] = CORNER_COLOR[c.cp[i]][n];
  for (let i = 0; i < 12; i++) for (let n = 0; n < 2; n++) out[EDGE_FACELET[i][(n + c.eo[i]) % 2]] = EDGE_COLOR[c.ep[i]][n];
  return out.join('');
}

// ---------------------------------------------------------------- combinatorics
function Cnk(n, k) {
  if (k < 0 || k > n) return 0;
  if (k > n - k) k = n - k;
  let s = 1;
  for (let i = 0; i < k; i++) s = (s * (n - i)) / (i + 1);
  return Math.round(s);
}
function factorial(n) {
  let r = 1;
  for (let i = 2; i <= n; i++) r *= i;
  return r;
}
// Partial-permutation ranking of the tracked cubies lo..hi in slots 0..N-1:
// index = combinationRank * (n!) + lehmerRank (colex combination order).
// fromEnd=true ranks combinations from the end, so rank 0 means the tracked
// cubies sit exactly in the last slots (used for the UD-slice edges: the
// FRtoBR coordinate is < 24 iff the slice edges are in slice positions).
function permRankE(perm, lo, hi, N, fromEnd) {
  const n = hi - lo + 1;
  const our = new Array(n);
  let a = 0, x = 0;
  if (!fromEnd) {
    for (let j = 0; j < N; j++) {
      if (perm[j] >= lo && perm[j] <= hi) {
        a += Cnk(j, x + 1);
        our[x] = perm[j];
        x++;
      }
    }
  } else {
    for (let j = N - 1; j >= 0; j--) {
      if (perm[j] >= lo && perm[j] <= hi) {
        a += Cnk(N - 1 - j, x + 1);
        our[n - 1 - x] = perm[j];
        x++;
      }
    }
  }
  let b = 0;
  for (let i = 0; i < n; i++) {
    let k = 0;
    for (let j = i + 1; j < n; j++) if (our[j] < our[i]) k++;
    b = b * (n - i) + k;
  }
  return a * factorial(n) + b;
}
function permUnrankE(index, lo, hi, N, fromEnd, perm) {
  const n = hi - lo + 1;
  const nf = factorial(n);
  let a = (index / nf) | 0;
  let b = index % nf;
  const avail = [];
  for (let v = lo; v <= hi; v++) avail.push(v);
  const our = new Array(n);
  for (let i = 0; i < n; i++) {
    const ff = factorial(n - 1 - i);
    const k = (b / ff) | 0;
    b %= ff;
    our[i] = avail[k];
    avail.splice(k, 1);
  }
  for (let j = 0; j < N; j++) perm[j] = -1;
  if (!fromEnd) {
    let x = n - 1;
    for (let j = N - 1; j >= 0 && x >= 0; j--) {
      const c = Cnk(j, x + 1);
      if (a >= c) {
        perm[j] = our[x];
        a -= c;
        x--;
      }
    }
  } else {
    let x = n - 1;
    for (let j = 0; j < N && x >= 0; j++) {
      const c = Cnk(N - 1 - j, x + 1);
      if (a >= c) {
        perm[j] = our[n - 1 - x];
        a -= c;
        x--;
      }
    }
  }
  return perm;
}

// ---------------------------------------------------------------- coordinates
const N_TWIST = 2187, N_FLIP = 2048, N_SLICE = 495, N_FRTOBR = 11880;
const N_URFTODLF = 20160, N_URTODF = 20160, N_URTOUL = 1320, N_UBTODF = 1320;

function twistSet(cube, v) {
  let parity = 0;
  for (let i = 6; i >= 0; i--) {
    cube.co[i] = v % 3;
    parity += cube.co[i];
    v = (v / 3) | 0;
  }
  cube.co[7] = (3 - (parity % 3)) % 3;
  return cube;
}
function twistGet(cube) {
  let v = 0;
  for (let i = 0; i <= 6; i++) v = 3 * v + cube.co[i];
  return v;
}
function flipSet(cube, v) {
  let parity = 0;
  for (let i = 10; i >= 0; i--) {
    cube.eo[i] = v % 2;
    parity += cube.eo[i];
    v = (v / 2) | 0;
  }
  cube.eo[11] = (2 - (parity % 2)) % 2;
  return cube;
}
function flipGet(cube) {
  let v = 0;
  for (let i = 0; i <= 10; i++) v = 2 * v + cube.eo[i];
  return v;
}
function frtobrSet(cube, v) {
  permUnrankE(v, 8, 11, 12, true, cube.ep);
  let next = 0;
  for (let j = 0; j < 12; j++) if (cube.ep[j] === -1) cube.ep[j] = next++;
  for (let j = 0; j < 12; j++) cube.eo[j] = 0;
  return cube;
}
function frtobrGet(cube) { return permRankE(cube.ep, 8, 11, 12, true); }
function sliceSet(cube, v) { return frtobrSet(cube, v * 24); }
function sliceGet(cube) { return (frtobrGet(cube) / 24) | 0; }
function permCoordSet(lo, hi, N, corners, fromEnd) {
  return (cube, v) => {
    const perm = corners ? cube.cp : cube.ep;
    permUnrankE(v, lo, hi, N, fromEnd, perm);
    let next = 0;
    for (let j = 0; j < N; j++) if (perm[j] === -1) { while (next >= lo && next <= hi) next++; perm[j] = next++; }
    const ori = corners ? cube.co : cube.eo;
    for (let j = 0; j < (corners ? 8 : 12); j++) ori[j] = 0;
    return cube;
  };
}
function permCoordGet(lo, hi, N, corners, fromEnd) {
  return (cube) => permRankE(corners ? cube.cp : cube.ep, lo, hi, N, fromEnd);
}
function buildMoveTable(size, setFn, getFn, corners, edges) {
  const table = new Int32Array(size * 18);
  const cube = new Cube();
  for (let i = 0; i < size; i++) {
    setFn(cube, i);
    for (let f = 0; f < 6; f++) {
      for (let p = 0; p < 3; p++) {
        if (corners) cube.cornerMultiply(BASIC[f]);
        if (edges) cube.edgeMultiply(BASIC[f]);
        table[i * 18 + f * 3 + p] = getFn(cube);
      }
      if (corners) cube.cornerMultiply(BASIC[f]);
      if (edges) cube.edgeMultiply(BASIC[f]);
    }
  }
  return table;
}
// Queue BFS distances over a coordinate: succ(i, m) -> j.
function bfsTable(size, moves, succ) {
  const dist = new Int8Array(size).fill(-1);
  dist[0] = 0;
  const queue = new Int32Array(size);
  let head = 0, tail = 0;
  queue[tail++] = 0;
  while (head < tail) {
    const i = queue[head++];
    const d = dist[i];
    for (const m of moves) {
      const j = succ(i, m);
      if (dist[j] < 0) {
        dist[j] = d + 1;
        queue[tail++] = j;
      }
    }
  }
  return dist;
}
function startCoords(cube) {
  return {
    twist: twistGet(cube),
    flip: flipGet(cube),
    slice: sliceGet(cube),
    frtobr: frtobrGet(cube),
    urftodlf: permRankE(cube.cp, 0, 5, 8, false),
    urtoul: permRankE(cube.ep, 0, 2, 12, false),
    ubtodf: permRankE(cube.ep, 3, 5, 12, false),
  };
}

// ---------------------------------------------------------------- two-phase
// Phase 1 reaches <U,D,R2,F2,L2,B2> (twist=flip=slice=0); phase 2 solves inside.
// Pruning tables: (twist,slice) and (flip,slice) joints for phase 1;
// (corner-perm, slice-sub, parity) and (edge-perm, slice-sub, parity) for phase 2.
const MOVES2 = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16];
const IN_MOVES2 = new Uint8Array(18);
for (const m of MOVES2) IN_MOVES2[m] = 1;
const PARITY_MOVE = [
  [1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1],
  [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0],
];
const NEXT1 = [];
const NEXT2 = [];
for (let last = 0; last < 7; last++) {
  const n1 = [], n2 = [];
  for (let face = 0; face < 6; face++) {
    if (last === 6 || (face !== last && face !== last - 3)) {
      for (let p = 0; p < 3; p++) n1.push(face * 3 + p);
    }
  }
  for (const m of MOVES2) if (last === 6 || (((m / 3) | 0) !== last && ((m / 3) | 0) !== last - 3)) n2.push(m);
  NEXT1.push(n1);
  NEXT2.push(n2);
}

let TP = null;
function initTables() {
  if (TP) return TP;
  const T = {
    twist: buildMoveTable(N_TWIST, twistSet, twistGet, true, false),
    flip: buildMoveTable(N_FLIP, flipSet, flipGet, false, true),
    slice: buildMoveTable(N_SLICE, sliceSet, sliceGet, false, true),
    frtobr: buildMoveTable(N_FRTOBR, frtobrSet, frtobrGet, false, true),
    urftodlf: buildMoveTable(N_URFTODLF, permCoordSet(0, 5, 8, true, false), permCoordGet(0, 5, 8, true, false), true, false),
    urtodf: buildMoveTable(N_URTODF, permCoordSet(0, 5, 12, false, false), permCoordGet(0, 5, 12, false, false), false, true),
    urtoul: buildMoveTable(N_URTOUL, permCoordSet(0, 2, 12, false, false), permCoordGet(0, 2, 12, false, false), false, true),
    ubtodf: buildMoveTable(N_UBTODF, permCoordSet(3, 5, 12, false, false), permCoordGet(3, 5, 12, false, false), false, true),
  };
  const all18 = Array.from({ length: 18 }, (_, m) => m);
  const sliceTwist = bfsTable(N_SLICE * N_TWIST, all18, (i, m) =>
    T.twist[((i / N_SLICE) | 0) * 18 + m] * N_SLICE + ((T.frtobr[(i % N_SLICE) * 24 * 18 + m] / 24) | 0));
  const sliceFlip = bfsTable(N_SLICE * N_FLIP, all18, (i, m) =>
    T.flip[((i / N_SLICE) | 0) * 18 + m] * N_SLICE + ((T.frtobr[(i % N_SLICE) * 24 * 18 + m] / 24) | 0));
  // Phase-2 tables over (coord * 24 + sliceSub) * 2 + parity, MOVES2 only.
  // sliceSub = FRtoBR % 24: in G2 the slice edges stay in slice positions.
  const p2a = bfsTable(24 * N_URFTODLF * 2, MOVES2, (i, m) => {
    const parity = i % 2;
    const slice = ((i / 2) | 0) % 24;
    const c = (i / 2 / 24) | 0;
    return (T.urftodlf[c * 18 + m] * 24 + T.frtobr[slice * 18 + m]) * 2 + PARITY_MOVE[parity][m];
  });
  const p2b = bfsTable(24 * N_URTODF * 2, MOVES2, (i, m) => {
    const parity = i % 2;
    const slice = ((i / 2) | 0) % 24;
    const c = (i / 2 / 24) | 0;
    return (T.urtodf[c * 18 + m] * 24 + T.frtobr[slice * 18 + m]) * 2 + PARITY_MOVE[parity][m];
  });
  // Merge (urtoul, ubtodf) -> urtodf for the 336x336 phase-2 ranges.
  const merge = new Int32Array(336 * 336).fill(-1);
  const a = new Cube(), b = new Cube();
  for (let x = 0; x < 336; x++) {
    for (let y = 0; y < 336; y++) {
      permUnrankE(x, 0, 2, 12, false, a.ep);
      permUnrankE(y, 3, 5, 12, false, b.ep);
      let v = 0;
      for (let i = 0; i < 8; i++) {
        if (a.ep[i] !== -1) {
          if (b.ep[i] !== -1) { v = -1; break; }
          b.ep[i] = a.ep[i];
        }
      }
      merge[x * 336 + y] = v === -1 ? -1 : permRankE(b.ep, 0, 5, 12, false);
    }
  }
  TP = { T, sliceTwist, sliceFlip, p2a, p2b, merge };
  return TP;
}
function cornerParity(cube) {
  let s = 0;
  for (let i = 7; i >= 1; i--) for (let j = i - 1; j >= 0; j--) if (cube.cp[j] > cube.cp[i]) s++;
  return s % 2;
}
// Shortest solution found within maxLength moves and `nodes` search nodes.
function solveTwoPhase(cube, { maxLength = 22, nodes = 4000000 } = {}) {
  const { T, sliceTwist, sliceFlip, p2a, p2b, merge } = initTables();
  const s0 = startCoords(cube);
  const parity0 = cornerParity(cube);
  const path = new Int8Array(64);
  let best = null;
  let bestLen = maxLength + 1;
  let spent = 0;
  let stop = false;
  const dist1 = (flip, twist, slice) =>
    Math.max(sliceFlip[N_SLICE * flip + slice], sliceTwist[N_SLICE * twist + slice]);
  const dist2 = (urtodf, urftodlf, frtobr, parity) =>
    Math.max(p2b[(24 * urtodf + frtobr) * 2 + parity], p2a[(24 * urftodlf + frtobr) * 2 + parity]);

  function phase2(depth, togo, urtodf, urftodlf, frtobr, parity, last) {
    if (++spent > nodes) { stop = true; return false; }
    if (togo === 0) return dist2(urtodf, urftodlf, frtobr, parity) === 0;
    if (dist2(urtodf, urftodlf, frtobr, parity) > togo) return false;
    for (const m of NEXT2[last]) {
      path[depth] = m;
      if (phase2(depth + 1, togo - 1, T.urtodf[urtodf * 18 + m], T.urftodlf[urftodlf * 18 + m], T.frtobr[frtobr * 18 + m], PARITY_MOVE[parity][m], (m / 3) | 0)) return true;
      if (stop) return false;
    }
    return false;
  }
  function startPhase2(d1) {
    let urftodlf = s0.urftodlf;
    let frtobr = s0.frtobr;
    let parity = parity0;
    let urtoul = s0.urtoul;
    let ubtodf = s0.ubtodf;
    for (let i = 0; i < d1; i++) {
      const m = path[i];
      urftodlf = T.urftodlf[urftodlf * 18 + m];
      frtobr = T.frtobr[frtobr * 18 + m];
      parity = PARITY_MOVE[parity][m];
      urtoul = T.urtoul[urtoul * 18 + m];
      ubtodf = T.ubtodf[ubtodf * 18 + m];
    }
    const urtodf = merge[urtoul * 336 + ubtodf];
    if (urtodf < 0) return;
    const last = d1 === 0 ? 6 : (path[d1 - 1] / 3) | 0;
    const d2min = dist2(urtodf, urftodlf, frtobr % 24, parity);
    for (let d2 = d2min; d1 + d2 < bestLen; d2++) {
      if (phase2(d1, d2, urtodf, urftodlf, frtobr % 24, parity, last)) {
        best = Array.from(path.subarray(0, d1 + d2));
        bestLen = d1 + d2;
        return;
      }
      if (stop) return;
    }
  }
  function phase1(depth, togo, flip, twist, slice, last) {
    if (++spent > nodes) { stop = true; return; }
    if (togo === 0) {
      if (dist1(flip, twist, slice) === 0 && (depth === 0 || !IN_MOVES2[path[depth - 1]])) startPhase2(depth);
      return;
    }
    if (dist1(flip, twist, slice) > togo) return;
    for (const m of NEXT1[last]) {
      path[depth] = m;
      phase1(depth + 1, togo - 1, T.flip[flip * 18 + m], T.twist[twist * 18 + m], (T.frtobr[slice * 24 * 18 + m] / 24) | 0, (m / 3) | 0);
      if (stop) return;
    }
  }
  for (let d1 = 0; d1 < bestLen && !stop; d1++) phase1(0, d1, s0.flip, s0.twist, s0.slice, 6);
  return { moves: best, nodes: Math.min(spent, nodes) };
}

// ---------------------------------------------------------------- rotations
// Whole-cube rotations as cubie maps, built from the 3D facelet geometry.
// A rotation R acts on a state by R^-1 * C * R (verified against face moves).
const FACE_NORMAL = [[0, 1, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0], [-1, 0, 0], [0, 0, -1]];
function faceletPoint(idx) {
  const face = (idx / 9) | 0, r = ((idx % 9) / 3) | 0, c = idx % 3;
  switch (face) {
    case 0: return [c - 1, 1, r - 1];
    case 1: return [1, 1 - r, 1 - c];
    case 2: return [c - 1, 1 - r, 1];
    case 3: return [c - 1, -1, 1 - r];
    case 4: return [-1, 1 - r, c - 1];
    case 5: return [1 - c, 1 - r, -1];
  }
  return [0, 0, 0];
}
function pointToFacelet(p, n) {
  const face = FACE_NORMAL.findIndex((v) => v[0] === n[0] && v[1] === n[1] && v[2] === n[2]);
  const [x, y, z] = p;
  let r, c;
  switch (face) {
    case 0: r = z + 1; c = x + 1; break;
    case 1: r = 1 - y; c = 1 - z; break;
    case 2: r = 1 - y; c = x + 1; break;
    case 3: r = 1 - z; c = x + 1; break;
    case 4: r = 1 - y; c = z + 1; break;
    case 5: r = 1 - y; c = 1 - x; break;
    default: throw new Error('bad normal');
  }
  return face * 9 + r * 3 + c;
}
const matVec = (M, v) => [
  M[0][0] * v[0] + M[0][1] * v[1] + M[0][2] * v[2],
  M[1][0] * v[0] + M[1][1] * v[1] + M[1][2] * v[2],
  M[2][0] * v[0] + M[2][1] * v[1] + M[2][2] * v[2],
];
const transpose = (M) => [[M[0][0], M[1][0], M[2][0]], [M[0][1], M[1][1], M[2][1]], [M[0][2], M[1][2], M[2][2]]];
const ROT = {
  X90: [[1, 0, 0], [0, 0, -1], [0, 1, 0]],   // UD axis becomes FB
  Z90: [[0, -1, 0], [1, 0, 0], [0, 0, 1]],   // UD axis becomes RL
  Y90: [[0, 0, 1], [0, 1, 0], [-1, 0, 0]],   // UD axis unchanged, F/R/B/L cycled
};
function faceMapOf(M) {
  return FACE_NORMAL.map((n) => {
    const nn = matVec(M, n);
    return FACE_NORMAL.findIndex((v) => v[0] === nn[0] && v[1] === nn[1] && v[2] === nn[2]);
  });
}
const CORNER_POS = CORNER_FACELET.map((fl) => {
  const pts = fl.map(faceletPoint);
  return [Math.sign(pts[0][0] + pts[1][0] + pts[2][0]), Math.sign(pts[0][1] + pts[1][1] + pts[2][1]), Math.sign(pts[0][2] + pts[1][2] + pts[2][2])];
});
const EDGE_POS = EDGE_FACELET.map((fl) => {
  const pts = fl.map(faceletPoint);
  return [Math.sign(pts[0][0] + pts[1][0]), Math.sign(pts[0][1] + pts[1][1]), Math.sign(pts[0][2] + pts[1][2])];
});
function findSlot(posList, p) {
  return posList.findIndex((q) => q[0] === p[0] && q[1] === p[1] && q[2] === p[2]);
}
function rotationCube(M) {
  const R = new Cube();
  for (let s = 0; s < 8; s++) {
    const to = findSlot(CORNER_POS, matVec(M, CORNER_POS[s]));
    R.cp[to] = s;
    const fi = CORNER_FACELET[s][0];
    const j = pointToFacelet(matVec(M, faceletPoint(fi)), matVec(M, FACE_NORMAL[(fi / 9) | 0]));
    R.co[to] = CORNER_FACELET[to].indexOf(j);
  }
  for (let s = 0; s < 12; s++) {
    const to = findSlot(EDGE_POS, matVec(M, EDGE_POS[s]));
    R.ep[to] = s;
    const fi = EDGE_FACELET[s][0];
    const j = pointToFacelet(matVec(M, faceletPoint(fi)), matVec(M, FACE_NORMAL[(fi / 9) | 0]));
    R.eo[to] = EDGE_FACELET[to].indexOf(j);
  }
  return R;
}
function invertCube(c) {
  const inv = new Cube();
  for (let to = 0; to < 8; to++) {
    const from = c.cp[to];
    inv.cp[from] = to;
    inv.co[from] = (3 - c.co[to]) % 3;
  }
  for (let to = 0; to < 12; to++) {
    const from = c.ep[to];
    inv.ep[from] = to;
    inv.eo[from] = c.eo[to];
  }
  return inv;
}
function rotateCubeState(cube, M) {
  const R = rotationCube(M);
  const Ri = invertCube(R);
  const out = Ri.clone();
  out.cornerMultiply(cube).edgeMultiply(cube);
  out.cornerMultiply(R).edgeMultiply(R);
  return out;
}
// A move of face f in the rotated frame is a move of face invMap[f] here.
function mapMoveBack(m, invFaceMap) {
  return invFaceMap[(m / 3) | 0] * 3 + (m % 3);
}

// ---------------------------------------------------------------- driver
// Multi-axis two-phase: the two-phase length depends on which axis is UD for
// the search, so solve the cube, its three axis rotations, and its inverse,
// and keep the shortest verified solution. Fixed node budget per variant.
const NODES_PER_VARIANT = 4000000;
function solveCube(cube) {
  let best = null;
  const consider = (moves) => {
    if (moves && cube.clone().apply(moves).isSolved() && (!best || moves.length < best.length)) best = moves;
  };
  consider(solveTwoPhase(cube, { nodes: NODES_PER_VARIANT }).moves);
  for (const M of Object.values(ROT)) {
    const rotated = rotateCubeState(cube, M);
    const r = solveTwoPhase(rotated, { nodes: NODES_PER_VARIANT });
    if (!r.moves) continue;
    const back = r.moves.map((m) => mapMoveBack(m, faceMapOf(transpose(M))));
    consider(back);
  }
  const inv = invertCube(cube);
  const rinv = solveTwoPhase(inv, { nodes: NODES_PER_VARIANT });
  if (rinv.moves) {
    const invMoves = rinv.moves.slice().reverse().map((m) => ((m / 3) | 0) * 3 + (m % 3 === 0 ? 2 : m % 3 === 2 ? 0 : 1));
    consider(invMoves);
  }
  return best;
}

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
for (const id of readdirSync(I).sort()) {
  const text = readFileSync(join(I, id, 'cube.txt'), 'utf8').trim();
  const cube = cubeFromFacelets(text);
  const moves = cube ? solveCube(cube) : null;
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), (moves ? moves.map(moveName).join(' ') : '') + '\n');
}
