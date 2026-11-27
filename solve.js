// Fast drop-in for makefun-diff 1.0.0.
//
// Returns exactly what makefun-diff 1.0.0's diffPatch returns for every
// { old, new }: the same lines, the same Myers edit script (common prefix,
// then common suffix, then the greedy search that keeps, on each diagonal,
// the path furthest into the old text and breaks ties toward deletion),
// and the same patch text. This file is an original implementation written
// from the rule stated in the kit; it does not copy the reference code.
//
// Why it is faster: lines are hashed once to small integer ids, so every
// comparison in the search is one integer compare; the search keeps its
// V-history in flat Int32Arrays (one row per edit distance) instead of a
// linked list of path objects, so a diagonal step allocates nothing; the
// tokeniser slices lines out of the input without copying them; and the
// patch is built straight from the recovered runs.

const KEEP = 0;
const DEL = 1;
const INS = 2;
const CONTEXT = 3;

/** Split `text` into lines (each keeping its "\n", except a last line with
 *  none) and assign each distinct line an integer id, shared by both texts
 *  through `map` so equal lines get equal ids. */
function tokenize(text, lines, ids, map, nextId) {
  const len = text.length;
  let start = 0;
  while (start < len) {
    const nl = text.indexOf('\n', start);
    const end = nl === -1 ? len : nl + 1;
    const line = text.slice(start, end);
    let id = map.get(line);
    if (id === undefined) {
      id = nextId.value++;
      map.set(line, id);
    }
    lines.push(line);
    ids.push(id);
    start = end;
  }
  return nextId;
}

/**
 * The edit-script runs of A[a0..a1) into B[b0..b1), as [kind, count] pairs
 * in order, reproducing makefun-diff's greedy Myers search exactly:
 * for d = 0, 1, ... and k = -d..d step 2, the furthest point on k comes
 * from k-1 (a deletion) or k+1 (an insertion), whichever reaches further
 * into the old text, the deletion on a tie; a move past either text's end
 * is no candidate; from there every run of equal lines is followed as
 * far as it goes; the first path (smallest d, then smallest k) to reach
 * both ends is the script. The V-history is kept so the path can be
 * walked back with the same choices the forward search made.
 *
 * Speed: the search is banded. The winning path ends on diagonal
 * K = n - m, and any shortest path of D edits is on diagonal k at
 * distance d only when |k - K| <= D - d. With an upper bound Dhat >= D,
 * the band |k - K| <= Dhat - d therefore holds every shortest path, and
 * a diagonal in the band at d has both its predecessors in the band at
 * d - 1, so every V value in the band equals the unbanded search's and
 * the script found is exactly the unbanded one. Returns null when Dhat
 * is too small (no path reaches the end by Dhat); the caller then retries
 * with a larger Dhat.
 */
