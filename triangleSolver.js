const TriangleSolver = (() => {
  // A cell consists of the wedges along its north, east, south and west edges.
  // A wedge centre (scaled by six) lies strictly off every legal crease.
  const axes = { x: [1, 0], y: [0, 1], diagDown: [1, -1], diagUp: [1, 1] };
  const N = 324;
  const wedges = Array.from({ length: N }, (_, i) => {
    const x = (i >> 2) % 9,
      y = Math.floor(i / 36),
      e = i % 4;
    const corners = [
      [x, y],
      [x + 1, y],
      [x + 1, y + 1],
      [x, y + 1],
    ];
    return {
      x,
      y,
      e,
      cx: 6 * x + [3, 5, 3, 1][e],
      cy: 6 * y + [1, 3, 5, 3][e],
      points: [corners[e], corners[(e + 1) % 4], [x + 0.5, y + 0.5]],
    };
  });
  const byCenter = new Map(wedges.map(({ cx, cy }, i) => [cx * 1000 + cy, i]));
  const maps = new Map();
  function mapping({ axis, line, side }) {
    const key = axis + line + side;
    if (maps.has(key)) return maps.get(key);
    const [a, b] = axes[axis],
      pairs = [];
    wedges.forEach(({ cx, cy }, i) => {
      const d = a * cx + b * cy - 6 * line;
      if ((side === "min") !== d < 0) return;
      const k = (2 * d) / (a * a + b * b);
      pairs.push(i, byCenter.get((cx - k * a) * 1000 + (cy - k * b)) ?? -1);
    });
    maps.set(key, new Int16Array(pairs));
    return maps.get(key);
  }
  const corners = ["NW", "NE", "SE", "SW"];
  function token(a, b, c, d) {
    if (a === b && b === c && c === d) return ".XW"[a];
    const values = [a, b, c, d];
    for (let i = 0; i < 4; i++) {
      const v = values[i],
        other = values[(i + 1) % 4];
      if (v > other && v === values[(i + 3) % 4] && other === values[(i + 2) % 4])
        return (v === 1 ? "x" : other ? "wb" : "w") + corners[i];
    }
    return null;
  }
  function asGrid(ink) {
    const grid = [];
    for (let i = 0; i < N; i += 4) {
      const t = token(ink[i], ink[i + 1], ink[i + 2], ink[i + 3]);
      if (!t) return null;
      if (i % 36 === 0) grid.push([]);
      grid.at(-1).push(t);
    }
    return grid;
  }
  // Track just the outer surfaces during search. Signed indices are one-based,
  // positive on the printed side and negative on the reverse. Zero means air.
  const flat = Int16Array.from(wedges, (_, i) => i + 1);
  const top = new Int16Array(N),
    bottom = new Int16Array(N),
    ink = new Uint8Array(N);
  function sample(random, diagonals, initial) {
    const seq = [];
    let l = 0,
      r = initial?.right || 9,
      t = 0,
      b = 9;
    if (initial) {
      l = initial.left;
      t = initial.e;
    }
    top.set(initial?.top || flat);
    bottom.set(initial?.bottom || flat);
    const pick = (n) => Math.floor(random() * n);
    while (r - l > 4 || b - t > 4) {
      const w = r - l,
        h = b - t;
      const side = pick(2) ? "min" : "max";
      const lo = side === "min";
      let axis, line;
      if (diagonals && (seq.length === 0 || random() < 0.52 || w + h <= 10)) {
        const s = 1 + pick(Math.min(w, h) - 1);
        axis = pick(2) ? "diagDown" : "diagUp";
        line = axis === "diagDown" ? (lo ? l - b + s : r - t - s) : lo ? l + t + s : r + b - s;
        diagonals--;
      } else {
        const vert = h === 4 || (w > 4 && pick(2));
        const len = vert ? w : h;
        const s = 1 + pick(Math.min(len >> 1, len - 4));
        axis = vert ? "x" : "y";
        line = vert ? (lo ? (l += s) : (r -= s)) : lo ? (t += s) : (b -= s);
      }
      const fold = { axis, line, side };
      const pairs = mapping(fold);
      let gain = 0,
        overlap = 0;
      for (let j = 0; j < pairs.length; j += 2) {
        const u = pairs[j],
          v = pairs[j + 1];
        if (!top[u] || !top[v]) continue;
        overlap++;
        gain += (top[u] > 0) + (top[v] > 0) - (bottom[u] < 0) - (bottom[v] < 0);
      }
      if (!overlap) return;
      // Prefer a direction that leaves more printed faces outside, but
      // sometimes hide them temporarily to make room for a later reversal.
      const under = random() < (gain > 0 ? 0.87 : gain < 0 ? 0.13 : 0.5);
      fold.under = under;
      seq.push(fold);
      for (let j = 0; j < pairs.length; j += 2) {
        const u = pairs[j],
          v = pairs[j + 1];
        if (!top[u]) continue;
        if (v < 0) return;
        if (!under || !top[v]) top[v] = -bottom[u];
        if (under || !bottom[v]) bottom[v] = -top[u];
        top[u] = bottom[u] = 0;
      }
    }
    if (diagonals) return;
    ink.fill(0);
    for (let y = t; y < b; y++) {
      for (let i = y * 36 + l * 4; i < y * 36 + r * 4; i++) {
        if (top[i] <= 0 || bottom[i] >= 0) return;
        ink[top[i] - 1] = 1;
        ink[-bottom[i] - 1] = 2;
      }
    }
    const grid = asGrid(ink);
    if (grid) return { grid, sequence: seq };
  }
  function metrics(grid) {
    let cuts = 0,
      links = 0,
      islands = 0;
    const g = grid.flat();
    const color = (t) => (t === "." ? 0 : t.startsWith("wb") ? 3 : t.toUpperCase().startsWith("X") ? 1 : 2);
    const c = g.map(color);
    for (let i = 0; i < 81; i++) {
      if (!c[i]) continue;
      cuts += +(g[i].length > 1);
      let k = 0;
      for (const j of [i - 9, i + 9, i % 9 ? i - 1 : -1, i % 9 < 8 ? i + 1 : -1]) if (c[j] & c[i]) k++;
      links += k;
      islands += +(k === 0);
    }
    return [cuts, links / 2, islands];
  }
  const levels = {
    gentle: { folds: [5, 6], diagonals: [1, 2], cuts: [2, 8] },
    classic: { folds: [6, 8], diagonals: [2, 3], cuts: [8, 16] },
    expert: { folds: [8, 11], diagonals: [3, 5], cuts: [14, 26] },
  };
  function solidBlock(grid) {
    for (let y = 0; y <= 5; y++)
      for (let x = 0; x <= 5; x++) {
        const c = grid[y][x];
        if (
          (c === "W" || c === "X") &&
          grid.slice(y, y + 4).every((r) => r.slice(x, x + 4).every((t) => t === c))
        )
          return true;
      }
    return false;
  }
  function inverse(t) {
    if (t === ".") return t;
    if (t.startsWith("wb")) return "wb" + corners[(corners.indexOf(t.slice(2)) + 2) % 4];
    return { x: "w", w: "x", X: "W", W: "X" }[t[0]] + t.slice(1);
  }
  function distinct(grid, library) {
    const g = grid.flat(),
      flipped = g.map(inverse);
    return library.every((ref) => {
      let a = 0,
        b = 0;
      for (let i = 0; i < 81; i++) {
        a += +(g[i] !== ref[i]);
        b += +(flipped[i] !== ref[i]);
        if (a >= 10 && b >= 10) return true;
      }
      return false;
    });
  }
  const within = (v, [lo, hi]) => v >= lo && v <= hi;
  // Match the distribution of clue shapes and clusters. Only counts influence
  // construction. The original layouts are used solely as an exclusion set.
  function generate(seed, level, library, random) {
    const spec = levels[level];
    const profiles = library
      .filter((_, i) => i % 8 === 0)
      .map(metrics)
      .filter(([cuts]) => within(cuts, spec.cuts));
    const target = profiles[Math.floor(random() * profiles.length)];
    if (!target) throw Error("No library profiles available.");
    let best = null;
    const cap = level === "expert" ? 90000 : 12000;
    for (let attempt = 1; attempt <= cap; attempt++) {
      const [min, max] = spec.diagonals;
      const diagonals = min + Math.floor(random() * (max - min + 1));
      const candidate = sample(random, diagonals);
      if (!candidate || !within(candidate.sequence.length, spec.folds)) continue;
      const { grid, sequence } = candidate;
      const [cuts, links, islands] = metrics(grid);
      if (!within(cuts, spec.cuts) || islands > 5 || links < 28 || links > 48 || solidBlock(grid)) continue;
      const score =
        Math.abs(cuts - target[0]) + Math.abs(links - target[1]) * 0.65 + Math.abs(islands - target[2]);
      if (best && score >= best.score) continue;
      if (!distinct(grid, library)) continue;
      best = { score, grid, sequence, attempt, diagonals, cuts, links, islands };
      if (score <= 2.5 || attempt > cap / 3) break;
    }
    if (!best) return null;
    const { grid, sequence, attempt, diagonals, cuts, links, islands } = best;
    const { frames } = replay(sequence, grid);
    return {
      grid,
      certificate: {
        version: 10,
        generator: "Full-crease paper folding",
        simulationType: "triangle",
        seed,
        level,
        attempt,
        exactFoldValidated: true,
        model:
          "Origin at top left. Creases use x, y, x − y or x + y in grid units. Move the smaller coordinate side for min and the larger for max. Under places the reversed layers beneath the sheet.",
        sequence,
        diagonalFolds: diagonals,
        checks: {
          halfOrSplitCells: cuts,
          adjacentPairs: links,
          isolatedCells: islands,
          peakLayers: Math.max(...frames.map((f) => f.depth)),
          topBlackArea: 16,
          bottomWhiteArea: 16,
        },
      },
    };
  }
  // Relax the full-fold problem to the painted wedges. A whole-side fold
  // never separates a coincident pair. Same-colour overlaps and opposite
  // colours facing the same way therefore cannot be repaired later.
  function wholeTest(grid, budget = 10000) {
    const pts = [];
    for (const t of wedges) {
      const token = grid[t.y][t.x];
      const hit = token.endsWith("NW")
        ? [0, 3]
        : token.endsWith("NE")
          ? [0, 1]
          : token.endsWith("SW")
            ? [2, 3]
            : [1, 2];
      const ink =
        token.length === 1
          ? token
          : hit.includes(t.e)
            ? token[0].toUpperCase()
            : token.startsWith("wb")
              ? "X"
              : ".";
      if (ink !== ".") pts.push(t.cx, t.cy, ink === "X" ? 1 : 2);
    }
    if (pts.length !== 384) throw Error("Expected balanced ink.");
    const seen = new Set(),
      occupied = new Int32Array(256 * 256);
    let branches = 0;
    function visit(points, depth) {
      if (depth > 80 || seen.size >= budget) return "unknown";
      const lo = [Infinity, Infinity, Infinity, Infinity],
        hi = lo.map(() => -Infinity);
      for (let j = 0; j < 384; j += 3) {
        const x = points[j],
          y = points[j + 1];
        lo[0] = Math.min(lo[0], x);
        hi[0] = Math.max(hi[0], x);
        lo[1] = Math.min(lo[1], y);
        hi[1] = Math.max(hi[1], y);
        lo[2] = Math.min(lo[2], x - y);
        hi[2] = Math.max(hi[2], x - y);
        lo[3] = Math.min(lo[3], x + y);
        hi[3] = Math.max(hi[3], x + y);
      }
      if (hi[0] - lo[0] === 22 && hi[1] - lo[1] === 22) return "possible";
      const dx = 6 * Math.floor(lo[0] / 6),
        dy = 6 * Math.floor(lo[1] / 6);
      const key = [];
      for (let j = 0; j < 384; j += 3)
        key.push(((points[j] - dx) * 128 + points[j + 1] - dy) * 4 + points[j + 2] - 1);
      key.sort((a, b) => a - b);
      const id = String.fromCharCode(...key);
      if (seen.has(id)) return "blocked";
      seen.add(id);
      const out = new Int16Array(384);
      // Either moving side gives the same geometry up to reflecting and
      // turning over the entire packet. Move the shorter projection.
      for (let a = 0; a < 4; a++) {
        nextLine: for (let l = 6 * Math.ceil(lo[a] / 6); l < hi[a]; l += 6) {
          const min = 2 * l <= hi[a] + lo[a];
          const stamp = ++branches * 8;
          for (let j = 0; j < 384; j += 3) {
            let x = points[j],
              y = points[j + 1],
              c = points[j + 2];
            const d = (a === 0 ? x : a === 1 ? y : a === 2 ? x - y : x + y) - l;
            if (d < 0 === min) {
              if (a === 0) x -= 2 * d;
              if (a === 1) y -= 2 * d;
              if (a === 2) {
                x -= d;
                y += d;
              }
              if (a === 3) {
                x -= d;
                y -= d;
              }
              c = c > 2 ? c - 2 : c + 2;
            }
            const slot = (x - dx + 80) * 256 + y - dy + 80,
              other = occupied[slot] - stamp;
            if (other > 0) {
              if (other + c !== 5) continue nextLine;
              occupied[slot] = stamp + 6;
            } else occupied[slot] = stamp + c;
            out[j] = x;
            out[j + 1] = y;
            out[j + 2] = c;
          }
          const result = visit(out, depth + 1);
          if (result !== "blocked") return result;
        }
      }
      return "blocked";
    }
    const status = visit(pts, 0);
    return { status, states: seen.size, branches };
  }
  // Work in a canonical frame with the strip hinged on the left. The two
  // corners of the folded strip can be manipulated independently.
  function base(d, e, k) {
    const piles = Array.from(flat, () => []);
    for (let i = 0; i < 324; i++) {
      const w = wedges[i],
        x = w.cx - 6 * d,
        y = w.cy - 6 * e;
      const X = Math.abs(x),
        Y = Math.abs(y);
      let a = X,
        b = Y,
        sign = 1,
        order = 0;
      if (x < 0) {
        sign = -1;
        order = 1;
        if (y <= -X) {
          a = -X;
          order = 3;
        } else if (e && y < X) {
          a = y;
          b = X;
          sign = 1;
          order = 2;
        }
      } else if (y < 0) {
        sign = -1;
        order = 3;
      }
      if (k && X + 54 - w.cy < 6 * k) {
        a = w.cy - (54 - 6 * k);
        b = 54 - 6 * k + X - 6 * e;
        sign = -sign;
        order = x < 0 ? 0.7 : 0.3;
      }
      let j = byCenter.get((a + 6 * d) * 1000 + b + 6 * e);
      if (j === undefined) throw Error([d, e, k, i, a, b]);
      piles[j].push([order, sign * (i + 1)]);
    }
    return piles.map((p) => p.sort((a, b) => b[0] - a[0]).map((t) => t[1]));
  }
  function init(piles) {
    const a = new Int16Array(N),
      b = new Int16Array(N);
    for (let i = 0; i < N; i++) {
      a[i] = piles[i].at(-1) || 0;
      b[i] = piles[i][0] || 0;
    }
    return { top: a, bottom: b };
  }
  // An orthogonal change of frame lets the same pocket be opened from any edge.
  // The exported crease axes and the source wedge numbers are in sheet coordinates.
  const orientations = Array.from({ length: 8 }, (_, code) => {
    function world(x, y, span = 9) {
      if (code & 1) x = span - x;
      if (code & 2) y = span - y;
      return code & 4 ? [y, x] : [x, y];
    }
    function local(x, y) {
      if (code & 4) [x, y] = [y, x];
      return [code & 1 ? 9 - x : x, code & 2 ? 9 - y : y];
    }
    const index = wedges.map(({ cx, cy }) => {
      const [x, y] = world(cx, cy, 54);
      return byCenter.get(x * 1000 + y);
    });
    const signed = (id) => Math.sign(id) * (1 + index[Math.abs(id) - 1]);
    function move(f) {
      const [a, b] = axes[f.axis],
        [x, y] = local(0, 0);
      const value = (p, q) => a * (p - x) + b * (q - y);
      const A = value(...local(1, 0)),
        B = value(...local(0, 1)),
        factor = A || B;
      const axis = A ? (B ? (A === B ? "diagUp" : "diagDown") : "x") : "y";
      const side = factor > 0 ? f.side : f.side === "min" ? "max" : "min";
      const result = { ...f, axis, line: (f.line - a * x - b * y) / factor, side };
      if (f.anchor) result.anchor = signed(f.anchor);
      if (f.kind === "squash" || f.kind === "tuck") result.basis = code;
      return result;
    }
    return { world, local, index, signed, move };
  });
  function opening(d, e, k, frame) {
    const list = [{ axis: "x", side: "min", line: d, under: true }];
    if (k) list.push({ kind: "tuck", axis: "diagDown", side: "min", line: d - 9 + k, under: true });
    if (e) list.push({ kind: "squash", axis: "y", side: "min", line: e, under: true });
    return list.map(frame.move);
  }
  function allowed(d, e, k) {
    return (
      [d, e, k].every(Number.isInteger) &&
      d >= 1 &&
      d <= 4 &&
      e >= 0 &&
      e <= 4 &&
      k >= 0 &&
      k <= d &&
      Math.max(2 * e, e + d) + k <= 9
    );
  }
  function same(a, b) {
    return Object.keys(a).length === Object.keys(b).length && Object.keys(a).every((k) => a[k] === b[k]);
  }
  function openingParams(seq, i) {
    const f = seq[i],
      basis = f.basis;
    if (!Number.isInteger(basis) || !orientations[basis] || i > 2)
      throw Error("Invalid pocket orientation.");
    const frame = orientations[basis];
    const d = frame.local(seq[0].line, seq[0].line)[0];
    const e = f.kind === "squash" ? frame.local(f.line, f.line)[1] : 0;
    const hasTuck = seq[1].kind === "tuck";
    const k = hasTuck ? [1, 2, 3, 4].find((v) => same(opening(d, 0, v, frame)[1], seq[1])) : 0;
    if (!allowed(d, e, k)) throw Error("These creases cannot open an unobstructed pocket.");
    const expected = opening(d, e, k, frame);
    if (expected.length !== i + 1 || expected.some((m, j) => !same(m, seq[j])))
      throw Error("Missing pocket hinge or invalid step order.");
    return { d, e, k, frame };
  }
  function foldStacks(piles, f) {
    const pairs = mapping(f);
    let contact = false;
    for (let j = 0; j < pairs.length; j += 2) {
      const u = pairs[j],
        v = pairs[j + 1];
      if (!piles[u].length) continue;
      if (v < 0) return false;
      if (piles[v].length) contact = true;
      const moved = piles[u].reverse().map((i) => -i);
      piles[v] = f.under ? moved.concat(piles[v]) : piles[v].concat(moved);
      piles[u] = [];
    }
    return contact;
  }
  function fromStacks(piles) {
    ink.fill(0);
    let n = 0;
    for (const p of piles)
      if (p.length) {
        if (p.at(-1) < 0 || p[0] > 0) return null;
        ink[p.at(-1) - 1] = 1;
        ink[-p[0] - 1] = 2;
        n++;
      }
    return n === 64 ? asGrid(ink) : null;
  }
  const neighbors = wedges.map(({ x, y, e }, i) => {
    const result = [i - e + ((e + 1) % 4), i - e + ((e + 3) % 4)];
    if ([y > 0, x < 8, y < 8, x > 0][e]) result.push(i + [-34, 6, 34, -6][e]);
    return result;
  });
  // Cut the *source adjacency graph* at the proposed crease, never through
  // paper. All triangles connected to the anchor on that side have to turn
  // together, and the entire section must be accessible from the same face.
  function flapOptions(piles, fold, partial = false) {
    const pairs = mapping(fold),
      mask = new Uint8Array(N),
      edges = [];
    for (let j = 0; j < pairs.length; j += 2) {
      const u = pairs[j],
        v = pairs[j + 1];
      if (!piles[u].length) continue;
      if (!partial && !piles[v]?.length) return [];
      edges.push(u, v);
      for (const id of piles[u]) mask[Math.abs(id) - 1] = 1;
    }
    const list = [];
    for (let j = 0; j < edges.length; j += 2)
      for (const id of piles[edges[j]]) {
        const anchor = Math.abs(id) - 1;
        if (mask[anchor] !== 1) continue;
        const todo = [anchor];
        mask[anchor] = 2;
        for (const z of todo)
          for (const near of neighbors[z])
            if (mask[near] === 1) {
              todo.push(near);
              mask[near] = 2;
            }
        if (todo.length >= (partial ? 2 : 4) && (!fold.anchor || todo.includes(fold.anchor - 1)))
          for (const under of [false, true]) {
            if (fold.anchor && fold.under !== under) continue;
            const copy = piles.slice(),
              moving = new Map();
            let ok = true;
            for (let a = 0; a < edges.length; a += 2) {
              const u = edges[a],
                v = edges[a + 1],
                pile = piles[u];
              const section = pile.filter((id) => mask[Math.abs(id) - 1] === 2);
              if (!section.length) continue;
              const count = section.length;
              if (
                !piles[v]?.length ||
                count === pile.length ||
                section.some((val, j) => val !== pile[under ? j : pile.length - count + j])
              ) {
                ok = false;
                break;
              }
              moving.set(u, section);
              const flipped = section
                .slice()
                .reverse()
                .map((id) => -id);
              copy[u] = under ? pile.slice(count) : pile.slice(0, -count);
              copy[v] = under ? flipped.concat(piles[v]) : piles[v].concat(flipped);
            }
            if (ok) {
              const grid = fromStacks(copy);
              if (partial || grid)
                list.push({
                  f: { ...fold, kind: "flap", under, anchor: fold.anchor || anchor + 1 },
                  grid,
                  piles: copy,
                  moving,
                });
            }
          }
        for (const z of todo) mask[z] = 3;
      }
    return list;
  }
  function candidates(piles) {
    const coords = wedges.filter((w, i) => piles[i].length);
    const x = Math.min(...coords.map((w) => w.x)),
      y = Math.min(...coords.map((w) => w.y));
    const list = [];
    for (let s = 1; s <= 3; s++) {
      for (const side of ["min", "max"]) {
        const l = side === "min";
        for (const [axis, line] of [
          ["diagUp", x + y + (l ? s : 8 - s)],
          ["diagDown", x - y + (l ? s - 4 : 4 - s)],
          ["x", x + (l ? s : 4 - s)],
          ["y", y + (l ? s : 4 - s)],
        ]) {
          const f = { axis, line, side };
          list.push(...flapOptions(piles, f));
        }
      }
    }
    return list;
  }
  // Independently replay the pocket from the current stacks. Each mobile
  // panel has its own rigid motion. Keep its original IDs for the player.
  function pocket(piles, seq, i, faces) {
    const { d, e, k, frame } = openingParams(seq, i);
    const squash = seq[i].kind === "squash";
    const next = Array.from(flat, () => []);
    const add = (idx, x, y, id, part, rank, flip = false) => {
      const dest = byCenter.get(x * 1000 + y);
      if (dest === undefined) throw Error("Pocket leaves the sheet.");
      next[frame.index[dest]].push({ id: flip ? -id : id, rank });
      if (faces)
        faces.push({ points: wedges[frame.index[idx]].points, part, top: id, base: -id, order: rank });
    };
    for (let idx = 0; idx < N; idx++) {
      const stack = piles[frame.index[idx]];
      if (!stack.length) continue;
      const { cx: x, cy: y } = wedges[idx],
        X = x - 6 * d;
      if (!squash) {
        // Inside reverse. The two outside skins become the two inside
        // skins in reverse order. Neither of the turned tips is exposed.
        const tip = X + 54 - y < 6 * k;
        for (const id of stack) {
          const leaf = id < 0;
          if (tip) {
            if (stack.length !== 2) throw Error("An inside reverse needs two folded layers.");
            add(
              idx,
              y + 6 * (d - 9 + k),
              x - 6 * (d - 9 + k),
              id,
              leaf ? "lowerTip" : "upperTip",
              leaf ? 2 : 1,
              true,
            );
          } else add(idx, x, y, id, leaf ? "leaf" : "body", leaf ? 3 : 0);
        }
      } else {
        // At the pivot (d,e), the folded strip fans into three sectors.
        // The two diagonal rays bound the triangular roof (X,Y) -> (Y,X).
        const Y = y - 6 * e;
        for (let j = 0; j < stack.length; j++) {
          const id = stack[j];
          if (Y >= d * 6) add(idx, x, y, id, "body", (stack.length - j - 1) / 4);
          else if (id > 0) {
            if (Y < 0) add(idx, x, 6 * e - Y, id, "turn", 3, true);
            else add(idx, x, y, id, "body", 0);
          } else if (Y >= X) add(idx, x, y, id, "body", 1);
          else if (Y <= -X) add(idx, 6 * d - X, 6 * e - Y, id, "wing", 3);
          else add(idx, 6 * d + Y, 6 * e + X, id, "roof", 2, true);
        }
      }
    }
    return next.map((stack) => stack.sort((a, b) => b.rank - a.rank).map((t) => t.id));
  }
  function replay(sequence, grid) {
    if (!Array.isArray(sequence) || !sequence.length || sequence.length > 24)
      throw Error("Expected a finite sequence of folds.");
    let piles = Array.from(flat, (id) => [id]);
    const frames = [];
    for (let i = 0; i <= sequence.length; i++) {
      const f = sequence[i] || null;
      if (
        i < sequence.length &&
        (!f ||
          !Object.hasOwn(axes, f.axis) ||
          !Number.isInteger(f.line) ||
          Math.abs(f.line) > 18 ||
          !["min", "max"].includes(f.side) ||
          typeof f.under !== "boolean" ||
          !["flap", "tuck", "squash", "spread", "twist", "swivel", undefined].includes(f.kind) ||
          Object.keys(f).some(
            (k) =>
              ![
                "axis",
                "side",
                "line",
                "under",
                ...(f.kind === "swivel"
                  ? ["kind", "basis", "d"]
                  : f.kind === "flap"
                    ? ["kind", "anchor"]
                    : f.kind
                      ? ["kind", "basis"]
                      : []),
              ].includes(k),
          ))
      )
        throw Error("Invalid crease, side or direction.");
      const live = wedges.filter((w, j) => piles[j].length),
        xs = live.map((w) => w.x),
        ys = live.map((w) => w.y);
      const faces = [],
        view = {
          x0: Math.min(...xs),
          x1: Math.max(...xs) + 1,
          y0: Math.min(...ys),
          y1: Math.max(...ys) + 1,
          depth: Math.max(...piles.map((p) => p.length)),
          faces,
          fold: f,
        };
      view.flatFaces = [];
      piles.forEach((p, j) => {
        if (p.length) view.flatFaces.push({ points: wedges[j].points, top: p.at(-1), base: -p[0] });
      });
      view.stacks = piles.map((s) => s.slice());
      if (f && ["spread", "squash", "twist", "swivel"].includes(f.kind)) view.before = view.stacks;
      frames.push(view);
      if (f?.kind === "swivel") {
        const frame = orientations[f.basis];
        if (i || !Number.isInteger(f.basis) || !frame) throw Error("Unknown swivel.");
        const e = frame.local(f.line, f.line)[1];
        const spec = { d: f.d, e, mode: f.under ? 0 : 3 };
        if (
          !Number.isInteger(f.d) ||
          e < 1 ||
          e > 4 ||
          f.d < 1 ||
          f.d > 4 ||
          !same(f, {
            ...frame.move({ axis: "y", line: e, side: "min", under: f.under }),
            kind: "swivel",
            d: f.d,
            basis: f.basis,
          })
        )
          throw Error("Invalid swivel crease.");
        view.pocket = { frame, spec };
        piles = twistBase(spec, frame, faces);
      } else if (f?.kind === "twist") {
        const frame = orientations[f.basis];
        if (
          i ||
          !Number.isInteger(f.basis) ||
          !frame ||
          !same(f, { axis: "x", line: 2, side: "min", under: false, kind: "twist", basis: f.basis })
        )
          throw Error("Unexpected twist pattern.");
        view.pocket = { frame, spec: twistSpec };
        piles = twistBase(twistSpec, frame, faces);
      } else if (f?.kind === "spread") {
        const step = pairedStep(piles, sequence, i, faces);
        piles = step.piles;
        view.pocket = step.pocket;
      } else if (f?.kind === "tuck" || f?.kind === "squash") {
        view.pocket = openingParams(sequence, i);
        piles = pocket(piles, sequence, i, faces);
      } else {
        let flap = null;
        if (f?.kind === "flap") {
          if (!Number.isInteger(f.anchor) || f.anchor < 1 || f.anchor > N)
            throw Error("Invalid flap anchor.");
          flap = flapOptions(piles, f, i < sequence.length - 1)[0];
          if (!flap) throw Error("No accessible connected flap at this crease.");
        }
        piles.forEach((stack, j) => {
          if (!stack.length) return;
          const { points, cx, cy } = wedges[j];
          const append = (ids, moving) =>
            faces.push({ points, moving, top: ids.at(-1), base: -ids[0], layers: ids.length });
          if (flap) {
            const group = flap.moving.get(j);
            append(group ? flap.piles[j] : stack, false);
            if (group) append(group, true);
          } else
            append(
              stack,
              f && axes[f.axis][0] * cx + axes[f.axis][1] * cy < 6 * f.line === (f.side === "min"),
            );
        });
        if (flap) piles = flap.piles;
        else if (f && !foldStacks(piles, f))
          throw Error("The crease must fold paper onto paper within the sheet.");
      }
      if (view.before) view.after = piles.map((s) => s.slice());
      if (new Set(piles.flat().map(Math.abs)).size !== N || piles.flat().length !== N)
        throw Error("Layer conservation failed.");
    }
    const last = frames.at(-1),
      actual = fromStacks(piles);
    if (
      last.x1 - last.x0 !== 4 ||
      last.y1 - last.y0 !== 4 ||
      !actual ||
      JSON.stringify(actual) !== JSON.stringify(grid)
    )
      throw Error("The design does not match the exposed faces of a complete square packet.");
    return { frames, colours: ink.slice() };
  }
  const templates = [];
  for (let d = 1; d <= 4; d++)
    for (let e = 0; e <= 4; e++)
      for (let k = 0; k <= d; k++) {
        if (!allowed(d, e, k)) continue;
        const p = base(d, e, k);
        templates.push({ d, e, k, left: e ? Math.max(0, d - e) : d, ...init(p) });
      }
  // Screen for simpler equivalents of the selected recipe. Remove the
  // pocket action, or replace it with a plain over/under along the same
  // crease. Keep the same finishing creases and try either exposed flap.
  function simplified(d, e, k, tail, flap, target) {
    function works(p, extra) {
      for (const f of extra) if (!foldStacks(p, f)) return false;
      for (const f of tail) if (!foldStacks(p, f)) return false;
      const matches = (g) => g && g.flat().join() === target.flat().join();
      if (matches(fromStacks(p))) return true;
      return (
        flap &&
        flapOptions(p, { axis: flap.axis, line: flap.line, side: flap.side }).some((r) => matches(r.grid))
      );
    }
    if (k && works(base(d, e, 0), [])) return true;
    if (e && works(base(d, 0, k), [])) return true;
    for (const under of [false, true]) {
      if (e && works(base(d, 0, k), [{ axis: "y", line: e, side: "min", under }])) return true;
      if (k && works(base(d, e, 0), [{ axis: "diagDown", line: d - 9 + k, side: "min", under }]))
        return true;
    }
    return false;
  }
  function generateLayers(seed, level, library, random) {
    const expert = level === "expert",
      gentle = level === "gentle";
    const pick = (list) => list[Math.floor(random() * list.length)];
    const mode = gentle ? "flap" : expert ? "all" : pick(["squash", "tuck", "pocket"]);
    const choices = templates.filter(({ e, k }) =>
      mode === "flap" ? !k && !e : mode === "squash" ? e && !k : mode === "tuck" ? k && !e : k && e,
    );
    const frame = pick(orientations);
    for (let attempt = 1; attempt <= 40000; attempt++) {
      const initial = pick(choices),
        { d, e, k } = initial;
      const r = sample(random, 1 + Math.floor(random() * (gentle ? 2 : 3)), initial);
      if (!r) continue;
      const p = base(d, e, k);
      if (!r.sequence.every((f) => foldStacks(p, f))) continue;
      const list = mode === "pocket" ? [{ grid: r.grid, piles: p }] : candidates(p);
      if (!list.length) continue;
      const offset = Math.floor(random() * list.length);
      for (let j = 0; j < list.length; j++) {
        const { grid, piles, f } = list[(j + offset) % list.length];
        const [cuts, links, islands] = metrics(grid);
        if (
          cuts < (expert ? 10 : gentle ? 2 : 6) ||
          cuts > 26 ||
          links < 27 ||
          links > 49 ||
          islands > 6 ||
          solidBlock(grid)
        )
          continue;
        if (f && grid.flat().filter((t, i) => t !== r.grid[(i / 9) | 0][i % 9]).length < (expert ? 5 : 2))
          continue;
        if (!distinct(grid, library)) continue;
        const proof = wholeTest(grid, 1500);
        if (proof.status !== "blocked" || simplified(d, e, k, r.sequence, f, grid)) continue;
        // Expert must already resist full creases without its finishing flap.
        const beforeFlap = expert ? wholeTest(r.grid, 1500) : null;
        if (expert && beforeFlap.status !== "blocked") continue;
        const sequence = [...opening(d, e, k, frame), ...r.sequence.map(frame.move)];
        if (f) sequence.push(frame.move(f));
        const result = fromStacks(
          frame.index.reduce((out, idx, i) => {
            out[idx] = piles[i].map(frame.signed);
            return out;
          }, []),
        );
        const { frames } = replay(sequence, result);
        return {
          grid: result,
          certificate: {
            version: 11,
            generator: "Layered paper folding",
            simulationType: "triangle",
            seed,
            level,
            attempt,
            exactFoldValidated: true,
            model:
              "Top left origin. Grid creases use x, y, x − y or x + y. The folded strip sets the pocket hinge. A flap anchor identifies a connected source wedge, counted clockwise from north within each cell in row order.",
            sequence,
            techniques: sequence.filter((f) => f.kind).map((f) => f.kind),
            diagonalFolds: sequence.filter((f) => f.axis.startsWith("diag")).length,
            checks: {
              wholeFolds: proof,
              ...(beforeFlap ? { beforeFlap } : {}),
              halfOrSplitCells: cuts,
              adjacentPairs: links,
              isolatedCells: islands,
              peakLayers: Math.max(...frames.map((f) => f.depth)),
              topBlackArea: 16,
              bottomWhiteArea: 16,
            },
          },
        };
      }
    }
    return null;
  }
  // Full stacks move together. Retain blank wedges for tracking the shape
  // and thickness of a corner. Ignore layer order and visibility to enlarge
  // the set of solutions. Positions are 6 times the sheet coordinates.
  function cornerTest(grid, budget = 500, mono = true) {
    const pts = [];
    for (const t of wedges) {
      const token = grid[t.y][t.x];
      const hit = token.endsWith("NW")
        ? [0, 3]
        : token.endsWith("NE")
          ? [0, 1]
          : token.endsWith("SW")
            ? [2, 3]
            : [1, 2];
      const ink =
        token.length === 1
          ? token
          : hit.includes(t.e)
            ? token[0].toUpperCase()
            : token.startsWith("wb")
              ? "X"
              : ".";
      pts.push([t.cx, t.cy, ink === "X" ? 1 : ink === "W" ? 2 : 0, 1]);
    }
    const seen = new Set(),
      index = new Int32Array(65536);
    let branches = 0;
    function visit(points, depth) {
      if (depth > 110 || seen.size >= budget) return "unknown";
      const lo = [1e6, 1e6, 1e6, 1e6],
        hi = lo.map(() => -1e6);
      for (const [x, y] of points) {
        lo[0] = Math.min(lo[0], x);
        hi[0] = Math.max(hi[0], x);
        lo[1] = Math.min(lo[1], y);
        hi[1] = Math.max(hi[1], y);
        lo[2] = Math.min(lo[2], x - y);
        hi[2] = Math.max(hi[2], x - y);
        lo[3] = Math.min(lo[3], x + y);
        hi[3] = Math.max(hi[3], x + y);
      }
      if (points.length < 64) return "blocked";
      if (hi[0] - lo[0] === 22 && hi[1] - lo[1] === 22) return "possible";
      const dx = 6 * Math.floor(lo[0] / 6),
        dy = 6 * Math.floor(lo[1] / 6);
      const key = points.map(([x, y, c, n]) => (((x - dx) * 128 + y - dy) * 8 + c) * 2 + (n > 1));
      key.sort((a, b) => a - b);
      const id = key.join(",");
      if (seen.has(id)) return "blocked";
      seen.add(id);
      for (let a = 0; a < 4; a++) {
        nextLine: for (let l = 6 * Math.ceil(lo[a] / 6); l < hi[a]; l += 6) {
          const min = 2 * l <= hi[a] + lo[a];
          const out = [],
            stamp = ++branches * 512;
          let left = 0,
            right = 0;
          for (const pt of points) {
            let [x, y, c, n] = pt;
            const d = (a === 0 ? x : a === 1 ? y : a === 2 ? x - y : x + y) - l;
            if (a >= 2) {
              if (d < 0) left = mono && n > 1 ? -1000 : left + 1;
              else right = mono && n > 1 ? -1000 : right + 1;
              if (left < 0 && right < 0) continue nextLine;
            }
            if (d < 0 === min) {
              if (a === 0) x -= 2 * d;
              if (a === 1) y -= 2 * d;
              if (a === 2) {
                x -= d;
                y += d;
              }
              if (a === 3) {
                x -= d;
                y -= d;
              }
              if (c && c !== 5) c = c > 2 ? c - 2 : c + 2;
            }
            const pos = (x - dx + 80) * 256 + y - dy + 80,
              other = index[pos] - stamp;
            if (other >= 0) {
              const old = out[other];
              if (c && old[2] && old[2] + c !== 5) continue nextLine;
              old[2] += c;
              old[3] = 2;
            } else {
              index[pos] = stamp + out.length;
              out.push([x, y, c, n]);
            }
          }
          if (a >= 2) {
            const u = Math.ceil((l - lo[a]) / 6),
              v = Math.ceil((hi[a] - l) / 6);
            if (left !== 2 * u * u && right !== 2 * v * v) continue;
          }
          const result = visit(out, depth + 1);
          if (result !== "blocked") return result;
        }
      }
      return "blocked";
    }
    const status = visit(pts, 0);
    return { status, states: seen.size, branches };
  }

  // Two folded edges share a single cross crease. The front panel is
  // one rigid piece, so both pockets must spread through the same angle.
  function plan(d, r, e, k, frame) {
    const sequence = opening(d, 0, k, frame);
    sequence.push(frame.move({ axis: "x", line: 9 - r, side: "max", under: true }));
    sequence.push({
      ...frame.move({ kind: "squash", axis: "y", line: e, side: "min", under: true }),
      kind: "spread",
    });
    return sequence;
  }
  function pairedBase(d, r, e, k) {
    const left = base(d, e, k),
      right = base(r, e, 0);
    const p = Array.from(flat, () => []);
    const mirror = orientations[1];
    for (let i = 0; i < N; i++) {
      for (const id of left[i]) {
        if (wedges[Math.abs(id) - 1].cx > 54 - 6 * r) continue;
        p[i].push(id);
      }
    }
    for (let i = 0; i < N; i++) {
      const strip = right[i].filter((id) => wedges[Math.abs(id) - 1].cx < 6 * r).map(mirror.signed);
      if (!strip.length) continue;
      const slot = p[mirror.index[i]];
      slot.splice(slot[0] < 0 ? 1 : 0, 0, ...strip);
    }
    return p;
  }
  const pairedTemplates = [];
  for (let d = 1; d <= 3; d++)
    for (let r = 1; r <= 4 - d; r++)
      for (let e = 1; e <= 4; e++)
        for (let k = 0; k <= d; k++) {
          if (Math.max(2 * e, e + d, e + r) + k > 9 || k === 1) continue;
          const p = pairedBase(d, r, e, k);
          pairedTemplates.push({
            d,
            r,
            e,
            k,
            left: Math.max(0, d - e),
            right: 9 - Math.max(0, r - e),
            ...init(p),
          });
        }
  function pairedStep(piles, seq, i, faces) {
    const f = seq[i],
      frame = orientations[f.basis];
    if (!frame || !Number.isInteger(f.basis)) throw Error("Unknown reference edge.");
    const spec = pairedTemplates.find((o) => {
      const path = plan(o.d, o.r, o.e, o.k, frame);
      return i < path.length && path.slice(0, i + 1).every((m, n) => same(m, seq[n]));
    });
    if (!spec) throw Error("The paired pockets need two matching edges and clear space.");
    const { d, r, e, k } = spec;
    const next = Array.from(flat, () => []);
    for (let idx = 0; idx < N; idx++) {
      const { cx: x, cy: y } = wedges[idx];
      const stack = piles[frame.index[idx]];
      for (let j = 0; j < stack.length; j++) {
        const id = stack[j];
        let a = x,
          b = y,
          part = "body",
          rank = 0,
          flip = false;
        {
          const Y = y - 6 * e;
          const right = x > (9 - 2 * r) * 6;
          const X = right ? (9 - r) * 6 - x : x - d * 6;
          if (Y >= 6 * Math.max(d, r)) rank = (stack.length - 1 - j) / 8;
          else if (id > 0) {
            if (Y < 0) {
              b -= 2 * Y;
              flip = true;
              part = "turn";
              rank = 3;
            }
          } else if (Y >= X) rank = 1;
          else if (Y <= -X) {
            a += 2 * X * (right ? 1 : -1);
            b -= 2 * Y;
            part = right ? "rightWing" : "wing";
            rank = 3;
          } else {
            a += (Y - X) * (right ? -1 : 1);
            b += X - Y;
            part = right ? "rightRoof" : "roof";
            rank = 2;
            flip = true;
          }
        }
        const dest = byCenter.get(a * 1000 + b);
        if (dest === undefined) throw Error("Pocket leaves sheet.");
        next[frame.index[dest]].push({ id: flip ? -id : id, rank });
        faces.push({ points: wedges[frame.index[idx]].points, top: id, base: -id, part, order: rank });
      }
    }
    return {
      piles: next.map((s) => s.sort((a, b) => b.rank - a.rank).map((o) => o.id)),
      pocket: { d, e, k, r, frame },
    };
  }
  function certified(seed, level, sequence, grid, checks, techniques, attempt, estimated) {
    const { frames } = replay(sequence, grid);
    const [cuts, links, islands] = metrics(grid);
    return {
      grid,
      certificate: {
        version: 12,
        level,
        seed,
        generator: "Layered paper folding",
        simulationType: "triangle",
        attempt,
        sequence,
        techniques,
        exactFoldValidated: true,
        verifiedLevel: !estimated,
        diagonalFolds: sequence.filter((f) => f.axis.startsWith("diag")).length,
        model:
          "Thin paper on integer grid creases. Under places a fold beneath the stationary paper. A positive flap anchor selects a connected component of the original sheet.",
        checks: {
          ...checks,
          halfOrSplitCells: cuts,
          adjacentPairs: links,
          isolatedCells: islands,
          peakLayers: Math.max(...frames.map((v) => v.depth)),
          topBlackArea: 16,
          bottomWhiteArea: 16,
        },
      },
    };
  }
  function makePaired(seed, level, library, random) {
    const extreme = level === "extreme",
      choices = pairedTemplates.filter((o) => o.top && !!o.k === extreme);
    const pick = (arr) => arr[Math.floor(arr.length * random())];
    const frame = pick(orientations);
    for (let attempt = 1; attempt <= 30000; attempt++) {
      const t = pick(choices),
        { d, r, e, k } = t;
      const a = sample(random, Math.floor(random() * 3), t);
      if (!a) continue;
      const p = pairedBase(d, r, e, k);
      if (!a.sequence.every((f) => foldStacks(p, f))) continue;
      const list = candidates(p);
      if (!extreme || random() < 0.5) list.push({ grid: a.grid, piles: p });
      for (const { grid, f, piles } of list) {
        if (!distinct(grid, library) || solidBlock(grid) || metrics(grid)[0] < 8) continue;
        const wholeFolds = wholeTest(grid, 1100);
        if (wholeFolds.status !== "blocked") continue;
        const sequence = [...plan(d, r, e, k, frame), ...a.sequence.map(frame.move)];
        if (f) sequence.push(frame.move(f));
        const result = fromStacks(
          frame.index.reduce((out, idx, i) => {
            out[idx] = piles[i].map(frame.signed);
            return out;
          }, []),
        );
        const techniques = sequence.filter((f) => f.kind).map((f) => f.kind);
        const checks = { wholeFolds, necessity: "Unproven for selective alternatives" };
        return certified(seed, level, sequence, result, checks, techniques, attempt, true);
      }
    }
    return null;
  }
  function grade(seed, level, library, random) {
    if (level === "master" || level === "extreme") return makePaired(seed, level, library, random);
    if (level === "expert" || level === "advanced") {
      const result = generateLayers(seed, level === "advanced" ? "gentle" : "expert", library, random);
      if (!result) return null;
      const { grid, certificate: c } = result;
      return certified(
        seed,
        level,
        c.sequence,
        grid,
        {
          ...c.checks,
          necessity:
            level === "advanced"
              ? "At least one layer-selective move is needed."
              : "Unproven for selective alternatives.",
        },
        c.techniques,
        c.attempt,
        level === "expert",
      );
    }
    const beginner = level === "beginner";
    if (!beginner && level !== "intermediate") throw Error("Unknown level.");
    const corners = beginner && random() < 0.58;
    for (let attempt = 1; attempt < 50000; attempt++) {
      const r = sample(random, beginner ? +corners : 2 + Math.floor(random() * 3));
      if (!r || solidBlock(r.grid) || !distinct(r.grid, library)) continue;
      const { sequence, grid } = r;
      if (!sequence.some((f) => !f.under)) continue;
      if (!beginner && !["diagUp", "diagDown"].every((a) => sequence.some((f) => f.axis === a))) continue;
      const proof = beginner ? null : cornerTest(grid, 140);
      if (!beginner && proof.status !== "blocked") continue;
      return certified(
        seed,
        level,
        sequence,
        grid,
        beginner
          ? { necessity: "Entry level" }
          : {
              simpleCorners: proof,
              necessity: "Straight folds and single-ply triangular corners are insufficient.",
            },
        beginner ? (corners ? ["corner"] : []) : ["stacked diagonal"],
        attempt,
        false,
      );
    }
    return null;
  }
  function starter(type, random) {
    const p = Array.from(flat, (id) => [id]);
    let left = 0,
      right = 9,
      e = 0;
    const seq = [];
    function add(axis, line, side, under) {
      const f = { axis, line, side, under };
      if (axis === "x") {
        if (side === "min") left = line;
        else right = line;
      }
      if (axis === "y") e = line;
      if (!foldStacks(p, f)) throw Error("No contact");
      seq.push(f);
    }
    const edge = (l, c) => add("x", l, "min", c);
    const flip = random() < 0.5;
    const width = random() < 0.5 ? 1 : 2;
    switch (type) {
      case "pleat":
        edge(width, flip);
        edge(width * 2, !flip);
        break;
      case "offset":
        edge(width, flip);
        edge(width + 1 + width, !flip);
        break;
      case "accordion":
        edge(1, flip);
        edge(2, !flip);
        edge(3, flip);
        break;
      case "gate":
        edge(1, !flip);
        edge(3, flip);
        add("x", 7, "max", flip);
        break;
      case "blintz":
        edge(1, random() < 0.5);
        add("y", 1, "min", random() < 0.5);
        add("diagUp", 6, "min", flip);
        add("diagDown", 4, "max", flip);
        add("diagUp", 14, "max", flip);
        add("diagDown", -4, "min", flip);
        break;
      default:
        edge(1 + Math.floor(random() * 4), true);
    }
    return { left, right, e, seq, ...init(p) };
  }
  // Rigid square twist. At each corner the two free crease rays stay
  // perpendicular. The half-angle multipliers alternate around the loop.
  function twistPoint(spec, x, y, t) {
    if (spec.mode !== undefined) return swivelPoint(spec, x, y, t);
    const { l, r, b, t: top } = spec;
    const theta = Math.PI * t,
      phi = 2 * Math.atan((Math.SQRT2 - 1) * Math.tan(theta / 2));
    const angles = [theta, phi, -theta, -phi];
    const corners = [
      [r, top],
      [r, b],
      [l, b],
      [l, top],
    ];
    const rot = (x, y, i) =>
      [
        [x, y],
        [-y, x],
        [-x, -y],
        [y, -x],
      ][i % 4];
    for (let i = 0; i < 4; i++) {
      const [u, v] = corners[i],
        [X, Y] = rot(x - u, y - v, 4 - i);
      const A = angles[i],
        B = angles[(i + 1) % 4];
      const world = (x, y, z, part, flip) => {
        const [a, b] = rot(x, y, i);
        return [u + a, v + b, z, part + i, flip];
      };
      if (Y <= 0 && X <= Y && X >= Y - (r - l))
        return world(X, Y * Math.cos(A), -Y * Math.sin(A), "band", true);
      if (Y <= -Math.abs(X)) {
        const L = (-X - Y) / 2,
          R = (X - Y) / 2;
        return world(
          -L + R * Math.cos(B),
          -L * Math.cos(A) - R,
          L * Math.sin(A) + R * Math.sin(B),
          "fan",
          false,
        );
      }
    }
    return [x, y, 0, "middle", false];
  }
  function twistBase(spec, frame, faces) {
    const p = Array.from(flat, () => []);

    for (let i = 0; i < N; i++) {
      const { cx, cy } = wedges[i];
      const [X, Y, , part, flip] = twistPoint(spec, cx / 6, cy / 6, 1);
      // The angular velocity at flat closure gives the stacking order.
      const z = twistPoint(spec, cx / 6, cy / 6, 0.9999)[2];
      const rank = -z / Math.sin(0.9999 * Math.PI);
      const idx = frame.index[i];
      const j = byCenter.get(1000 * Math.round(X * 6) + Math.round(Y * 6));
      if (j === undefined) return null;
      const dest = frame.index[j];
      if (faces)
        faces.push({ points: wedges[idx].points, top: idx + 1, base: -idx - 1, order: rank, part });
      p[dest].push({ id: (flip ? -1 : 1) * (idx + 1), rank });
    }
    return p.map((s) => s.sort((a, b) => b.rank - a.rank).map((o) => o.id));
  }

  function hashSeed(text) {
    let h1 = 1779033703;
    let h2 = 3144134277;
    let h3 = 1013904242;
    let h4 = 2773480762;
    for (let i = 0; i < text.length; i += 1) {
      const k = text.charCodeAt(i);
      h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
      h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
      h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
      h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
    }
    return [h1 >>> 0, h2 >>> 0, h3 >>> 0, h4 >>> 0];
  }

  function rngFromSeed(seedText) {
    let [a, b, c, d] = hashSeed(seedText);
    return function random() {
      a >>>= 0;
      b >>>= 0;
      c >>>= 0;
      d >>>= 0;
      const t = (a + b) | 0;
      a = b ^ (b >>> 9);
      b = (c + (c << 3)) | 0;
      c = (c << 21) | (c >>> 11);
      d = (d + 1) | 0;
      const result = (t + d) | 0;
      c = (c + result) | 0;
      return (result >>> 0) / 4294967296;
    };
  }

  function training(seed, level, library, random, focus) {
    if (focus === "swivel") return swivelDraw(seed, level, library, random);
    if (focus === "twist") return twistDraw(seed, level, library, random);
    if (focus === "single" || focus === "crease") return freeCorner(seed, level, library, random, focus);
    if (level === "advanced") {
      for (let i = 0; i < 160; i++) {
        const result = grade(seed, level, library, random);
        if (!result) continue;
        const { certificate: c, grid } = result;
        const flap = c.sequence.at(-1);
        const faces = replay(c.sequence, grid)
          .frames.at(-2)
          .faces.filter((s) => s.moving);
        const height = Math.max(...faces.map((s) => s.layers));
        if ((focus === "packet" && height < 2) || (focus === "diagonal" && !flap.axis.startsWith("diag")))
          continue;
        c.focus = focus;
        c.verifiedLevel = false;
        c.checks.necessity = "Layer selection is required. The specific technique may have alternatives.";
        return result;
      }
      return null;
    }
    if (level === "intermediate") {
      const frame = orientations[Math.floor(random() * 8)];
      for (let attempt = 1; attempt <= 30000; attempt++) {
        const start = starter(focus, random);
        const r = sample(random, focus === "blintz" ? 0 : 1 + Math.floor(random() * 2), start);
        if (!r || solidBlock(r.grid) || !distinct(r.grid, library)) continue;
        const sequence = [...start.seq, ...r.sequence].map(frame.move);
        const p = Array.from(flat, (x) => [x]);
        if (!sequence.every((f) => foldStacks(p, f))) continue;
        const grid = fromStacks(p);
        if (!grid) continue;
        const check = cornerTest(grid, 140);
        const result = certified(
          seed,
          level,
          sequence,
          grid,
          { simpleCorners: check, necessity: "The named combination can be played as individual folds." },
          [focus],
          attempt,
          true,
        );
        result.certificate.focus = focus;
        result.certificate.preparation = start.seq.length;
        return result;
      }
      return null;
    }
    return grade(seed, level, library, random);
  }
  function draw(seed, level, library, version, focus = "auto") {
    const result = drawCandidate(seed, level, library, version, focus);
    if (!result || version !== 12) return result;
    const c = result.certificate;
    if (["expert", "master", "extreme"].includes(level)) {
      const q = checkpoint(replay(c.sequence, result.grid));
      if (!q || q.level !== level || c.checks.wholeFolds?.status !== "blocked") return null;
      c.checkpoint = q;
      c.verifiedLevel = true;
      c.checks.necessity =
        "Only for the marked checkpoint. All linked junctions must change in one transition between flat states." +
        (q.tuck ? " The setup also requires both tips inside the original skins." : "");
    } else if (level === "advanced") c.verifiedLevel = c.checks.wholeFolds?.status === "blocked";
    else if (level === "intermediate") c.verifiedLevel = c.checks.simpleCorners?.status === "blocked";
    return result;
  }
  function drawCandidate(seed, level, library, version, focus) {
    const random = rngFromSeed("paper:" + level + ":" + seed);
    if (version === 10) return generate(seed, level, library, random);
    if (version === 11) return generateLayers(seed, level, library, random);
    if (focus !== "auto") return training(seed, level, library, random, focus);
    return grade(seed, level, library, random);
  }
  function freeCorner(seed, level, library, random, focus) {
    const frame = orientations[Math.floor(random() * 8)];
    const starts = [];
    for (let d = 1; d <= 4; d++)
      for (let k = 1; k <= d; k++) {
        const fold = {
          kind: "flap",
          under: true,
          axis: "diagDown",
          line: 2 * d - k,
          side: "max",
          anchor: 1,
        };
        const choice = flapOptions(base(d, 0, 0), fold, true)[0];
        if (choice) starts.push({ left: d, e: 0, fold, choice, ...init(choice.piles) });
      }
    for (let attempt = 1; attempt <= 30000; attempt++) {
      const t = starts[Math.floor(random() * starts.length)];
      const a = sample(random, Math.floor(random() * 3), t);
      if (!a || !distinct(a.grid, library) || solidBlock(a.grid)) continue;
      const packet = t.choice.piles.map((stack) => stack.slice());
      if (!a.sequence.every((f) => foldStacks(packet, f))) continue;
      const final = candidates(packet).find(
        (o) =>
          distinct(o.grid, library) && !solidBlock(o.grid) && wholeTest(o.grid, 900).status === "blocked",
      );
      if (!final) continue;
      const p = final.piles;
      const wholeFolds = wholeTest(final.grid, 900);
      const grid = fromStacks(
        frame.index.reduce((out, j, i) => {
          out[j] = p[i].map(frame.signed);
          return out;
        }, []),
      );
      const sequence = [
        ...opening(t.left, 0, 0, frame),
        frame.move(t.fold),
        ...a.sequence.map(frame.move),
        frame.move(final.f),
      ];
      const result = certified(
        seed,
        level,
        sequence,
        grid,
        { wholeFolds, necessity: "Layer selection is required. Other selective solutions may exist." },
        ["flap", "flap"],
        attempt,
        true,
      );
      result.certificate.focus = focus;
      return result;
    }
    return null;
  }

  const twistSpec = { l: 2, t: 1, r: 8, b: 7 };
  function twistDraw(seed, level, library, random) {
    const code = Math.floor(random() * 8),
      frame = orientations[code];
    const p = twistBase(twistSpec, orientations[0]);
    const diagonal = { axis: "diagUp", line: 13, side: "max", under: false };
    foldStacks(p, diagonal);
    const state = { left: 1, e: 0, ...init(p) };
    for (let attempt = 1; attempt <= 110000; attempt++) {
      const r = sample(random, Math.floor(random() * 2), state);
      if (!r) continue;
      const packet = p.map((s) => s.slice());
      if (!r.sequence.every((f) => foldStacks(packet, f))) continue;
      const options = candidates(packet);
      options.push({ piles: packet, grid: r.grid });
      for (const { piles, grid, f } of options) {
        if (!distinct(grid, library) || solidBlock(grid)) continue;
        const wholeFolds = wholeTest(grid, 1400);
        if (wholeFolds.status !== "blocked") continue;
        const sequence = [
          { axis: "x", line: 2, side: "min", under: false, kind: "twist", basis: code },
          frame.move(diagonal),
          ...r.sequence.map(frame.move),
        ];
        if (f) sequence.push(frame.move(f));
        const out = fromStacks(
          frame.index.reduce((a, j, i) => {
            a[j] = piles[i].map(frame.signed);
            return a;
          }, []),
        );
        const result = certified(
          seed,
          level,
          sequence,
          out,
          { wholeFolds, necessity: "Other selective solutions may exist." },
          sequence.filter((f) => f.kind).map((f) => f.kind),
          attempt,
          true,
        );
        result.certificate.focus = "twist";
        return result;
      }
    }
    return null;
  }

  function swivelPoint(spec, x, y, t) {
    const { d, e, mode } = spec;
    const r = 9 - d,
      X = x - r,
      Y = y - e;
    const theta = Math.PI * t * (mode & 1 ? 1 : -1);
    const phi = 2 * Math.atan((mode & 2 ? -1 - Math.SQRT2 : Math.SQRT2 - 1) * Math.tan(theta / 2));
    if (X <= 0 && Y >= 0) return [x, y, 0, "body", false];
    if (Y < 0 && X <= Y) return [x, e + Y * Math.cos(theta), -Y * Math.sin(theta), "lead", true];
    if (Y >= -X) return [r + X * Math.cos(phi), y, X * Math.sin(phi), "follow", true];
    const a = (-X - Y) / 2,
      b = (X - Y) / 2;
    return [
      r - a + b * Math.cos(phi),
      e - a * Math.cos(theta) - b,
      a * Math.sin(theta) + b * Math.sin(phi),
      "fan",
      false,
    ];
  }
  function swivelDraw(seed, level, library, random) {
    const code = Math.floor(random() * 8),
      frame = orientations[code];
    const choices = [];
    for (let d = 1; d <= 4; d++)
      for (let e = 1; e <= 4; e++)
        for (const mode of [0, 3]) {
          const spec = { d, e, mode },
            p = twistBase(spec, orientations[0]);
          choices.push({ spec, left: 0, right: 9 - d, e: Math.max(0, e - d), ...init(p) });
        }
    for (let attempt = 1; attempt <= 30000; attempt++) {
      const t = choices[Math.floor(random() * choices.length)];
      const a = sample(random, Math.floor(random() * 3), t);
      if (!a || !distinct(a.grid, library) || solidBlock(a.grid)) continue;
      const wholeFolds = wholeTest(a.grid, 1200);
      if (wholeFolds.status !== "blocked") continue;
      const { d, e, mode } = t.spec;
      const first = {
        ...frame.move({ axis: "y", line: e, side: "min", under: mode === 0 }),
        kind: "swivel",
        d,
        basis: code,
      };
      const sequence = [first, ...a.sequence.map(frame.move)];
      const p = twistBase(t.spec, frame);
      if (!sequence.slice(1).every((f) => foldStacks(p, f))) continue;
      const grid = fromStacks(p);
      const result = certified(
        seed,
        level,
        sequence,
        grid,
        { wholeFolds, necessity: "Other selective solutions may exist." },
        ["swivel"],
        attempt,
        true,
      );
      result.certificate.focus = "swivel";
      return result;
    }
    return null;
  }

  // Read the change of crease parity directly from signed material IDs.
  // In a flat placement, adjacent wedges occupy the same slot iff their
  // common edge is folded. Work in the prepared sheet's coordinate frame.
  function checkpoint(movie) {
    const step = movie.frames.findIndex((v) => v.before);
    if (step < 0) return null;
    const view = movie.frames[step],
      { before, after, pocket } = view;
    function locations(stacks) {
      const a = [];
      stacks.forEach((s, j) => s.forEach((id) => (a[Math.abs(id)] = j)));
      return a;
    }
    const old = locations(before),
      next = locations(after),
      edges = new Map(),
      lines = [],
      incident = new Map();
    for (const [i, w] of wedges.entries()) {
      w.points.forEach((a, n) => {
        const b = w.points[(n + 1) % 3],
          key = [a.join(), b.join()].sort().join(":");
        const u = edges.get(key),
          v = i + 1;
        if (!u) {
          edges.set(key, v);
          return;
        }
        const closed = next[u] === next[v];
        if ((old[u] === old[v]) === closed) return;
        const index = lines.length;
        lines.push({ a, b, u, v, closed });
        for (const [p, q] of [
          [a, b],
          [b, a],
        ]) {
          if (!incident.has(p.join())) incident.set(p.join(), []);
          incident.get(p.join()).push({ index, p, q });
        }
      });
    }
    // Reconstruct the actual setup at every marked endpoint. Only straight
    // strip folds and a possible inside reverse precede this transition.
    function placed(pt) {
      let [x, y] = pt;
      for (const { fold: f } of movie.frames.slice(0, step)) {
        const [a, b] = axes[f.axis],
          z = a * x + b * y - f.line;
        if (z < 0 === (f.side === "min")) {
          const k = (2 * z) / (a * a + b * b);
          x -= a * k;
          y -= b * k;
        }
      }
      return [x, y];
    }
    for (const { u, v } of lines)
      for (const n of [u, v]) {
        const { cx, cy } = wedges[n - 1],
          [x, y] = placed([cx / 6, cy / 6]);
        if (byCenter.get(Math.round(x * 6) * 1000 + Math.round(y * 6)) !== old[n]) return null;
      }
    // Around an interior point, a flat stop must compose to the identity.
    // Enumerate ALL subsets, including openings. Each change reflects the
    // next sector in a line of the PREPARED frame. Integer matrices suffice.
    const junctions = [];
    for (const group of incident.values()) {
      const [x, y] = group[0].p;
      if (!x || !y || x === 9 || y === 9) continue;
      group.sort((a, b) => Math.atan2(a.q[1] - y, a.q[0] - x) - Math.atan2(b.q[1] - y, b.q[0] - x));
      const [X, Y] = placed([x, y]);
      const matrices = group.map(({ q }) => {
        const [a, b] = placed(q),
          dx = a - X,
          dy = b - Y;
        if (dx && dy && Math.abs(dx) !== Math.abs(dy)) throw Error("Off-grid crease");
        return dx === 0 ? [-1, 0] : dy === 0 ? [1, 0] : [0, Math.sign(dx * dy)];
      });
      const full = (1 << group.length) - 1,
        valid = [];
      for (let mask = 0; mask <= full; mask++) {
        let a = 1,
          b = 0,
          c = 0,
          d = 1;
        matrices.forEach(([u, v], i) => {
          if (mask & (1 << i)) [a, b, c, d] = [a * u + b * v, a * v - b * u, c * u + d * v, c * v - d * u];
        });
        if (a === 1 && !b && !c && d === 1) valid.push(mask);
      }
      if (valid.length !== 2 || valid[0] !== 0 || valid[1] !== full || ![2, 4].includes(group.length))
        return null;
      if (group.length === 4) junctions.push([x, y]);
    }
    // A single marked pair must overlap at the checkpoint. Propagate
    // independently of macro names or the length of a proposed solution.
    const start = lines.findIndex(({ closed, u, v }) => {
      const ids = after[next[u]].map(Math.abs);
      return closed && Math.abs(ids.indexOf(u) - ids.indexOf(v)) === 1;
    });
    if (start < 0) return null;
    const required = new Set([start]);
    for (const i of required)
      for (const p of [lines[i].a, lines[i].b])
        if (p.every((v) => v > 0 && v < 9)) for (const e of incident.get(p.join())) required.add(e.index);
    if (required.size !== lines.length) return null;
    const { u, v } = lines[start],
      stack = after[next[u]],
      upper = stack.findLast((id) => [u, v].includes(Math.abs(id)));
    // An inside turn has to put BOTH plies between the same stationary
    // skins. Check the entire reflected triangle, including signs and
    // layer order, independently of the operator used to get there.
    let tuck = null;
    const ti = movie.frames.findIndex((v) => v.fold?.kind === "tuck");
    if (ti >= 0) {
      if (ti !== 1 || ti >= step) return null;
      const v = movie.frames[ti],
        { d, k, frame } = v.pocket;
      const src = v.stacks,
        dst = movie.frames[ti + 1].stacks;
      let count = 0;
      for (const [i, { cx, cy }] of wedges.entries()) {
        if (cx <= 6 * d || cy - cx <= 6 * (9 - k - d)) continue;
        const j = byCenter.get((cy + 6 * (d - 9 + k)) * 1000 + cx - 6 * (d - 9 + k));
        const a = src[frame.index[i]],
          b = src[frame.index[j]],
          c = dst[frame.index[j]];
        if (
          a.length !== 2 ||
          b.length !== 2 ||
          dst[frame.index[i]].length ||
          c.length !== 4 ||
          c[0] !== b[0] ||
          c[1] !== -a[0] ||
          c[2] !== -a[1] ||
          c[3] !== b[1]
        )
          return null;
        count++;
      }
      if (count !== 2 * k * k) return null;
      const pivot = frame.world(d, 9 - k);
      if (!junctions.some(([x, y]) => frame.local(x, y)[0] === d)) return null;
      tuck = { pivot, ends: [frame.world(d - k, 9), frame.world(d + k, 9)], count };
    }
    const level =
      tuck && junctions.length === 2
        ? "extreme"
        : { 1: "expert", 2: "master", 4: "extreme" }[junctions.length];
    if (!level) return null;
    return {
      level,
      tuck,
      step,
      lines,
      junctions,
      upper: Math.abs(upper),
      lower: Math.abs(upper) === u ? v : u,
      name:
        tuck && junctions.length === 2
          ? "Inside reverse + spread"
          : junctions.length === 4
            ? "Square twist"
            : junctions.length === 2
              ? "Spread squash"
              : step
                ? "Pocket squash"
                : "Swivel fold",
      setup: movie.frames.slice(0, step).map((v) => v.fold),
      mandatorySegments: required.size,
      rule: "Between setup and the marked overlap only the blue segments can hinge. All other joints are locked. Each interior vertex admits only unchanged or fully changed parity at a flat stop.",
    };
  }
  // Look for alternate finishes. Search here is for positive witnesses only.
  // Every offered sequence passes the full replay including the marked setup.
  function solutions(proof, grid) {
    const original = proof.sequence,
      opts = [],
      seen = new Set();
    if (proof.version < 12) return [{ label: "Saved solution", proof }];
    const cut = proof.checkpoint ? proof.checkpoint.step + 1 : 0;
    const key = JSON.stringify(grid);
    function add(seq, label, first = false) {
      if (seen.has(label) || !seq.length || opts.length >= 6) return;
      try {
        const movie = replay(seq, grid);
        if (proof.checkpoint && JSON.stringify(checkpoint(movie)) !== JSON.stringify(proof.checkpoint))
          return;
        const c = {
          ...proof,
          sequence: seq,
          solution: label,
          checks: { ...proof.checks, peakLayers: Math.max(...movie.frames.map((s) => s.depth)) },
        };
        if (!first) {
          delete c.focus;
          delete c.preparation;
          c.diagonalFolds = seq.filter((f) => f.axis.startsWith("diag")).length;
          c.techniques = seq.map(
            (f) => f.kind || (f.axis.startsWith("diag") ? "diagonal" : f.under ? "underfold" : "overfold"),
          );
        }
        if (!first && opts.some((o) => JSON.stringify(o.proof.sequence) === JSON.stringify(seq))) return;
        opts.push({ label, proof: c });
        seen.add(label);
      } catch (error) {
        if (first) throw error;
      }
    }
    const title =
      proof.checkpoint?.name ||
      {
        pleat: "Z-fold",
        offset: "Offset pleat",
        accordion: "Accordion",
        gate: "Gate fold",
        blintz: "Blintz fold",
        crease: "Pre-crease and refold",
      }[proof.focus] ||
      (original.some((f) => f.kind === "flap")
        ? "Free flap"
        : original[0].axis.startsWith("diag")
          ? "Corner first"
          : original[0].under
            ? "Underfold first"
            : "Overfold first");
    add(original, title, true);
    // A connected loose corner can be set, opened and refolded or turned directly.
    if (original[1]?.kind === "flap") {
      const direct = proof.focus === "crease",
        label = direct ? "Direct flap" : "Pre-crease and refold";
      opts.push({ label, proof: { ...proof, focus: direct ? "single" : "crease", solution: label } });
      seen.add(label);
    }
    const base = replay(original, grid).frames;
    // Rebuild each suffix from real stacks. Try opposite senses, omission,
    // another accessible flap, and different fold orders on the same sheet.
    for (let i = cut; i < original.length && opts.length < 6; i++) {
      const f = original[i],
        before = base[i].stacks;
      if (!before) continue;
      function test(replacement, count, label) {
        if (seen.has(label)) return;
        const seq = [...original.slice(0, i), ...replacement, ...original.slice(i + count)];
        let p = before.map((s) => s.slice());
        for (const m of seq.slice(i)) {
          if (m.kind === "flap") {
            const option = flapOptions(p, m, true)[0];
            if (!option) return;
            p = option.piles;
          } else if (m.kind || !foldStacks(p, m)) return;
        }
        if (JSON.stringify(fromStacks(p)) === key) add(seq, label);
      }
      const suffix = " · fold " + (i + 1);
      test([], 1, "Shorter route · omit fold " + (i + 1));
      if (f.kind && f.kind !== "flap") continue;
      test([{ ...f, under: !f.under }], 1, (f.under ? "Overfold" : "Underfold") + suffix);
      const { axis, line, side } = f;
      if (f.kind === "flap")
        for (const under of [true, false]) test([{ axis, line, side, under }], 1, "Whole stack" + suffix);
      for (const o of flapOptions(before, { axis, line, side }, true)) {
        if (o.f.anchor === f.anchor && o.f.under === f.under) continue;
        test([o.f], 1, (o.f.under ? "Lower flap" : "Upper flap") + suffix);
      }
      if (!f.kind)
        for (let j = i + 1; j < original.length && !original[j].kind; j++) {
          const g = original[j],
            mid = original.slice(i, j);
          if (g.axis === axis && g.side === side) continue;
          const dir = g.axis.startsWith("diag") ? "Diagonal" : g.axis === "x" ? "Vertical" : "Horizontal";
          test([g, ...mid], j - i + 1, dir + (g.under ? " underfold" : " overfold") + suffix);
        }
    }
    return opts;
  }

  return {
    checkpoint,
    solutions,
    twistPoint,
    rngFromSeed,
    draw,
    grade,
    cornerTest,
    generate,
    generateLayers,
    replay,
    wholeTest,
    axes,
    metrics,
    distinct,
  };
})();
// Search off the UI thread, with an identical synchronous path for local
// browsers which do not allow workers.
if (typeof WorkerGlobalScope !== "undefined" && self instanceof WorkerGlobalScope) {
  self.onmessage = ({ data }) => {
    try {
      self.postMessage({ result: TriangleSolver.draw(...data) });
    } catch (e) {
      self.postMessage({ error: e.message });
    }
  };
}
