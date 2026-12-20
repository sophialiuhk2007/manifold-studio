// All dimensions are in the material frame. Each pose returns shared
// vertices, not separately interpolated screen coordinates.
const LayerPuzzle = (() => {
  const pi = Math.PI,
    { sin, cos, sqrt, abs } = Math;
  const add = (a, b) => a.map((v, i) => v + b[i]),
    mul = (a, s) => a.map((v) => v * s),
    sub = (a, b) => add(a, mul(b, -1));
  const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0),
    len = (a) => Math.hypot(...a),
    unit = (a) => mul(a, 1 / len(a));
  const cross = ([a, b, c], [x, y, z]) => [b * z - c * y, c * x - a * z, a * y - b * x];
  const clamp = (t) => Math.max(0, Math.min(1, t)),
    ease = (t) => (1 - cos(pi * clamp(t))) / 2;
  const mix = (a, b, t) => add(mul(a, 1 - t), mul(b, t));
  function rotate(p, o, axis, t) {
    const v = sub(p, o),
      k = unit(axis);
    return add(o, add(mul(v, cos(t)), add(mul(cross(k, v), sin(t)), mul(k, dot(k, v) * (1 - cos(t))))));
  }
  function reverse(rand, twice) {
    const w = 1 + rand() * 0.32,
      d = 0.65 + rand() * 0.27,
      h = (twice ? d : 0) + 0.95 + rand() * 0.6,
      l = 2.35 + rand() * 0.8;
    const y = [-l, 0, ...(twice ? [d] : []), h];
    const faces = [],
      verts = [];
    for (let j = 0; j < y.length; j++) verts.push([0, y[j], 0]);
    for (const side of [1, -1]) {
      const offset = verts.length;
      for (let i = 0; i < y.length; i++) verts.push([side * w, y[i] - (i && i < y.length - 1 ? w : 0), 0]);
      for (let i = 0; i < y.length - 1; i++) faces.push([i, offset + i, offset + i + 1, i + 1]);
    }
    // At a doubled corner V, rotate both leaves apart to a common
    // plane. The new spine bisects the two outer diagonal crease rays.
    function pose(t) {
      const angle = pi * Math.min(t, 1 - t),
        c = cos(angle),
        s = sin(angle);
      const spine = [0, 1, 0],
        p = [(-2 * c) / (1 + c * c), (1 - c * c) / (1 + c * c), 0];
      const a = [c + p[0], p[1] - 1, s];
      const inner = [
        (-2 * a[0]) / (1 + c * c) + ((1 - c * c) / (1 + c * c)) * p[0],
        (-2 * a[1]) / (1 + c * c) + ((1 - c * c) / (1 + c * c)) * p[1],
        0,
      ];
      return verts.map(([x, Y]) => {
        const X = abs(x);
        let pos = [X * c, Y, x * s];
        if (t > 0.5) {
          pos = add(pos, mul(sub(p, spine), Math.max(0, Y + X)));
          if (twice) pos = add(pos, mul(sub(inner, p), Math.max(0, Y + X - d)));
        }
        return pos;
      });
    }
    return {
      faces,
      pose,
      root: 0,
      net: verts,
      stages: [
        "Begin with the long strip folded in half. Hold the long end still.",
        "Open the doubled end until the two leaves are level.",
        twice
          ? "Swing the first bend out. Reverse the next bend back along the strip."
          : "Roll both skins around the outside of the bend.",
        twice
          ? "Pinch the parallel creases together to set the offset."
          : "Close the leaves with the tip wrapped around the outside.",
      ],
      cuts: [0, 0.5, 0.82, 1],
      yaw: 0.92,
      kind: twice ? "crimp" : "outside",
    };
  }
  // A rabbit ear is a degree-four vertex. Fix the base triangle.
  // Solve for the trailing ray using the constant distance to the apex.
  function rabbit(rand) {
    const w = 1.8 + rand() * 0.75,
      h = 2.1 + rand() * 1.1;
    const L = [-w, 0, 0],
      R = [w, 0, 0],
      A = [0, h, 0],
      I = [0, (w * h) / (w + Math.hypot(w, h)), 0];
    const along = unit(sub(A, R)),
      D = add(R, mul(along, dot(along, sub(I, R))));
    const u = unit(sub(L, I)),
      v = unit(sub(R, I)),
      d = sub(D, I),
      a = sub(A, I);
    const parallel = mul(v, dot(v, d)),
      perp = sub(d, parallel);
    function pose(t) {
      if (t === 0) return [I, L, R, A, D];
      const B = rotate(A, I, u, -pi * t),
        b = sub(B, I);
      const P = dot(b, perp),
        Q = dot(b, cross(v, d)),
        S = dot(d, a) - dot(b, parallel);
      const angle = Math.atan2(Q, P) + Math.acos(Math.max(-1, Math.min(1, S / Math.hypot(P, Q))));
      const E = rotate(D, I, v, angle);
      return [I, L, R, B, E];
    }
    return {
      kind: "rabbit",
      root: 0,
      faces: [
        [0, 1, 2],
        [0, 1, 3],
        [0, 3, 4],
        [0, 4, 2],
      ],
      pose,
      net: pose(0),
      yaw: -0.38,
      cuts: [0, 0.32, 0.72, 1],
      stages: [
        "Start with a triangular flap. Leave the broad base flat.",
        "Bring the two sloping edges towards the base.",
        "Pinch the narrow ridge at the angle bisectors.",
        "Lay the doubled ear to the side and flatten the base.",
      ],
    };
  }
  function petal(rand) {
    const w = 1.55 + 0.7 * rand(),
      H = w,
      T = [0, -H, 0],
      B = [0, H, 0];
    const slope = w / (Math.hypot(w, H) + H),
      a = (2 * H * slope) / (1 + (H * slope) / w),
      y = -H + (a * H) / w;
    const P = [-a, y, 0],
      Q = [a, y, 0],
      L = [-w, 0, 0],
      R = [w, 0, 0];
    const f = rand() * 0.08 + 0.19;
    const F = mix(P, B, f),
      G = mix(Q, B, f);
    function pose(t) {
      const tip = rotate(B, P, [1, 0, 0], pi * t);
      function corner(p, foot, l, side) {
        if (t === 0) return l;
        const u = unit(sub(foot, p)),
          v = unit(sub(tip, p)),
          r = sub(l, p),
          d = dot(r, u);
        const mid = mul(add(u, v), d / (1 + dot(u, v)));
        const z = unit(cross(u, v));
        return add(p, add(mid, mul(z, side * sqrt(Math.max(0, dot(r, r) - dot(mid, mid))))));
      }
      return [P, Q, T, tip, corner(P, F, L, -1), corner(Q, G, R, 1), F, G];
    }
    const net = pose(0);
    net[6] = rotate(F, P, sub(T, P), pi);
    net[7] = rotate(G, Q, sub(T, Q), pi);
    return {
      kind: "petal",
      faces: [
        [0, 1, 2],
        [0, 1, 3],
        [0, 3, 4],
        [1, 3, 5],
        [0, 4, 6],
        [1, 5, 7],
        [0, 6, 2],
        [1, 7, 2],
      ],
      root: 0,
      pose,
      net,
      yaw: -0.46,
      cuts: [0, 0.34, 0.7, 1],
      stages: [
        "Hold the short point of the prepared diamond. The side gussets lie behind it.",
        "Lift the free point along the cross crease.",
        "Bring the two shoulders inward as the point rises.",
        "Press the long petal flat with the side layers tucked underneath.",
      ],
    };
  }
  // An octagonal pleated point. Opposite chords around the rim keep
  // their length as the point opens. At zero height the cap can invert.
  function sink(rand, open) {
    const outer = 2.26 + rand() * 0.55;
    const O = [0, 0, 0],
      Y = [0, 1, 0],
      spoke = (a) => [cos(a), 0, sin(a)];
    const net = [O],
      faces = [];
    for (let i = 0; i < 8; i++) {
      const v = [cos((i * pi) / 4), sin((i * pi) / 4), 0];
      net.push(v);
      const j = (i + 1) % 8;
      faces.push([0, 1 + i, 1 + j], [1 + i, 9 + i, 9 + j, 1 + j]);
    }
    net.push(...net.slice(1).map((p) => mul(p, outer)));
    function compact(t, shift) {
      const h = cos(pi / 8) * cos(t * pi),
        radius = sqrt(1 - h * h);
      const step = t === 0 || t === 1 ? pi : 2 * Math.asin(Math.min(1, sin(pi / 8) / radius));
      const directions = Array.from({ length: 8 }, (_, i) =>
        spoke((1 - abs(((i + shift) % 4) - 2)) * step),
      );
      return [
        [0, -h, 0],
        ...directions.map((r) => mul(r, radius)),
        ...directions.map((r) => add(mul(r, radius * outer), [0, (outer - 1) * abs(h), 0])),
      ];
    }
    // Unfold the two book pleats about their diameters. Reclosing on
    // the other pair of diameters exchanges the exposed rim sectors.
    function books(t, shift) {
      const p = compact(0.5, shift),
        ax = spoke(pi / 4),
        diam = spoke(-pi / 4);
      return p.map((v, n) => {
        if (!n) return v;
        const i = (n - 1 + shift) % 8;
        if (i > 2 && i < 6) v = rotate(v, O, ax, pi * clamp(2 * t));
        if (i > 4) v = rotate(v, O, diam, pi * clamp(2 * t - 1));
        return v;
      });
    }
    function pose(t) {
      if (!open) return compact(t, 0);
      if (t < 0.22) return compact(t / 0.44, 0);
      if (t < 0.44) return books((t - 0.22) / 0.22, 0);
      if (t < 0.56) return books(1, 0).map((p) => rotate(p, O, Y, ((-pi / 2) * (t - 0.44)) / 0.12));
      if (t < 0.78) return books((0.78 - t) / 0.22, 2);
      return compact(0.5 + (t - 0.78) / 0.44, 2);
    }
    return {
      kind: open ? "open" : "closed",
      faces,
      root: 1,
      net,
      pose,
      yaw: 0.5,
      sink: true,
      cuts: open ? [0, 0.22, 0.44, 0.56, 0.78, 1] : [0, 0.5, 0.74, 1],
      stages: open
        ? [
            "Start with the pleated point. Find the rim around its tip.",
            "Open the point along its ridges.",
            "Spread both pairs of pleats completely flat.",
            "Turn the sheet to bring the other pair forward.",
            "Gather the opposite pleats. Keep the centre loose.",
            "Push the centre inside. Close the rim with the pleats free.",
          ]
        : [
            "Start with the pleated point. Keep the paired edges together.",
            "Open just the mouth. The paired pleats stay together.",
            "Press the tip down into the pocket without releasing the pleats.",
            "Close the outer walls around the buried point.",
          ],
    };
  }
  // Two separate hooked strips slide along their width. In cross
  // section the bent lips pass through the gap below the opposite arm.
  function lock(rand) {
    const lip = 1.38 + 0.06 * rand(),
      w = 2 + 1.4 * rand();
    const faces = [
      [0, 1, 4, 3],
      [1, 2, 5, 4],
      [6, 7, 10, 9],
      [7, 8, 11, 10],
    ];
    function strips(off, a, b) {
      const strip = (nodes, dy) => [-w / 2, w / 2].flatMap((y) => nodes.map(([x, z]) => [x, y + dy, z]));
      return [...strip(a, -off), ...strip(b, off)];
    }
    const gap = (w + 0.42) / 2;
    const net = strips(
      gap,
      [
        [0, 0],
        [4, 0],
        [4 + lip, 0],
      ],
      [
        [6, 0],
        [2, 0],
        [2 - lip, 0],
      ],
    );
    function pose(t) {
      if (t < 0.2) {
        const a = (pi * t) / 0.2;
        return strips(
          gap,
          [
            [0, 0],
            [4, 0],
            [4 + lip * cos(a), lip * sin(a)],
          ],
          [
            [6, 0],
            [2, 0],
            [2 - lip * cos(a), -lip * sin(a)],
          ],
        );
      }
      t = (t - 0.2) / 0.8;
      const lift = Math.max(0, Math.min(1, t / 0.23, (1 - t) / 0.23));
      const along = (p, a, l) => add(p, [cos(a) * l, sin(a) * l]);
      const left = [4, 0],
        right = along([6, 0], pi - 0.18 * lift, 4);
      return strips(
        gap * (1 - clamp((t - 0.23) / 0.54)),
        [[0, 0], left, along(left, pi - 0.35 * lift, lip)],
        [[6, 0], right, along(right, -0.49 * lift, lip)],
      );
    }
    return {
      kind: "lock",
      faces,
      root: 0,
      pose,
      net,
      yaw: -0.3,
      cuts: [0, 0.2, 0.384, 0.648, 0.816, 1],
      stages: [
        "Start with two separate strips.",
        "Turn the short ends back to form hooks.",
        "Lift the right arm and open both hooks.",
        "Slide the strips sideways. Keep the two hooks open.",
        "Guide the right lip under the left lip, between the arms.",
        "Press flat and check the alternating layers.",
      ],
    };
  }
  const catalogue = {
    outside: [
      "Outside reverse",
      (r) => reverse(r, false),
      "Wrap the two ends around the outside of the doubled strip. The long end sits between the two turned skins.",
    ],
    crimp: [
      "Crimp",
      (r) => reverse(r, true),
      "Offset the end of the doubled strip. Keep the short middle section between the parallel bends.",
    ],
    rabbit: [
      "Rabbit ear",
      rabbit,
      "Bring the doubled point down over the broad base triangle. Keep the ear above the base.",
    ],
    open: [
      "Open sink",
      (r) => sink(r, true),
      "Start from the pleated point. Release both pairs of pleats to a fully open sheet before closing with the centre inside.",
    ],
    closed: [
      "Closed sink",
      (r) => sink(r, false),
      "Keep opposite pleats paired throughout. Invert the point inside the rim without opening the pairs.",
    ],
    petal: [
      "Petal fold",
      petal,
      "Lift the diamond point past the short tip. Keep the side gussets underneath the long point.",
    ],
    lock: [
      "Interlocking flaps",
      lock,
      "Use two separate strips. At the centre, stack the right arm, left lip, right lip and left arm from front to back.",
    ],
  };
  const cross2 = ([x, y], [u, v]) => x * v - y * u;
  const mean = (ps) => mul(ps.reduce(add), 1 / ps.length);
  const close = (a, b) => len(sub(a, b)) < 1e-6;
  function edges(faces) {
    const seen = new Map(),
      out = [];
    faces.forEach((face, i) =>
      face.forEach((a, j) => {
        const b = face[(j + 1) % face.length],
          key = [Math.min(a, b), Math.max(a, b)].join();
        if (seen.has(key)) out.push({ a, b, i, j: seen.get(key) });
        else seen.set(key, i);
      }),
    );
    return out;
  }
  // Split boundary panels along extra permitted hinges. The extra
  // material points remain on their parent edges in the witness.
  function split(m, r) {
    const added = [];
    m.parent = m.faces.map((_, i) => i);
    for (let pass = 0; pass < 3; pass++) {
      const choices = [];
      m.faces.forEach((face, i) => {
        if (
          m.roots.includes(i) ||
          i >= m.original ||
          (m.kind !== "lock" && m.parent.slice(m.original).includes(i))
        )
          return;
        face.forEach((a, n) => {
          const b = face[(n + 1) % face.length];
          if (!m.faces.some((f, j) => j !== i && f.includes(a) && f.includes(b))) choices.push([i, n]);
        });
      });
      if (!choices.length) break;
      const [i, n] = choices[Math.floor(r() * choices.length)],
        f = m.faces[i];
      const [a, b, c, ...tail] = f.slice(n).concat(f.slice(0, n)),
        p = m.net.length,
        t = 0.32 + r() * 0.36;
      added.push({ a, b, t });
      m.net.push(mix(m.net[a], m.net[b], t));
      m.parent.push(i);
      m.faces[i] = [a, p, c, ...tail];
      m.faces.push([p, b, c]);
    }
    const motion = m.pose;
    m.pose = (t) => {
      const ps = motion(t);
      for (const e of added) ps.push(mix(ps[e.a], ps[e.b], e.t));
      return ps;
    };
  }
  // Each flat neighbour is either a continuation or a reflection. Map
  // its shared edge exactly and propagate the requested orientation.
  function place(m, mask) {
    const xy = [],
      sign = [];
    const order = m.roots.slice();
    for (const i of order) {
      for (const v of m.faces[i]) xy[v] = m.goal[v];
      sign[i] = m.orientation[i];
    }
    for (const i of order)
      for (const edge of m.links[i]) {
        const { a, b } = edge,
          j = edge.i === i ? edge.j : edge.i;
        const s = sign[i] * (edge.bit < 0 ? edge.folded : (mask >> edge.bit) & 1 ? -1 : 1);
        if (sign[j]) {
          if (sign[j] !== s) return null;
          continue;
        }
        sign[j] = s;
        order.push(j);
        const d = sub(m.net[b], m.net[a]),
          D = sub(xy[b], xy[a]),
          l = dot(d, d);
        for (const n of m.faces[j]) {
          const v = sub(m.net[n], m.net[a]),
            u = dot(v, d) / l,
            h = (cross2(d, v) * s) / l;
          const p = add(xy[a], [D[0] * u - D[1] * h, D[1] * u + D[0] * h, 0]);
          if (xy[n] && !close(xy[n], p)) return null;
          xy[n] = p;
        }
      }
    if (order.length !== m.faces.length) throw Error("Missing panel");
    return xy;
  }
  function build(kind, seed) {
    const r = TriangleSolver.rngFromSeed("layer:" + kind + ":" + seed);
    const [title, make, rule] = catalogue[kind],
      m = make(r);
    m.title = title;
    m.rule = rule;
    m.roots = kind === "lock" ? [0, 2] : [m.root];
    m.original = m.faces.length;
    split(m, r);
    m.goal = m.pose(1).map(([x, y]) => [x, y, 0]);
    const winding = (f, ps) => Math.sign(cross2(sub(ps[f[1]], ps[f[0]]), sub(ps[f[2]], ps[f[0]])));
    const signs = (ps) => m.faces.map((f) => winding(f, ps) * winding(f, m.net));
    m.orientation = signs(m.goal);
    const base = signs(m.pose(0));
    m.edges = edges(m.faces);
    m.links = m.faces.map(() => []);
    for (let i = m.edges.length - 1; i > 0; i--) {
      const j = Math.floor((i + 1) * r());
      [m.edges[i], m.edges[j]] = [m.edges[j], m.edges[i]];
    }
    m.answer = 0;
    m.begin = 0;
    m.buttons = [];
    for (const e of m.edges) {
      e.folded = m.orientation[e.i] * m.orientation[e.j];
      m.links[e.i].push(e);
      m.links[e.j].push(e);
      // The prepared sink's spoke creases are given. The rim is unknown.
      if (m.sink && m.parent[e.i] !== m.parent[e.j] && !(e.a > 0 && e.b > 0 && e.a <= 8 && e.b <= 8)) {
        e.bit = -1;
        continue;
      }
      e.bit = m.buttons.length;
      m.buttons.push(e);
      if (e.folded < 0) m.answer |= 1 << e.bit;
      if (base[e.i] !== base[e.j]) m.begin |= 1 << e.bit;
    }
    const all = [];
    for (let mask = 0; mask < 1 << m.buttons.length; mask++) {
      const xy = place(m, mask);
      if (xy) all.push({ mask, xy });
    }
    const witness = all.find((v) => v.mask === m.answer);
    if (!witness || !witness.xy.every((p, i) => close(p, m.goal[i])))
      throw Error("Crease map failed replay");
    // A small set of registration marks distinguishes the goal from
    // every other flat layout, including geometrically colliding ones.
    m.pins = [];
    const centres = (xy) => m.faces.map((f) => mean(f.map((n) => xy[n])));
    m.targets = centres(m.goal);
    let rest = all.filter((v) => v !== witness).map((v) => centres(v.xy));
    while (rest.length) {
      const hits = m.targets.map((p, i) => rest.filter((v) => !close(p, v[i])).length);
      const best = Math.max(...hits);
      if (!best) throw Error("Ambiguous geometry");
      const choices = hits.flatMap((h, i) => (h === best ? [i] : []));
      const i = choices[Math.floor(r() * choices.length)];
      m.pins.push(i);
      rest = rest.filter((v) => close(v[i], m.targets[i]));
    }
    m.count = 1 << m.buttons.length;
    m.consistent = all.length;
    return m;
  }
  return { build, place, mean, catalogue };
})();
