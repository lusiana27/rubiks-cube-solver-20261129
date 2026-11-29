// Rubik's Cube solver: a two-phase (Kociemba) solver written from scratch.
//
// Design (see STRATEGY.md): cubie coordinates (twist, flip, slice) for phase 1
// and (corner permutation, UD-edge permutation, slice permutation) for phase 2.
// All move tables and pruning tables are generated at runtime by deterministic
// BFS, so the program is a single self-contained file with no data files.
// The search collects MANY phase-1 solutions per cube (not just the first)
// and solves phase 2 for each, keeping the shortest total. The whole run is
// budgeted by node count, never by the clock, so two executions are
// byte-identical. No clock, no randomness, no network, no file reads outside
// /input and /output.
//
// Move numbering: m = face * 3 + power, face U=0 R=1 F=2 D=3 L=4 B=5,
// power 0 = quarter turn, 1 = half turn, 2 = counter-quarter turn.
// Half-turn metric: every move counts 1.
//
// The facelet string, the cubie model and the six face turns follow the
// competition's subject specification (kit: program/generator/subject/cube.mjs).
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// ---------------------------------------------------------------- spec ----

const FACES = 'URFDLB';

// Corners URF, UFL, ULB, UBR, DFR, DLF, DBL, DRB; edges UR, UF, UL, UB,
// DR, DF, DL, DB, FR, FL, BL, BR.
const URF = 0; const UFL = 1; const ULB = 2; const UBR = 3;
const DFR = 4; const DLF = 5; const DBL = 6; const DRB = 7;
const UR = 0; const UF = 1; const UL = 2; const UB = 3;
const DR = 4; const DF = 5; const DL = 6; const DB = 7;
const FR = 8; const FL = 9; const BL = 10; const BR = 11;

const f = (face: string, n: number): number => 9 * FACES.indexOf(face) + n - 1;
const CORNER_FACELET: number[][] = [
  [f('U', 9), f('R', 1), f('F', 3)], [f('U', 7), f('F', 1), f('L', 3)],
  [f('U', 1), f('L', 1), f('B', 3)], [f('U', 3), f('B', 1), f('R', 3)],
  [f('D', 3), f('F', 9), f('R', 7)], [f('D', 1), f('L', 9), f('F', 7)],
  [f('D', 7), f('B', 9), f('L', 7)], [f('D', 9), f('R', 9), f('B', 7)],
];
const EDGE_FACELET: number[][] = [
  [f('U', 6), f('R', 2)], [f('U', 8), f('F', 2)], [f('U', 4), f('L', 2)], [f('U', 2), f('B', 2)],
  [f('D', 6), f('R', 8)], [f('D', 2), f('F', 8)], [f('D', 4), f('L', 8)], [f('D', 8), f('B', 8)],
  [f('F', 6), f('R', 4)], [f('F', 4), f('L', 6)], [f('B', 6), f('L', 4)], [f('B', 4), f('R', 6)],
];
const CORNER_COLOR = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOR = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

/** The six face turns as cubie permutations and orientation changes. */
const BASIC_CP: number[][] = [
  [UBR, URF, UFL, ULB, DFR, DLF, DBL, DRB],
  [DFR, UFL, ULB, URF, DRB, DLF, DBL, UBR],
  [UFL, DLF, ULB, UBR, URF, DFR, DBL, DRB],
  [URF, UFL, ULB, UBR, DLF, DBL, DRB, DFR],
  [URF, ULB, DBL, UBR, DFR, UFL, DLF, DRB],
  [URF, UFL, UBR, DRB, DFR, DLF, ULB, DBL],
];
const BASIC_CO: number[][] = [
  [0, 0, 0, 0, 0, 0, 0, 0],
  [2, 0, 0, 1, 1, 0, 0, 2],
  [1, 2, 0, 0, 2, 1, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0],
  [0, 1, 2, 0, 0, 2, 1, 0],
  [0, 0, 1, 2, 0, 0, 2, 1],
];
const BASIC_EP: number[][] = [
  [UB, UR, UF, UL, DR, DF, DL, DB, FR, FL, BL, BR],
  [FR, UF, UL, UB, BR, DF, DL, DB, DR, FL, BL, UR],
  [UR, FL, UL, UB, DR, FR, DL, DB, UF, DF, BL, BR],
  [UR, UF, UL, UB, DF, DL, DB, DR, FR, FL, BL, BR],
  [UR, UF, BL, UB, DR, DF, FL, DB, FR, UL, DL, BR],
  [UR, UF, UL, BR, DR, DF, DL, BL, FR, FL, UB, DB],
];
const BASIC_EO: number[][] = [
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1],
];

