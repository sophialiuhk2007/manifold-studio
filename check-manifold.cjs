// Run with node check-manifold.cjs at the project root. No browser needed.
const fs = require("node:fs"),
  assert = require("node:assert/strict");
const read = (name) => fs.readFileSync(__dirname + "/" + name, "utf8");
const solver = Function(read("triangleSolver.js") + ";return TriangleSolver")();
const sheet = Function(read("board.js") + ";return Sheet")();
const code = read("generator.js");

const { variants, keyFor } = Function(
  'const size=9,corners=["NW","NE","SE","SW"];' +
    code.slice(code.indexOf("  const corpusTransforms"), code.indexOf("  async function loadCorpus")) +
    code.slice(code.indexOf("  const variants ="), code.indexOf("  const recentKey")) +
    "return {variants,keyFor}",
)();
const { designs, solutions } = JSON.parse(read("data/library.json"));
const variantsInLibrary = [];
assert.deepEqual(
  Object.keys(designs),
  Array.from({ length: 100 }, (_, i) => String(i + 1)),
);
assert.deepEqual(Object.keys(solutions), Object.keys(designs));
for (const [slot, notation] of Object.entries(designs)) {
  const g = notation.split("\n").map((r) => r.trim().split(/\s+/));
  const { seed, level, version } = solutions[slot];
  const { grid, certificate: c } = solver.draw(seed, level, [], version, seed.split("-")[2]);
  assert.equal(c.verifiedLevel, !["expert", "master", "extreme"].includes(c.level));
  assert.deepEqual(grid, g, seed);
  assert.deepEqual(sheet.areaCounts(grid), { black: 16, white: 16 });
  assert(solver.distinct(g, variantsInLibrary));
  solver.replay(c.sequence, grid);
  variantsInLibrary.push(...variants(g));
}
console.log("All 100 library seeds reproduce distinct, solvable designs");
// Independently track the actual ink through the animated hinges.
const movie = read("foldMovie.js");
const poseFor = Function(
  "TriangleSolver",
  movie.slice(movie.indexOf("function pocketMotion"), movie.indexOf("  const { paper")) +
    ";return pocketMotion;",
)(solver);
const area = (ps) =>
  Math.sign((ps[1][0] - ps[0][0]) * (ps[2][1] - ps[0][1]) - (ps[1][1] - ps[0][1]) * (ps[2][0] - ps[0][0]));