function myersRuns(A, B, a0, a1, b0, b1, Dhat) {
  const n = a1 - a0;
  const m = b1 - b0;
  if (n === 0) return m === 0 ? [] : [[INS, m]];
  if (m === 0) return [[DEL, n]];
  const K = n - m;

  // V-history in ONE flat Int32Array: row d starts at offset d*d (the
  // rows are 1, 3, 5, ... entries long), and V[d*d + k + d] holds X + 1
  // for the furthest point on diagonal k at distance d, or 0 when no path
  // reaches that diagonal. A and B carry distinct sentinels just past
  // the middle's ends (-1 and -2; real ids are >= 0), so a snake stops at
  // either end on a mismatch with no bounds checks.
  let cap = 1 << 20;
  let V = new Int32Array(cap);
  let x = 0;
  while (A[a0 + x] === B[b0 + x]) x++;
  V[0] = x + 1;
  if (x === n && x === m) return [[KEEP, n]];

  let D = -1;
  let Kk = 0;
  outer: for (let d = 1; d <= Dhat; d++) {
    const need = (d + 1) * (d + 1);
    if (need > cap) {
      let nc = cap;
      while (nc < need) nc *= 2;
      const nv = new Int32Array(nc);
      nv.set(V.subarray(0, d * d));
      V = nv;
      cap = nc;
    }
    const pOff = (d - 1) * (d - 1);
    const rOff = d * d;
    // The band at this d: k in [max(-d, K-(Dhat-d)), min(d, K+(Dhat-d))].
    // idx = k + d is even (k and d share parity); the loop steps by 2.
    // Inside the band, both predecessors of a diagonal sit in the band at
    // d - 1, so the middle diagonals load them guard-free; only the
    // absolute edges (k = -d, insertion only; k = d, deletion only) differ.
    let idxLo = Math.max(-d, K - (Dhat - d)) + d;
    if (idxLo % 2 !== 0) idxLo++;
    const idxHi = Math.min(d, K + (Dhat - d)) + d;
    const midLo = idxLo < 2 ? 2 : idxLo;
    const midHi = idxHi > 2 * d - 2 ? 2 * d - 2 : idxHi;
    if (idxLo === 0) {
      const s = V[pOff];
      if (s > 0 && s - 1 - (-d + 1) < m) {
        x = s - 1;
        let y = x + d;
        while (A[a0 + x] === B[b0 + y]) {
          x++;
          y++;
        }
        V[rOff] = x + 1;
        // Only diagonal K = n - m can reach both ends.
        if (x === n && -d === K) {
          D = d;
          Kk = -d;
          break outer;
        }
      }
    }
    for (let idx = midLo; idx <= midHi; idx += 2) {
      const k = idx - d;
      const sd = V[pOff + idx - 2];
      const si = V[pOff + idx];
      let xd = -1;
      if (sd > 0 && sd - 1 < n) xd = sd;
      let xi = -1;
      if (si > 0 && si - 1 - (k + 1) < m) xi = si - 1;
      if (xd < 0 && xi < 0) continue;
      // Tie (xd === xi) goes to the deletion, as makefun-diff prescribes.
      x = xd >= xi ? xd : xi;
      let y = x - k;
      while (A[a0 + x] === B[b0 + y]) {
        x++;
        y++;
      }
      V[rOff + idx] = x + 1;
      // Only diagonal K = n - m can reach both ends.
      if (k === K && x === n) {
        D = d;
        Kk = k;
        break outer;
      }
    }
    if (idxHi === 2 * d) {
      const s = V[pOff + 2 * d - 2];
      if (s > 0 && s - 1 < n) {
        x = s;
        let y = x - d;
        while (A[a0 + x] === B[b0 + y]) {
          x++;
          y++;
        }
        V[rOff + 2 * d] = x + 1;
        // Only diagonal K = n - m can reach both ends.
        if (x === n && d === K) {
          D = d;
          Kk = d;
          break outer;
        }
      }
    }
  }
  if (D < 0) return null;

  // Walk the winning path back, re-making each forward choice from the
  // stored V-history, and collect the runs in reverse order.
  const revKind = [];
  const revCount = [];
  const push = (kind, count) => {
    if (count <= 0) return;
    const last = revKind.length - 1;
    if (last >= 0 && revKind[last] === kind) revCount[last] += count;
    else {
      revKind.push(kind);
      revCount.push(count);
    }
  };
  x = n;
  let y = m;
  let k = K;
  for (let d = D; d >= 1; d--) {
    const pOff = (d - 1) * (d - 1);
    const idx = k + d;
    let xd = -1;
    if (idx >= 2) {
      const s = V[pOff + idx - 2];
      if (s > 0 && s - 1 < n) xd = s;
    }
    let xi = -1;
    if (idx <= 2 * d - 2) {
      const s = V[pOff + idx];
      if (s > 0 && s - 1 - (k + 1) < m) xi = s - 1;
    }
    const del = xd >= xi;
    const pk = del ? k - 1 : k + 1;
    // X just after this step's edit, before its snake.
    const xb = del ? xd : xi;
    const yb = xb - k;
    const snake = x - xb;
    if (snake !== y - yb) throw new Error('makefun-diff: backtrack mismatch');
    push(KEEP, snake);
    push(del ? DEL : INS, 1);
    // Back to the previous path's position after its snake.
    x = del ? xd - 1 : xi;
    y = x - pk;
    k = pk;
  }
  push(KEEP, V[0] - 1);

  // Reverse into forward order, merging runs of one kind.
  const runs = [];
  for (let i = revKind.length - 1; i >= 0; i--) {
    const kind = revKind[i];
    const count = revCount[i];
    const last = runs.length - 1;
    if (last >= 0 && runs[last][0] === kind) runs[last][1] += count;
    else runs.push([kind, count]);
  }
  return runs;
}