const moveName = (m: number): string => FACES[(m / 3) | 0] + ['', '2', "'"][m % 3];

// ------------------------------------------------------- small tables ----

const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];
const C: number[][] = [];
for (let n = 0; n <= 12; n++) {
  C.push(new Array(13).fill(0));
  C[n][0] = 1;
  for (let k = 1; k <= n; k++) C[n][k] = C[n - 1][k - 1] + C[n - 1][k];
}

/** Factorial (Lehmer) rank of a permutation of 0..n-1. */
function permRank(p: number[]): number {
  let r = 0;
  for (let i = 0; i < p.length; i++) {
    let c = 0;
    for (let j = i + 1; j < p.length; j++) if (p[j] < p[i]) c++;
    r += c * FACT[p.length - 1 - i];
  }
  return r;
}

function permUnrank(n: number, r: number): number[] {
  const avail: number[] = [];
  for (let i = 0; i < n; i++) avail.push(i);
  const p: number[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const q = (r / FACT[n - 1 - i]) | 0;
    r -= q * FACT[n - 1 - i];
    p[i] = avail[q];
    avail.splice(q, 1);
  }
  return p;
}

/** Twist coordinate (0..2186) of corner orientations. */
function twistOf(co: number[]): number {
  let t = 0;
  for (let i = 6; i >= 0; i--) t = t * 3 + co[i];
  return t;
}

/** Flip coordinate (0..2047) of edge orientations. */
function flipOf(eo: number[]): number {
  let v = 0;
  for (let i = 10; i >= 0; i--) v = v * 2 + eo[i];
  return v;
}

/**
 * Slice coordinate (0..494): combinatorial rank of the positions of the 8
 * non-slice edges (UR..DB) among the 12 edge slots; 0 is the solved slice.
 */
function sliceOf(ep: number[]): number {
  let s = 0;
  let r = 0;
  for (let i = 0; i < 12; i++) {
    if (ep[i] < 8) { s += C[i][r + 1]; r++; }
  }
  return s;
}

/** Edge permutation whose slice coordinate is s (UD edges in order). */
function sliceUnrank(s: number): number[] {
  const q: number[] = new Array(8);
  let rem = s;
  for (let i = 7; i >= 0; i--) {
    let qq = i;
    while (qq + 1 <= 11 && C[qq + 1][i + 1] <= rem) qq++;
    q[i] = qq;
    rem -= C[qq][i + 1];
  }
  const ep: number[] = new Array(12);
  let u = 0;
  let v = 8;
  for (let i = 0; i < 12; i++) {
    if (u < 8 && q[u] === i) { ep[i] = u; u++; }
    else { ep[i] = v; v++; }
  }
  return ep;
}

// ------------------------------------------------------------ cubie ops ----

function applyBasic(cp: number[], co: number[], ep: number[], eo: number[], face: number): void {
  const bcp = BASIC_CP[face]; const bco = BASIC_CO[face];
  const bep = BASIC_EP[face]; const beo = BASIC_EO[face];
  const ncp = new Array(8); const nco = new Array(8);
  const nep = new Array(12); const neo = new Array(12);
  for (let i = 0; i < 8; i++) { ncp[i] = cp[bcp[i]]; nco[i] = (co[bcp[i]] + bco[i]) % 3; }
  for (let i = 0; i < 12; i++) { nep[i] = ep[bep[i]]; neo[i] = (eo[bep[i]] + beo[i]) % 2; }
  for (let i = 0; i < 8; i++) { cp[i] = ncp[i]; co[i] = nco[i]; }
  for (let i = 0; i < 12; i++) { ep[i] = nep[i]; eo[i] = neo[i]; }
}