const sum = (arr) => arr.reduce((a, b) => a + b, 0);
const slot = (ps) => [0, 1].map((k) => Math.round(2 * sum(ps.map((p) => p[k])))).join(",");
function geometric(grid, c) {
  const { frames } = solver.replay(c.sequence, grid);
  const ink = {},
    orig = new Map();
  let surface = new Map();
  for (const f of frames[0].faces) {
    const id = f.top,
      ps = f.points;
    const [u, v] = slot(ps).split(",").map(Number),
      x = u % 6,
      y = v % 6;
    const token = grid[Math.floor(v / 6)][Math.floor(u / 6)];
    const hit = { NW: x + y < 6, NE: x > y, SE: x + y > 6, SW: x < y }[token.slice(-2)];
    ink[id] =
      token.length === 1 ? token : hit ? token[0].toUpperCase() : token.startsWith("wb") ? "X" : ".";
    surface.set(slot(ps), [{ id, ps }]);
    orig.set(id, ps);
  }
  function physical(points, cache) {
    for (const { id, ps } of points) {
      for (let i = 0; i < 3; i++) {
        const key = orig.get(Math.abs(id))[i].join();
        if (cache.has(key)) assert(dist(cache.get(key), ps[i]) < 1e-6, "torn vertex " + key);
        cache.set(key, ps[i]);
        const len = dist(ps[i], ps[(i + 1) % 3]);
        assert(Math.abs(len - (i === 0 ? 1 : Math.SQRT1_2)) < 1e-6, "stretch");
      }
    }
  }
  function dist(a, b) {
    return Math.hypot(...a.map((p, j) => p - b[j]));
  }
  for (const view of frames) {
    const f = view.fold;
    if (!f) break;
    const next = new Map();
    const push = (key, element) => {
      if (!next.has(key)) next.set(key, []);
      next.get(key).push(element);
    };
    if (view.pocket) {
      const part = new Map(view.faces.map((face) => [face.top, face]));
      for (const t of [0, 0.19, 0.37, 0.5, 0.8, 1]) {
        const pose = poseFor(view.pocket, f.kind, t),
          cache = new Map();
        for (const pile of surface.values())
          for (const a of pile) {
            const face = part.get(a.id);
            const ps = a.ps.map((p) => pose(p, face.part));
            physical([{ id: a.id, ps }], cache);
            if (t === 1) {
              const id = Math.abs(a.id) * area(ps);
              push(slot(ps), {
                id,
                ps: ps.map((p) => p.slice(0, 2).map((v) => Math.round(2 * v) / 2)),
                rank: face.order,
              });
            }
          }
      }
      for (const s of next.values()) s.sort((a, b) => b.rank - a.rank);
    } else {
      const moving = new Map(view.faces.filter((x) => x.moving).map((x) => [slot(x.points), x.layers]));
      const reflect = ([x, y]) =>
        ({
          x: [2 * f.line - x, y],
          y: [x, 2 * f.line - y],
          diagUp: [f.line - y, f.line - x],
          diagDown: [y + f.line, x - f.line],
        })[f.axis];
      const transfers = [];
      for (const [pos, pile] of surface) {
        const n = moving.get(pos) || 0;
        if (!n) {
          next.set(pos, pile);
          continue;
        }
        if (f.kind === "flap") assert(n < pile.length);
        const chunk = pile
          .splice(f.under ? 0 : pile.length - n, n)
          .reverse()
          .map((a) => ({ id: -a.id, ps: a.ps.map(reflect) }));
        transfers.push(chunk);
        if (pile.length) next.set(pos, pile);
      }
      for (const chunk of transfers) {
        const key = slot(chunk[0].ps),
          held = next.get(key) || [];
        next.set(key, f.under ? chunk.concat(held) : held.concat(chunk));
      }
    }
    surface = next;
    const all = Array.from(next.values()).flat();
    assert.equal(all.length, 324);
    physical(all, new Map());
  }
  assert.equal(surface.size, 64);
  for (const stack of surface.values()) {
    assert.equal(ink[stack.at(-1).id], "X");
    assert.equal(ink[-stack[0].id], "W");
  }
}
for (const [slot, { seed, level, version }] of Object.entries(solutions)) {
  const { grid, certificate } = solver.draw(seed, level, [], version, seed.split("-")[2]);
  geometric(grid, certificate);
}
const keys = new Set();
for (const level of ["beginner", "intermediate", "advanced", "expert", "master", "extreme"]) {
  let i = 0,
    n = 0;
  const limit = level === "intermediate" ? 20 : 56;
  const start = Date.now();
  while (n < limit) {
    assert(i < 250);
    const seed = level + "-folds-auto-regression" + ++i;
    const run = () => solver.draw(seed, level, variantsInLibrary, 12, "auto");
    const r = run();
    if (!r) continue;
    const { grid, certificate: c } = r;
    if (keys.has(keyFor(grid))) continue;
    keys.add(keyFor(grid));
    n++;
    if (n <= 2) assert.deepEqual(run(), r);
    assert.equal(c.verifiedLevel, !["expert", "master", "extreme"].includes(c.level));
    const movie = solver.replay(c.sequence, grid);
    if (["expert", "master", "extreme"].includes(level)) {
      const q = solver.solutionGeometry(movie);
      assert(!("checkpoint" in c));
      assert.equal(q.level, level);
      assert(q.name.length > 0);
      assert.equal(q.junctions.length, level === "expert" ? 1 : 2);
      if (level === "extreme") assert(q.tuck.count > 0);
      assert(!c.sequence.some((f) => f.kind === "nested"));
      const view = movie.frames[q.step];
      const saved = view.after;
      view.after = view.before;
      assert.equal(solver.solutionGeometry(movie), null);
      view.after = saved;
    }
    if (n <= 6)
      for (const option of solver.solutions(c, grid)) {
        solver.replay(option.proof.sequence, grid);
        geometric(grid, option.proof);
      }
    assert.equal(c.level, level);
    assert.deepEqual(sheet.areaCounts(grid), { black: 16, white: 16 });
    assert(solver.distinct(grid, variantsInLibrary));
    if (level === "beginner") {
      assert(!c.sequence.slice(1).some((f) => f.axis.startsWith("diag")));
      assert.notEqual(solver.cornerTest(grid, 500).status, "blocked");
    } else if (level === "intermediate") {
      assert.equal(solver.cornerTest(grid, 10000).status, "blocked");
      assert.notEqual(solver.wholeTest(grid).status, "blocked");
    } else {
      assert.equal(solver.wholeTest(grid).status, "blocked");
      for (const f of c.sequence)
        if (f.kind) {
          if (f.kind === "flap")
            assert.throws(() =>
              solver.replay(
                c.sequence.map((x) => (x === f ? { ...f, anchor: 0 } : x)),
                grid,
              ),
            );
          if (level === "advanced" || level === "expert")
            assert.throws(() =>
              solver.replay(
                c.sequence.filter((x) => x !== f),
                grid,
              ),
            );
        }
    }
    geometric(grid, c);
  }
  console.log(level, n, "distinct in", i, "draws", Date.now() - start, "ms");
}
console.log("Unique new sheets", keys.size);
for (const focus of [
  "pleat",
  "offset",
  "accordion",
  "gate",
  "blintz",
  "twist",
  "swivel",
  "single",
  "packet",
  "diagonal",
  "crease",
]) {
  const level =
    focus === "swivel"
      ? "expert"
      : focus === "twist"
        ? "extreme"
        : ["single", "packet", "diagonal", "crease"].includes(focus)
          ? "advanced"
          : "intermediate";
  for (let i = 0; i < 5; i++) {
    const seed = level + "-folds-" + focus + "-drill" + i;
    const r = solver.draw(seed, level, variantsInLibrary, 12, focus);
    assert(r, seed);
    if (focus === "twist" || focus === "swivel") {
      const geometry = solver.solutionGeometry(solver.replay(r.certificate.sequence, r.grid));
      assert.equal(geometry.junctions.length, focus === "twist" ? 4 : 1);
      assert.equal(geometry.level, level);
    }
    assert.equal(r.certificate.focus, focus);
    geometric(r.grid, r.certificate);
  }
}
console.log("Named exercises passed");
// Check every sampled panel against the unfolded material, including
// diagonals. Endpoints alone would miss stretching during a move.
const LayerPuzzle = Function("TriangleSolver", read("layerPuzzle.js") + ";return LayerPuzzle")(solver);
const distance = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
for (const kind of Object.keys(LayerPuzzle.catalogue)) {
  for (let i = 0; i < 6; i++) {
    const m = LayerPuzzle.build(kind, "geometry-" + i);
    const xy = LayerPuzzle.place(m, m.answer);
    assert(xy.every((p, j) => distance(p, m.goal[j]) < 1e-6));
    let matches = 0;
    for (let mask = 0; mask < m.count; mask++) {
      const pts = LayerPuzzle.place(m, mask);
      if (
        pts &&
        m.pins.every((n) => distance(LayerPuzzle.mean(m.faces[n].map((j) => pts[j])), m.targets[n]) < 1e-6)
      )
        matches++;
    }
    assert.equal(matches, 1);
    let prev;
    for (let step = 0; step <= 200; step++) {
      const points = m.pose(step / 200);
      for (const f of m.faces)
        for (const u of f)
          for (const v of f)
            assert(Math.abs(distance(points[u], points[v]) - distance(m.net[u], m.net[v])) < 1e-6);
      if (prev) assert(points.every((p, j) => distance(p, prev[j]) < 0.5));
      prev = points;
    }
    if (kind === "closed")
      for (const t of [0.1, 0.3, 0.5, 0.8]) assert(distance(m.pose(t)[1], m.pose(t)[5]) < 1e-6);
    if (kind === "open") assert(distance(m.pose(0.5)[1], m.pose(0.5)[5]) > 1.9);
  }
}
console.log("Layer puzzle geometry and uniqueness passed");