/** make.fun's own patch of input.old into input.new, as one string. */
export function run(input) {
  if (input === null || typeof input !== 'object' || typeof input.old !== 'string' || typeof input.new !== 'string') {
    throw new TypeError('makefun-diff: the input is { old, new }, two strings');
  }
  const map = new Map();
  const nextId = { value: 0 };
  const aLines = [];
  const bLines = [];
  const aIdsList = [];
  const bIdsList = [];
  tokenize(input.old, aLines, aIdsList, map, nextId);
  tokenize(input.new, bLines, bIdsList, map, nextId);
  const n = aIdsList.length;
  const m = bIdsList.length;
  // Flat id arrays with one spare slot each for the end sentinel.
  const aIds = new Int32Array(n + 1);
  const bIds = new Int32Array(m + 1);
  aIds.set(aIdsList);
  bIds.set(bIdsList);

  // A lower bound on the edit distance D, from the line multisets: the
  // kept lines are a common subsequence, so at most c of them exist,
  // where c sums min(countA, countB) over distinct lines; hence
  // D >= (n - c) + (m - c). The search's first Dhat is this bound plus a
  // margin (the observed gap D - LB stays well under it); if a Dhat ever
  // proves too small the banded search reports null and we retry larger,
  // so the result stays exactly the unbanded search's.
  const ca = new Int32Array(nextId.value);
  const cb = new Int32Array(nextId.value);
  for (let i = 0; i < n; i++) ca[aIds[i]]++;
  for (let i = 0; i < m; i++) cb[bIds[i]]++;
  let common = 0;
  for (let i = 0; i < nextId.value; i++) common += ca[i] < cb[i] ? ca[i] : cb[i];
  const lb = n + m - 2 * common;

  // The common prefix, then the common suffix of what is left.
  let prefix = 0;
  while (prefix < n && prefix < m && aIds[prefix] === bIds[prefix]) prefix++;
  let suffix = 0;
  while (suffix < n - prefix && suffix < m - prefix && aIds[n - 1 - suffix] === bIds[m - 1 - suffix]) suffix++;

  // Distinct end sentinels for the search's snakes (real ids are >= 0).
  aIds[n - suffix] = -1;
  bIds[m - suffix] = -2;

  const runs = [];
  if (prefix > 0) runs.push([KEEP, prefix]);
  let mid = null;
  for (let Dhat = lb + 2200; mid === null; Dhat += 1000) {
    mid = myersRuns(aIds, bIds, prefix, n - suffix, prefix, m - suffix, Dhat);
  }
  for (let i = 0; i < mid.length; i++) {
    const r = mid[i];
    const last = runs.length - 1;
    if (last >= 0 && runs[last][0] === r[0]) runs[last][1] += r[1];
    else runs.push(r);
  }
  if (suffix > 0) {
    const last = runs.length - 1;
    if (last >= 0 && runs[last][0] === KEEP) runs[last][1] += suffix;
    else runs.push([KEEP, suffix]);
  }

  // The change runs: each a stretch of deletions and insertions between
  // two kept lines, at old line o and new line p.
  const changes = [];
  let o = 0;
  let p = 0;
  let deleted = 0;
  let inserted = 0;
  for (let i = 0; i < runs.length; i++) {
    const kind = runs[i][0];
    const count = runs[i][1];
    if (kind === KEEP) {
      o += count;
      p += count;
      continue;
    }
    let c = changes.length === 0 ? undefined : changes[changes.length - 1];
    if (c === undefined || c.o + c.dels !== o || c.p + c.ins !== p) {
      c = { o, p, dels: 0, ins: 0 };
      changes.push(c);
    }
    if (kind === DEL) {
      c.dels += count;
      o += count;
      deleted += count;
    } else {
      c.ins += count;
      p += count;
      inserted += count;
    }
  }

  // The hunks: change runs at most 2 * CONTEXT kept lines apart share one.
  const hunks = [];
  for (let i = 0; i < changes.length; i++) {
    const c = changes[i];
    const h = hunks.length === 0 ? undefined : hunks[hunks.length - 1];
    const prev = h === undefined ? undefined : h[h.length - 1];
    if (prev !== undefined && c.o - (prev.o + prev.dels) <= 2 * CONTEXT) h.push(c);
    else hunks.push([c]);
  }

  const out = [`makefun-diff/1 old=${n} new=${m} hunks=${hunks.length} deleted=${deleted} inserted=${inserted}\n`];
  for (let hi = 0; hi < hunks.length; hi++) {
    const h = hunks[hi];
    const first = h[0];
    const last = h[h.length - 1];
    const oldStart = first.o - CONTEXT < 0 ? 0 : first.o - CONTEXT;
    const newStart = first.p - (first.o - oldStart);
    const after = n - (last.o + last.dels) < CONTEXT ? n - (last.o + last.dels) : CONTEXT;
    const oldEnd = last.o + last.dels + after;
    const newEnd = last.p + last.ins + after;
    out.push(`@ ${oldStart + 1} ${oldEnd - oldStart} ${newStart + 1} ${newEnd - newStart}\n`);
    let at = oldStart;
    for (let ci = 0; ci < h.length; ci++) {
      const c = h[ci];
      for (; at < c.o; at++) {
        const line = aLines[at];
        if (line.endsWith('\n')) {
          out.push('=', line);
        } else {
          out.push('=', line, '\n%\n');
        }
      }
      for (let j = 0; j < c.dels; j++) {
        const line = aLines[c.o + j];
        if (line.endsWith('\n')) {
          out.push('-', line);
        } else {
          out.push('-', line, '\n%\n');
        }
      }
      for (let j = 0; j < c.ins; j++) {
        const line = bLines[c.p + j];
        if (line.endsWith('\n')) {
          out.push('+', line);
        } else {
          out.push('+', line, '\n%\n');
        }
      }
      at = c.o + c.dels;
    }
    for (; at < oldEnd; at++) {
      const line = aLines[at];
      if (line.endsWith('\n')) {
        out.push('=', line);
      } else {
        out.push('=', line, '\n%\n');
      }
    }
  }
  return out.join('');
}