function applyMove(cp: number[], co: number[], ep: number[], eo: number[], m: number): void {
  const face = (m / 3) | 0;
  const times = (m % 3) + 1;
  for (let k = 0; k < times; k++) applyBasic(cp, co, ep, eo, face);
}

/** Parse a 54-letter facelet string into cubie form, or null if invalid. */
function fromFacelets(s: string): { cp: number[]; co: number[]; ep: number[]; eo: number[] } | null {
  if (typeof s !== 'string' || !/^[URFDLB]{54}$/.test(s)) return null;
  for (let i = 0; i < 6; i++) if (s[9 * i + 4] !== FACES[i]) return null;
  const cp: number[] = new Array(8);
  const co: number[] = new Array(8);
  const ep: number[] = new Array(12);
  const eo: number[] = new Array(12);
  const seenC = new Set<number>();
  for (let i = 0; i < 8; i++) {
    let ori = 0;
    while (ori < 3 && s[CORNER_FACELET[i][ori]] !== 'U' && s[CORNER_FACELET[i][ori]] !== 'D') ori++;
    if (ori === 3) return null;
    const col1 = s[CORNER_FACELET[i][(ori + 1) % 3]];
    const col2 = s[CORNER_FACELET[i][(ori + 2) % 3]];
    const j = CORNER_COLOR.findIndex((cc) => cc[0] === s[CORNER_FACELET[i][ori]] && cc[1] === col1 && cc[2] === col2);
    if (j < 0 || seenC.has(j)) return null;
    seenC.add(j);
    cp[i] = j;
    co[i] = ori;
  }
  const seenE = new Set<number>();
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
    ep[i] = j;
    eo[i] = o;
  }
  // Parity / consistency check: rebuild the facelets and compare.
  const out: string[] = new Array(54);
  for (let i = 0; i < 6; i++) out[9 * i + 4] = FACES[i];
  for (let i = 0; i < 8; i++) for (let n = 0; n < 3; n++) out[CORNER_FACELET[i][(n + co[i]) % 3]] = CORNER_COLOR[cp[i]][n];
  for (let i = 0; i < 12; i++) for (let n = 0; n < 2; n++) out[EDGE_FACELET[i][(n + eo[i]) % 2]] = EDGE_COLOR[ep[i]][n];
  if (out.join('') !== s) return null;
  return { cp, co, ep, eo };
}

// --------------------------------------------------------- move tables ----

const TWIST_N = 2187;
const FLIP_N = 2048;
const SLICE_N = 495;
const CP_N = 40320;
const EP_N = 40320;
const SP_N = 24;

// Phase-2 moves (as 18-move indices) and their faces:
// U U2 U' D D2 D' R2 L2 F2 B2
const P2MOVES = [0, 1, 2, 9, 10, 11, 4, 13, 7, 16];
const P2FACES = [0, 0, 0, 3, 3, 3, 1, 4, 2, 5];

const twistMove = new Uint16Array(TWIST_N * 18);
const flipMove = new Uint16Array(FLIP_N * 18);
const sliceMove = new Uint16Array(SLICE_N * 18);
const cpMove2 = new Uint16Array(CP_N * 10);
const epMove2 = new Uint16Array(EP_N * 10);
const sliceMove2 = new Uint8Array(SP_N * 10);