// Simulate a profile which received the old file during the upgrade.
// A failed download must not block the next upgrade or replace personal saves.
async function checkLibraryUpgrade() {
  const old = Object.fromEntries(Object.entries(designs).slice(0, 88));
  const full = { designs, solutions };
  const stale = { designs: old, solutions };
  const replies = [stale, stale, stale, full];
  const library = Function(
    "Sheet",
    "fetch",
    read("library.js") + ";return PuzzleLibrary",
  )(sheet, async () => ({ ok: true, json: async () => replies.shift() }));
  const key = (n) => "test-design-" + n;
  const saved = new Map(Object.entries(old).map(([n, grid]) => [key(n), grid]));
  const storage = { getItem: (k) => saved.get(k) ?? null, setItem: (k, v) => saved.set(k, v) };
  saved.set("foldstudio-v1-library-seeded", "yes");
  saved.set("foldstudio-v1-library-100", "1");
  await assert.rejects(library.load());
  assert.throws(() => library.install(stale, storage, key));
  assert.equal(saved.get("foldstudio-v1-library-100"), "1");
  const data = await library.load();
  assert.equal(library.install(data, storage, key), 12);
  for (const [n, grid] of Object.entries(designs)) {
    assert.equal(saved.get(key(n)), grid);
    if (+n > 88) assert.equal(JSON.parse(saved.get(key(n) + "-solution")).seed, solutions[n].seed);
  }
  saved.delete(key(99));
  assert.equal(library.install(full, storage, key), 0);
  assert(!saved.has(key(99)));
  saved.set("foldstudio-v1-library-100", "1");
  for (let n = 89; n <= 100; n++) saved.delete(key(n));
  saved.set(key(93), "personal");
  saved.set(key(93) + "-solution", "my solution");
  saved.delete(key(6));
  assert.equal(library.install(full, storage, key), 11);
  assert(!saved.has(key(6)));
  assert.equal(saved.get(key(93)), "personal");
  assert.equal(saved.get(key(93) + "-solution"), "my solution");
  console.log("Cached library recovery and existing saves passed");
}
checkLibraryUpgrade().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