function buildMoveTables(): void {
  const cpI = [0, 1, 2, 3, 4, 5, 6, 7];
  const epI = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
  const coZ = [0, 0, 0, 0, 0, 0, 0, 0];
  const eoZ = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  // twist: corner orientation only.
  for (let t = 0; t < TWIST_N; t++) {
    const co = [0, 0, 0, 0, 0, 0, 0, 0];
    let x = t;
    let sum = 0;
    for (let i = 0; i < 7; i++) { co[i] = x % 3; sum += co[i]; x = (x / 3) | 0; }
    co[7] = (3 - (sum % 3)) % 3;
    for (let m = 0; m < 18; m++) {
      const c2 = cpI.slice(); const o2 = co.slice();
      const e2 = epI.slice(); const f2 = eoZ.slice();
      applyMove(c2, o2, e2, f2, m);
      twistMove[t * 18 + m] = twistOf(o2);
    }
  }
  // flip: edge orientation only. The 12th edge orientation is fixed by the
  // parity of the first eleven (a cube's total edge flip is even).
  for (let v = 0; v < FLIP_N; v++) {
    const eo = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    let x = v;
    let sum = 0;
    for (let i = 0; i < 11; i++) { eo[i] = x % 2; sum += eo[i]; x = (x / 2) | 0; }
    eo[11] = sum % 2;
    for (let m = 0; m < 18; m++) {
      const c2 = cpI.slice(); const o2 = coZ.slice();
      const e2 = epI.slice(); const f2 = eo.slice();
      applyMove(c2, o2, e2, f2, m);
      flipMove[v * 18 + m] = flipOf(f2);
    }
  }
  // slice: edge permutation only (orientations zero).
  for (let s = 0; s < SLICE_N; s++) {
    const ep = sliceUnrank(s);
    for (let m = 0; m < 18; m++) {
      const c2 = cpI.slice(); const o2 = coZ.slice();
      const e2 = ep.slice(); const f2 = eoZ.slice();
      applyMove(c2, o2, e2, f2, m);
      sliceMove[s * 18 + m] = sliceOf(e2);
    }
  }
  // phase-2 corner permutation (10 moves).
  for (let c = 0; c < CP_N; c++) {
    const cp = permUnrank(8, c);
    for (let mi = 0; mi < 10; mi++) {
      const c2 = cp.slice(); const o2 = coZ.slice();
      const e2 = epI.slice(); const f2 = eoZ.slice();
      applyMove(c2, o2, e2, f2, P2MOVES[mi]);
      cpMove2[c * 10 + mi] = permRank(c2);
    }
  }
  // phase-2 UD-edge permutation (10 moves).
  for (let e = 0; e < EP_N; e++) {
    const ep = permUnrank(8, e);
    const full = ep.concat([8, 9, 10, 11]);
    for (let mi = 0; mi < 10; mi++) {
      const c2 = cpI.slice(); const o2 = coZ.slice();
      const e2 = full.slice(); const f2 = eoZ.slice();
      applyMove(c2, o2, e2, f2, P2MOVES[mi]);
      epMove2[e * 10 + mi] = permRank(e2.slice(0, 8));
    }
  }
  // phase-2 slice-edge permutation (10 moves).
  for (let s = 0; s < SP_N; s++) {
    const sp = permUnrank(4, s);
    const full = [0, 1, 2, 3, 4, 5, 6, 7, 8 + sp[0], 8 + sp[1], 8 + sp[2], 8 + sp[3]];
    for (let mi = 0; mi < 10; mi++) {
      const c2 = cpI.slice(); const o2 = coZ.slice();
      const e2 = full.slice(); const f2 = eoZ.slice();
      applyMove(c2, o2, e2, f2, P2MOVES[mi]);
      sliceMove2[s * 10 + mi] = permRank([e2[8] - 8, e2[9] - 8, e2[10] - 8, e2[11] - 8]);
    }
  }
}

// ------------------------------------------------------ pruning tables ----

/** BFS distances from 0 over a single-coordinate move table. */
function bfsSingle(n: number, moves: number, table: Uint16Array | Uint8Array): Int8Array {
  const dist = new Int8Array(n).fill(-1);
  const q = new Int32Array(n);
  dist[0] = 0;
  q[0] = 0;
  let head = 0;
  let tail = 1;
  while (head < tail) {
    const s = q[head++];
    const d = dist[s];
    const base = s * moves;
    for (let m = 0; m < moves; m++) {
      const ns = table[base + m];
      if (dist[ns] < 0) { dist[ns] = d + 1; q[tail++] = ns; }
    }
  }
  return dist;
}

/** BFS distances over the (flip, slice) product, indexed flip * 495 + slice. */
function bfsFlipSlice(): Int8Array {
  const n = FLIP_N * SLICE_N;
  const dist = new Int8Array(n).fill(-1);
  const q = new Int32Array(n);
  dist[0] = 0;
  q[0] = 0;
  let head = 0;
  let tail = 1;
  while (head < tail) {
    const s = q[head++];
    const d = dist[s];
    const fl = (s / SLICE_N) | 0;
    const sl = s % SLICE_N;
    const fb = fl * 18;
    const sb = sl * 18;
    for (let m = 0; m < 18; m++) {
      const ns = flipMove[fb + m] * SLICE_N + sliceMove[sb + m];
      if (dist[ns] < 0) { dist[ns] = d + 1; q[tail++] = ns; }
    }
  }
  return dist;
}

/** BFS distances over the (perm, slicePerm) product, indexed perm * 24 + sp. */
function bfsPermSlice(permMove: Uint16Array): Int8Array {
  const n = CP_N * SP_N;
  const dist = new Int8Array(n).fill(-1);
  const q = new Int32Array(n);
  dist[0] = 0;
  q[0] = 0;
  let head = 0;
  let tail = 1;
  while (head < tail) {
    const s = q[head++];
    const d = dist[s];
    const pm = (s / SP_N) | 0;
    const sp = s % SP_N;
    const pb = pm * 10;
    const sb = sp * 10;
    for (let mi = 0; mi < 10; mi++) {
      const ns = permMove[pb + mi] * SP_N + sliceMove2[sb + mi];
      if (dist[ns] < 0) { dist[ns] = d + 1; q[tail++] = ns; }
    }
  }
  return dist;
}

/** BFS distances over a two-coordinate product, indexed a * n2 + b. */
function bfsPair(n1: number, n2: number, t1: Uint16Array, t2: Uint16Array): Int8Array {
  const n = n1 * n2;
  const dist = new Int8Array(n).fill(-1);
  const q = new Int32Array(n);
  dist[0] = 0;
  q[0] = 0;
  let head = 0;
  let tail = 1;
  while (head < tail) {
    const s = q[head++];
    const d = dist[s];
    const a = (s / n2) | 0;
    const b = s % n2;
    const ab = a * 18;
    const bb = b * 18;
    for (let m = 0; m < 18; m++) {
      const ns = t1[ab + m] * n2 + t2[bb + m];
      if (dist[ns] < 0) { dist[ns] = d + 1; q[tail++] = ns; }
    }
  }
  return dist;
}

let twistPrun: Int8Array;
let flipSlicePrun: Int8Array;
let twistSlicePrun: Int8Array;
let twistFlipPrun: Int8Array;
let cpSlicePrun: Int8Array;
let epSlicePrun: Int8Array;

function buildPruningTables(): void {
  twistPrun = bfsSingle(TWIST_N, 18, twistMove);
  flipSlicePrun = bfsFlipSlice();
  twistSlicePrun = bfsPair(TWIST_N, SLICE_N, twistMove, sliceMove);
  twistFlipPrun = bfsPair(TWIST_N, FLIP_N, twistMove, flipMove);
  cpSlicePrun = bfsPermSlice(cpMove2);
  epSlicePrun = bfsPermSlice(epMove2);
}

/** Phase-1 heuristic: max of the four pairwise-combined pruning tables. */
function h1Of(tw: number, fl: number, sl: number): number {
  const a = twistPrun[tw];
  const b = flipSlicePrun[fl * SLICE_N + sl];
  const c = twistSlicePrun[tw * SLICE_N + sl];
  const d = twistFlipPrun[tw * FLIP_N + fl];
  return a > b ? (a > c ? (a > d ? a : d) : (c > d ? c : d)) : (b > c ? (b > d ? b : d) : (c > d ? c : d));
}

// ---------------------------------------------------------------- search ----

// Node budget for the whole run (deterministic: never the clock).
// Tuned so the 10-cube run stays well inside the 60 s wall on one CPU.
const TOTAL_NODES = 200000000;
let nodes = 0;
let nodeLimit = TOTAL_NODES;
let aborted = false;
let best = Infinity;
let bestSeq: number[] = [];
let totalCap = 18;
let stopAfterFirst = false;
let p2sol = new Map<number, number[]>();
let p2fail = new Map<number, number>();
let initCp: number[] = [];
let initCo: number[] = [];
let initEp: number[] = [];
let initEo: number[] = [];

const p1seq: number[] = new Array(14).fill(0);
const p2seq: number[] = new Array(20).fill(0);
let p2foundSeq: number[] | null = null;

/** Phase-2 coordinates of the cube reached by the first `target` phase-1 moves. */
function replayPhase2Coords(target: number): [number, number, number] {
  const cp = initCp.slice();
  const ep = initEp.slice();
  for (let i = 0; i < target; i++) {
    const m = p1seq[i];
    const face = (m / 3) | 0;
    const times = (m % 3) + 1;
    for (let k = 0; k < times; k++) {
      const bcp = BASIC_CP[face];
      const bep = BASIC_EP[face];
      const ncp = new Array(8);
      const nep = new Array(12);
      for (let j = 0; j < 8; j++) ncp[j] = cp[bcp[j]];
      for (let j = 0; j < 12; j++) nep[j] = ep[bep[j]];
      for (let j = 0; j < 8; j++) cp[j] = ncp[j];
      for (let j = 0; j < 12; j++) ep[j] = nep[j];
    }
  }
  return [permRank(cp), permRank(ep.slice(0, 8)), permRank([ep[8] - 8, ep[9] - 8, ep[10] - 8, ep[11] - 8])];
}

/** Replay a full move list on the initial cube and check it solves it. */
function verifySeq(seq: number[]): boolean {
  const cp = initCp.slice(); const co = initCo.slice();
  const ep = initEp.slice(); const eo = initEo.slice();
  for (const m of seq) applyMove(cp, co, ep, eo, m);
  for (let i = 0; i < 8; i++) if (cp[i] !== i || co[i] !== 0) return false;
  for (let i = 0; i < 12; i++) if (ep[i] !== i || eo[i] !== 0) return false;
  return true;
}

/** Shortest phase-2 solution (as 18-move indices) of length <= lim, or null. */
function solvePhase2(cp: number, ep: number, sp: number, lim: number): number[] | null {
  aborted = false;
  for (let d = 0; d <= lim; d++) {
    p2foundSeq = null;
    if (dfs2(0, d, cp, ep, sp, -1)) return p2foundSeq;
    if (nodes >= nodeLimit) { aborted = true; return null; }
  }
  return null;
}

function dfs2(depth: number, target: number, cp: number, ep: number, sp: number, lastFace: number): boolean {
  if (nodes >= nodeLimit) { aborted = true; return false; }
  nodes++;
  if (cp === 0 && ep === 0 && sp === 0) { p2foundSeq = p2seq.slice(0, depth); return true; }
  if (depth === target) return false;
  const h = Math.max(cpSlicePrun[cp * SP_N + sp], epSlicePrun[ep * SP_N + sp]);
  if (depth + h > target) return false;
  const rot = (cp * 13 + ep * 7 + sp * 3 + depth * 5) % 10;
  for (let k = 0; k < 10; k++) {
    const mi = (rot + k) % 10;
    const face = P2FACES[mi];
    if (face === lastFace) continue;
    if ((face ^ 3) === lastFace && face < lastFace) continue;
    p2seq[depth] = P2MOVES[mi];
    if (dfs2(depth + 1, target, cpMove2[cp * 10 + mi], epMove2[ep * 10 + mi], sliceMove2[sp * 10 + mi], face)) return true;
    if (nodes >= nodeLimit) { aborted = true; return false; }
  }
  return false;
}

/**
 * Phase-1 DFS enumerating solutions of depth exactly `target`.
 * Move pruning: never the same face twice running, and an opposite-face pair
 * only in increasing face order (U before D, R before L, F before B) — every
 * minimal solution has such a canonical form, so nothing is lost.
 * The move order is rotated by a deterministic hash of the node state so a
 * node-budgeted run samples many different branches instead of one subtree.
 */
function dfs1(depth: number, target: number, tw: number, fl: number, sl: number, lastFace: number): void {
  if (nodes >= nodeLimit) return;
  if (stopAfterFirst && best !== Infinity) return;
  nodes++;
  if (depth === target) {
    if (tw === 0 && fl === 0 && sl === 0) {
      const [cp, ep, sp] = replayPhase2Coords(target);
      const key = (cp * EP_N + ep) * SP_N + sp;
      let seq2 = p2sol.get(key);
      if (seq2 === undefined) {
        const lim = best === Infinity ? totalCap - target : best - 1 - target;
        const failLim = p2fail.get(key);
        if (lim >= 0 && (failLim === undefined || failLim < lim)) {
          const found = solvePhase2(cp, ep, sp, lim);
          if (found !== null) { seq2 = found; p2sol.set(key, found); }
          else if (!aborted) p2fail.set(key, lim);
        }
      }
      if (seq2 !== undefined) {
        const tot = target + seq2.length;
        if (tot < best) {
          const cand = p1seq.slice(0, target).concat(seq2);
          if (verifySeq(cand)) { best = tot; bestSeq = cand; }
        }
      }
    }
    return;
  }
  const h = h1Of(tw, fl, sl);
  if (depth + h > target) return;
  const rot = (tw * 31 + fl * 17 + sl * 7 + depth * 11) % 18;
  for (let k = 0; k < 18; k++) {
    const m = (rot + k) % 18;
    const face = (m / 3) | 0;
    if (face === lastFace) continue;
    if ((face ^ 3) === lastFace && face < lastFace) continue;
    p1seq[depth] = m;
    dfs1(depth + 1, target, twistMove[tw * 18 + m], flipMove[fl * 18 + m], sliceMove[sl * 18 + m], face);
    if (nodes >= nodeLimit) return;
    if (stopAfterFirst && best !== Infinity) return;
  }
}

function solveCube(facelets: string): number[] {
  const cube = fromFacelets(facelets);
  if (cube === null) return [];
  initCp = cube.cp; initCo = cube.co; initEp = cube.ep; initEo = cube.eo;
  const tw = twistOf(cube.co);
  const fl = flipOf(cube.eo);
  const sl = sliceOf(cube.ep);
  best = Infinity;
  bestSeq = [];
  p2sol = new Map();
  p2fail = new Map();
  const h1 = h1Of(tw, fl, sl);
  // Stage A: guarantee a solution first (plain two-phase, first solution,
  // total at most 22) so no cube is ever left unanswered.
  totalCap = 22;
  stopAfterFirst = true;
  for (let d1 = h1; d1 <= 12; d1++) {
    if (nodes >= nodeLimit) break;
    dfs1(0, d1, tw, fl, sl, -1);
    if (best !== Infinity) break;
  }
  stopAfterFirst = false;
  totalCap = 18;
  // Stage B: improve. Enumerate phase-1 solutions level by level, solving
  // phase 2 for each, keeping the shortest total. Each level gets an equal
  // share of the cube's remaining budget so no single level starves the rest.
  // Level 13 is included: its tree is too big to finish, but a budgeted
  // partial enumeration (move order rotated per node) still samples its
  // many G1 states, whose phase-2 completions are the shortest.
  if (best !== Infinity) {
    for (let d1 = h1; d1 <= 13; d1++) {
      if (nodes >= nodeLimit) break;
      const levelsLeft = 13 - d1 + 1;
      const levelLimit = nodes + Math.floor((nodeLimit - nodes) / levelsLeft);
      const savedLimit = nodeLimit;
      if (levelLimit < nodeLimit) nodeLimit = levelLimit;
      dfs1(0, d1, tw, fl, sl, -1);
      nodeLimit = savedLimit;
      if (best <= d1 + 1) break; // a deeper phase 1 cannot beat the best total
      if (best <= h1 + 1) break; // within one move of the absolute lower bound
    }
  }
  if (best === Infinity) {
    // Fallback: a plain first-solution search, phase 1 up to 14, total up to 22.
    totalCap = 22;
    stopAfterFirst = true;
    for (let d1 = 13; d1 <= 14; d1++) {
      if (nodes >= nodeLimit) break;
      dfs1(0, d1, tw, fl, sl, -1);
      if (best !== Infinity) break;
    }
    stopAfterFirst = false;
    totalCap = 18;
  }
  return bestSeq;
}

// ------------------------------------------------------------------ main ----

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

buildMoveTables();
buildPruningTables();
const ids = readdirSync(I).sort();
for (let ci = 0; ci < ids.length; ci++) {
  const id = ids[ci];
  const facelets = readFileSync(join(I, id, 'cube.txt'), 'utf8').trim();
  nodeLimit = nodes + Math.floor((TOTAL_NODES - nodes) / (ids.length - ci));
  const seq = solveCube(facelets);
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), seq.map(moveName).join(' ') + '\n');
  console.log(id + ' ' + seq.length + ' moves (nodes ' + nodes + ')');
}
console.log('total nodes ' + nodes);
