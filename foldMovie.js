// Orthographic camera. Simple folds turn around one hinge. Pocket folds
// use separate rigid panels, viewed from the open side of the pocket.
const FoldMovie = (() => {
  const $ = (id) => document.getElementById(id);
  const canvas = $("movie"),
    ctx = canvas.getContext("2d");
  const play = $("simPlayBtn"),
    back = $("simPrevBtn"),
    next = $("simNextBtn"),
    slider = $("timeline"),
    save = $("record");
  const W = canvas.width,
    H = canvas.height;
  const ease = (t) => 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, t)));
  const mix = (a, b, t) => a + (b - a) * t;
  const duration = 2200;
  let frames = [],
    colours,
    position = 0,
    raf = 0,
    last = 0,
    recorder = null,
    seed = "",
    preview = false,
    capture = false;
  const palette = ["#d9508c", "#25232a", "#fffdf8", "#dfd7c9"];
  function instruction(f) {
    const side = {
      x: ["left edge", "right edge"],
      y: ["top edge", "bottom edge"],
      diagUp: ["top left corner", "bottom right corner"],
      diagDown: ["bottom left corner", "top right corner"],
    }[f.axis][+(f.side === "max")];
    return f.under ? "Fold the " + side + " underneath." : "Bring the " + side + " over the sheet.";
  }
  function path(points) {
    ctx.beginPath();
    points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
  }
  // Coordinates local to the folded strip. The main sheet is at z=0.
  // Each panel moves rigidly around shared hinges. No interpolation between
  // endpoint shapes: both a squash and an inside reverse have moving axes.
  function pocketMotion(pocket, kind, t) {
    const { d, e, k, frame } = pocket;
    if (kind === "twist" || kind === "swivel") {
      return (p) => {
        const [x, y, z] = TriangleSolver.twistPoint(pocket.spec, ...frame.local(...p), t);
        const [a, b] = frame.world(x, y);
        return [a, b, z];
      };
    }
    const theta = Math.PI * t,
      c = Math.cos(theta),
      s = Math.sin(theta);
    // The two diagonals on the folded strip stay perpendicular. Their dot
    // products with the turning edge fix the angle of the triangular roof.
    const phi = 2 * Math.atan((1 + Math.SQRT2) * Math.tan(theta / 2));
    const h = Math.cos(phi),
      z = -Math.SQRT2 * Math.sin(phi);
    const half = Math.PI * Math.min(t, 1 - t),
      C = Math.cos(half),
      S = Math.sin(half);
    function pose(p, part) {
      const [x, y] = frame.local(...p),
        X = x - d,
        Y = y - e;
      const world = (a, b, height) => [...frame.world(a + d, b + e), height];
      if (part === "body") return [...p, 0];
      if (part === "rightWing" || part === "rightRoof") {
        const R = 9 - pocket.r - x;
        const reflected = (a, b, height) => world(9 - pocket.r - a - d, b, height);
        if (part === "rightRoof") {
          const m = (R + Y) / 2,
            n = (R - Y) / 2;
          return reflected(m + n * h, m - n * h, n * z);
        }
        return reflected(R * h, -R * h + (Y + R) * c, R * z + (Y + R) * s);
      }
      if (kind === "tuck") {
        // Open the book, then reverse the shared tip as the leaves close.
        // Its unit ray stays a unit distance from the pivot and keeps its
        // angle to both crease rays (one on each leaf).
        const leaf = part === "leaf" || part === "lowerTip";
        const a = leaf ? Math.cos(2 * half) : 1,
          b = leaf ? -Math.sin(2 * half) : 0;
        if (part === "leaf" || t <= 0.5) return world(X * a, y, X * b);
        const radius = y - (9 - k) - X;
        const q = (2 * C) / (1 + C * C);
        const spine = [q * C, (1 - C * C) / (1 + C * C), -q * S];
        const point = [X * a + radius * spine[0], 9 - k + X + radius * spine[1], X * b + radius * spine[2]];
        return world(...point);
      }
      if (part === "turn") return world(X, Y * c, Y * s);
      if (part === "roof") {
        const m = (X + Y) / 2,
          n = (X - Y) / 2;
        return world(m + n * h, m - n * h, n * z);
      }
      // The wing shares one ray with the roof and one with the turning edge.
      return world(X * h, -X * h + (Y + X) * c, X * z + (Y + X) * s);
    }
    return pose;
  }

  const { paper, pc, pixels, rgba, depth, raster } = paperRaster(W, H);
  const fromBack = (v) =>
    !!(
      (v.pocket && v.fold.kind !== "twist" && (v.fold.kind !== "swivel" || v.fold.under)) ||
      (v.fold?.kind === "flap" && v.fold.under)
    );
  // A turn has its own timeline interval. Flattened start surfaces come
  // directly from the physical stack after the preceding move.
  function timeline(steps, proof) {
    const out = [];
    let back = false;
    for (const [idx, s] of steps.entries()) {
      const view = fromBack(s);
      if (view !== back) {
        out.push({ ...s, faces: s.flatFaces, fold: null, pocket: null, turn: true, reverse: back });
      }
      const step = { ...s, reverse: view, number: idx + 1, total: steps.length - 1 };
      if (idx < proof.preparation) {
        const named = {
          gate: "Gate fold",
          accordion: "Accordion",
          offset: "Offset pleat",
          pleat: "Z-fold",
          blintz: "Blintz fold",
        };
        if (
          (proof.focus === "blintz" && idx >= 2) ||
          (proof.focus === "gate" && idx >= 1) ||
          !["gate", "blintz"].includes(proof.focus)
        )
          step.technique = named[proof.focus];
      }
      if (proof.focus === "crease" && idx === 1 && s.fold.kind === "flap") {
        out.push({
          ...step,
          drill: "Press the crease",
          wording: "Pinch the loose corner flat to set the diagonal.",
        });
        out.push({
          ...step,
          drill: "Partly unfold",
          wording: "Lift the corner back up. Keep the layer underneath still.",
        });
        step.drill = "Refold";
        step.wording = "Close the corner on the crease you just made.";
      }
      out.push(step);
      back = view;
    }
    return out;
  }
  function milliseconds(s) {
    if (!s) return 2500;
    if (s.turn) return 2450;
    if (!s.fold) return 3600;
    if (s.fold.kind === "swivel") return 6500;
    if (s.fold.kind === "twist") return 8500;
    if (s.fold.kind === "spread") return 7600;
    if (s.pocket) return 6300;
    return s.fold.kind === "flap" ? 4700 : 3400;
  }

  function paint() {
    if (!frames.length) return;
    const n = frames.length - 1,
      i = Math.min(n, Math.floor(position));
    const current = frames[i],
      after = frames[i + 1] || current,
      f = current.fold;
    const fraction = position - i,
      progress = ease((fraction - (current.turn ? 0.16 : 0.21)) / (current.turn ? 0.65 : 0.54)),
      t =
        current.drill === "Partly unfold"
          ? mix(1, 0.26, progress)
          : current.drill === "Refold"
            ? mix(0.26, 1, progress)
            : progress,
      theta = Math.PI * t;
    const pocket = current.pocket;
    const flap = f?.kind === "flap";
    const reverseView = current.reverse;
    const pose = pocket ? pocketMotion(pocket, f.kind, t) : null;
    const group = flap ? current.faces.filter((face) => face.moving) : [];
    const layers = flap ? Math.max(...group.map((face) => face.layers)) : 0;
    const caption =
      current.wording ||
      (f?.kind === "swivel" && !preview
        ? t < 0.5
          ? "Lift the marked edge and let the adjacent flap follow."
          : "Pivot the triangular corner and press both flaps flat."
        : f?.kind === "twist" && !preview
          ? t < 0.5
            ? "Pinch opposite edges of the central square."
            : "Let the corners swivel and flatten all the pleats."
          : current.turn
            ? reverseView
              ? "Turn the paper over to the front."
              : "Turn the paper over to the back."
            : f?.kind === "spread"
              ? t < 0.5
                ? "Open both pockets along the shared crease."
                : "Spread both corners together and flatten the edge."
              : preview
                ? "Make a black square with a white reverse. Press → for the first fold."
                : f?.kind === "tuck"
                  ? t < 0.5
                    ? "Open the fold and tuck the marked tip between the layers."
                    : "Push the tip between the two layers and close."
                  : f?.kind === "squash"
                    ? t < 0.35
                      ? "Open the pocket and flatten it along both diagonals."
                      : "Spread the pocket and press the triangle flat."
                    : flap
                      ? "Turn only the highlighted flap. Hold the layers below still."
                      : f
                        ? instruction(f)
                        : t < 0.5
                          ? "Black face up. Turn the packet over."
                          : "White face up. Solved.");
    const tag =
      current.drill ||
      current.technique ||
      {
        swivel: "Swivel fold",
        twist: "Square twist",

        spread: "Double squash",
        tuck: "Inside reverse",
        squash: "Squash fold",
        flap: "Free flap",
      }[f?.kind];
    const count = current.turn
      ? "Turn over"
      : preview
        ? ""
        : f
          ? "Fold " + current.number + " of " + current.total
          : "Both faces";
    if ($("simCount").textContent !== count) $("simCount").textContent = count;
    if ($("simInstruction").textContent !== caption) $("simInstruction").textContent = caption;
    slider.value = position;
    slider.setAttribute("aria-valuetext", preview ? caption : count + ". " + caption);
    back.disabled = capture || position <= 0;
    next.disabled = capture || position >= frames.length;
    const [a, b] = f ? TriangleSolver.axes[f.axis] : [1, 0];
    const norm = Math.hypot(a, b),
      u = a / norm,
      v = b / norm;
    const dist = ([x, y]) => x * u + y * v - (f ? f.line / norm : 0);
    const sign = f ? (f.side === "min" ? -1 : 1) * (f.under ? -1 : 1) : 1;
    const turnAngle = (!f ? Math.PI * t : 0) * (reverseView ? -1 : 1) + (reverseView ? Math.PI : 0);
    const ct = Math.cos(turnAngle),
      st = Math.sin(turnAngle);
    const cos = Math.cos(theta),
      sin = Math.sin(theta);
    const pan = ease((fraction - 0.55) / 0.37);
    const mid = (p, q) => mix((current[p] + current[q]) / 2, (after[p] + after[q]) / 2, pan);
    const cx = mid("x0", "x1"),
      cy = mid("y0", "y1");
    const size = (s) => Math.max(s.x1 - s.x0, s.y1 - s.y0);
    const tilt = 0.46 + (f?.under && !reverseView ? 0.15 : 0) * sin;
    const yaw = -0.11,
      C = Math.cos(yaw),
      S = Math.sin(yaw),
      V = Math.cos(tilt),
      U = Math.sin(tilt);
    const hinge = [];
    function world(p, moving) {
      const d = moving && f ? dist(p) : 0;
      return [p[0] + u * d * (cos - 1), p[1] + v * d * (cos - 1), d * sin * sign];
    }
    function rotate([px, py, pz]) {
      const x = (px - cx) * ct - pz * st,
        y = py - cy,
        z = (px - cx) * st + pz * ct;
      return [x * C - y * S, x * S + y * C, z];
    }
    let floor = 0,
      maxH = 0,
      minX = 0,
      maxX = 0,
      minY = 0,
      maxY = 0;
    const mesh = current.faces.map((face, j) => {
      if (face.moving && f) for (const p of face.points) if (Math.abs(dist(p)) < 1e-6) hinge.push(p);
      const points = face.points.map((p) => {
        const xyz = rotate(pose ? pose(p, face.part) : world(p, face.moving));
        const [x, y, z] = xyz,
          Y = y * V - z * U;
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        minY = Math.min(minY, Y);
        maxY = Math.max(maxY, Y);
        floor = Math.min(floor, z);
        maxH = Math.max(maxH, z);
        return xyz;
      });
      return { face, points, j };
    });
    let scale = 720 / (mix(size(current), size(after), pan) + 0.9);
    scale = Math.min(scale, 790 / (maxX - minX), 665 / (maxY - minY));
    const contain = (min, max, limit) => Math.max(-limit - min * scale, Math.min(0, limit - max * scale));
    const ox = W / 2 + contain(minX, maxX, 398),
      oy = H * 0.49 + contain(minY, maxY, 338);
    const screen = ([x, y, z]) => [ox + scale * x, oy + scale * (y * V - z * U), scale * (y * U + z * V)];
    function camera(x, y, z) {
      return screen(rotate([x, y, z]));
    }
    function project(p, m) {
      return screen(rotate(world(p, m)));
    }
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, "#faf8f2");
    bg.addColorStop(1, "#e8e1d6");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    depth.fill(-Infinity);
    rgba.fill(0);
    const shadow = new Path2D();
    const cross = ([a, b, c]) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    for (const { face, points, j } of mesh) {
      const ps = points.map(screen);
      const id = cross(ps) > 0 ? face.top : face.base;
      const ink = id > 0 ? colours[id - 1] : 3;
      const mobile = face.moving || (face.part && face.part !== "body");
      const active =
        (flap && face.moving) ||
        (pose && ["lowerTip", "upperTip", "roof", "rightRoof"].includes(face.part));
      const rank =
        f?.kind === "twist" || (f?.kind === "swivel" && !reverseView)
          ? -face.order
          : pose
            ? t < 0.001
              ? -j / 500
              : face.order
            : mobile
              ? f?.under && !reverseView
                ? -1
                : 1
              : 0;
      raster(ps, ink, rank * 0.015, active ? 0.45 * (1 - ease(t / 0.65)) : 0);
      const floorPts = points.map(([x, y, z]) =>
        screen([x + 0.27 * (z - floor), y + 0.16 * (z - floor), floor - 0.05]),
      );
      if (cross(floorPts) < 0) floorPts.reverse();
      shadow.moveTo(floorPts[0][0], floorPts[0][1]);
      shadow.lineTo(floorPts[1][0], floorPts[1][1]);
      shadow.lineTo(floorPts[2][0], floorPts[2][1]);
      shadow.closePath();
    }
    ctx.save();
    const height = scale * (maxH - floor);
    ctx.filter = "blur(" + Math.min(29, 6 + height * 0.06) + "px)";
    ctx.fillStyle = "rgba(54,35,22," + 0.22 / (1 + height * 0.006) + ")";
    ctx.translate(3, 5);
    ctx.fill(shadow);
    ctx.restore();
    pc.putImageData(pixels, 0, 0);
    ctx.save();
    ctx.shadowColor = "rgba(55,36,30,.12)";
    ctx.shadowOffsetY = 2;
    ctx.shadowBlur = 3;
    ctx.drawImage(paper, 0, 0);
    ctx.restore();
    ctx.lineJoin = "round";
    if (f?.kind === "swivel") {
      if (!preview && t < 0.42) {
        const {
          frame,
          spec: { d, e },
        } = pocket;
        const r = 9 - d;
        const mark = (x, y) => camera(...pose(frame.world(x, y)));
        ctx.save();
        ctx.lineCap = "round";
        ctx.globalAlpha = 1 - t / 0.42;
        for (const [x, y] of [
          [0, e],
          [r, 9],
          [r - e, 0],
          [r + Math.min(d, e), e - Math.min(d, e)],
        ]) {
          ctx.beginPath();
          ctx.moveTo(...mark(r, e));
          ctx.lineTo(...mark(x, y));
          ctx.lineWidth = 9;
          ctx.strokeStyle = "white";
          ctx.setLineDash([]);
          ctx.stroke();
          ctx.lineWidth = 5;
          ctx.strokeStyle = "#194e82";
          ctx.setLineDash([12, 9]);
          ctx.stroke();
        }
        ctx.restore();
      }
    } else if (f?.kind === "twist") {
      if (!preview && t < 0.42) {
        const {
          frame,
          spec: { l, t: y, r, b },
        } = pocket;
        const corners = [
          [l, y],
          [r, y],
          [r, b],
          [l, b],
        ];
        const mark = (pt) => camera(...pose(frame.world(...pt)));
        ctx.save();
        ctx.globalAlpha = 1 - t / 0.42;
        ctx.lineCap = "round";
        const rays = [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ];
        for (const [i, corner] of corners.entries()) {
          const [x, Y] = corner;
          const ends = [corners[(i + 1) % 4]];
          for (const j of [i, (i + 3) % 4]) {
            const [dx, dy] = rays[j];
            const len = Math.min(dx > 0 ? 9 - x : x, dy > 0 ? 9 - Y : Y);
            ends.push([x + dx * len, Y + dy * len]);
          }
          for (const end of ends) {
            ctx.beginPath();
            ctx.moveTo(...mark(corner));
            ctx.lineTo(...mark(end));
            ctx.lineWidth = 9;
            ctx.strokeStyle = "white";
            ctx.setLineDash([]);
            ctx.stroke();
            ctx.lineWidth = 5;
            ctx.strokeStyle = "#194e82";
            ctx.setLineDash([12, 9]);
            ctx.stroke();
          }
        }
        ctx.restore();
      }
    } else if (pose) {
      // Follow the moving crease rays. Both leaves become visible when
      // the doubled corner opens for the inside reverse.
      const tuck = f.kind === "tuck";
      const fade = tuck ? 0.85 : 0.38;
      if (t < fade) {
        const { d, e, k, frame } = pocket;
        const mark = (x, y, part = "body") => camera(...pose(frame.world(x, y), part));
        const span = Math.min(d, e);
        const pivot = tuck ? mark(d, 9 - k) : mark(d, e);
        const lines = (
          tuck
            ? [mark(d + k, 9), mark(d + k, 9, "leaf")]
            : [
                mark(d + span, e - span, "roof"),
                mark(2 * d, e + d),
                mark(f.kind === "spread" ? 9 - pocket.r : 9, e),
              ]
        ).map((end) => [pivot, end]);
        if (f.kind === "spread") {
          const right = 9 - pocket.r,
            delta = Math.min(pocket.r, e);
          lines.push(
            [mark(right, e), mark(right - delta, e - delta, "rightRoof")],
            [mark(right, e), mark(right - pocket.r, e + pocket.r)],
          );
        }
        ctx.save();
        ctx.globalAlpha = tuck ? Math.min(1, (fade - t) / 0.24) : 1 - t / fade;
        for (const [pivot, end] of lines) {
          ctx.beginPath();
          ctx.moveTo(...pivot);
          ctx.lineTo(...end);
          ctx.setLineDash([]);
          ctx.lineWidth = 10;
          ctx.strokeStyle = "#fff";
          ctx.stroke();
          ctx.setLineDash([15, 13]);
          ctx.lineWidth = 7;
          ctx.strokeStyle = "#194e82";
          ctx.stroke();
        }
        ctx.restore();
      }
    }
    if (!preview && f && hinge.length && t < 0.38) {
      hinge.sort((p, q) => v * (p[0] - q[0]) - u * (p[1] - q[1]));
      ctx.save();
      ctx.globalAlpha = 1 - t / 0.38;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(...project(hinge[0], false));
      ctx.lineTo(...project(hinge.at(-1), false));
      ctx.lineWidth = 10;
      ctx.strokeStyle = "#fff";
      ctx.stroke();
      ctx.setLineDash([15, 13]);
      ctx.lineWidth = 7;
      ctx.strokeStyle = "#194e82";
      ctx.stroke();
      ctx.setLineDash([]);
      const center = hinge[0].map((c, j) => (c + hinge.at(-1)[j]) / 2);
      // A back-facing flap is already presented on the side that opens.
      // Reverse only when the moving paper goes behind the visible face.
      const dir = (f.side === "min" ? 1 : -1) * (f.under !== reverseView ? -1 : 1);
      const arrow = (k) => project([center[0] + u * k * dir, center[1] + v * k * dir], false);
      const start = arrow(-0.74),
        end = arrow(0.65);
      ctx.translate(...end);
      ctx.rotate(Math.atan2(end[1] - start[1], end[0] - start[0]));
      const length = Math.hypot(end[0] - start[0], end[1] - start[1]);
      path([
        [-length, -7],
        [-29, -7],
        [-29, -21],
        [0, 0],
        [-29, 21],
        [-29, 7],
        [-length, 7],
      ]);
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 8;
      ctx.stroke();
      ctx.fillStyle = "#194e82";
      ctx.fill();
      ctx.restore();
    }
    if (!preview && (tag || current.turn || (frames[i - 1]?.turn && f))) {
      ctx.fillStyle = "#194e82";
      ctx.font = "bold 28px system-ui";
      ctx.textAlign = "center";
      const view = (current.turn && t >= 0.5 ? !reverseView : reverseView) ? "Back view" : "Front view";
      ctx.fillText(
        current.turn && t > 0.05 && t < 0.95 ? "Turning over" : tag ? view + "   ·   " + tag : view,
        W / 2,
        38,
      );
    }
    ctx.fillStyle = "#333845";
    ctx.textAlign = "center";
    ctx.font = "500 32px Georgia, serif";
    ctx.fillText(capture ? (current.turn ? "" : count + "  ·  ") + caption : "", W / 2, H - 31, W - 50);
    if (!capture) {
      ctx.font = "24px monospace";
      ctx.fillStyle = "#746e67";
      ctx.fillText(
        current.turn
          ? "Keep the top edge at the top"
          : flap
            ? "Lift " + (layers === 1 ? "one layer" : "up to " + layers + " layers")
            : pocket
              ? f.kind === "swivel"
                ? "Guide both flaps together"
                : f.kind === "twist"
                  ? "Turn around the central square"
                  : f.kind === "spread"
                    ? "Spread both pockets"
                    : f.kind === "tuck"
                      ? "Tip goes inside"
                      : "Flatten along both diagonals"
              : current.depth === 1
                ? "Flat sheet"
                : "Up to " + current.depth + " layers",
        W / 2,
        H - 28,
      );
    }
  }
  function pause() {
    cancelAnimationFrame(raf);
    raf = 0;
    play.textContent = position === frames.length ? "Replay" : "Play";
  }
  function tick(time) {
    const stepDuration = milliseconds(frames[Math.floor(position)]);
    position = Math.min(frames.length, position + Math.max(0, Math.min(100, time - last)) / stepDuration);
    last = time;
    paint();
    if (position < frames.length) raf = requestAnimationFrame(tick);
    else {
      pause();
      if (capture && recorder?.state === "recording") recorder.stop();
    }
  }
  function start() {
    preview = false;
    if (position >= frames.length) position = 0;
    play.textContent = "Pause";
    last = performance.now();
    raf = requestAnimationFrame(tick);
  }
  function seek(value) {
    if (capture) return;
    preview = false;
    position = Math.max(0, Math.min(frames.length, value));
    pause();
    paint();
  }
  play.onclick = () => (raf ? pause() : start());
  slider.oninput = () => seek(Number(slider.value));
  function advance(target) {
    if (capture) return;
    if (preview || target === position) return seek(target);
    pause();
    const from = position;
    const step = frames[Math.floor(Math.min(target, from))];
    const time = performance.now(),
      length = (step.turn ? 1750 : step.pocket ? 2750 : 1450) * Math.abs(target - from);
    play.textContent = "Pause";
    function walk(now) {
      const p = Math.max(0, Math.min(1, (now - time) / length));
      position = mix(from, target, p);
      paint();
      if (p < 1) raf = requestAnimationFrame(walk);
      else pause();
    }
    raf = requestAnimationFrame(walk);
  }
  back.onclick = () => advance(Math.max(0, Math.ceil(position) - 1));
  next.onclick = () => advance(preview ? 0 : Math.min(frames.length, Math.floor(position) + 1));
  const format =
    window.MediaRecorder &&
    canvas.captureStream &&
    ["video/webm;codecs=vp9", "video/webm", "video/mp4"].find((m) => MediaRecorder.isTypeSupported(m));
  save.hidden = !format;
  function release() {
    recorder?.stream.getTracks().forEach((track) => track.stop());
    recorder = null;
    capture = false;
    save.textContent = "Save video";
    play.disabled = slider.disabled = false;
    pause();
    paint();
  }
  save.onclick = () => {
    if (capture) {
      recorder.onstop = release;
      if (recorder.state !== "inactive") recorder.stop();
      return;
    }
    pause();
    let stream;
    try {
      stream = canvas.captureStream(30);
      recorder = new MediaRecorder(stream, { mimeType: format, videoBitsPerSecond: 4800000 });
      const chunks = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      recorder.onstop = () => {
        if (chunks.length) {
          const url = URL.createObjectURL(new Blob(chunks, { type: format }));
          const a = document.createElement("a");
          a.href = url;
          a.download =
            "fold-" + seed.replace(/[^a-z0-9_-]/gi, "-") + (format.includes("mp4") ? ".mp4" : ".webm");
          a.click();
          setTimeout(() => URL.revokeObjectURL(url), 60000);
        }
        release();
      };
      recorder.onerror = () => {
        recorder.onstop = release;
        $("status").textContent = "Could not record video in this browser.";
      };
      preview = false;
      capture = true;
      play.disabled = slider.disabled = true;
      save.textContent = "Cancel recording";
      position = 0;
      recorder.start();
      paint();
      start();
    } catch {
      stream?.getTracks().forEach((track) => track.stop());
      release();
      $("status").textContent = "Video export unavailable. You can still play the solution.";
    }
  };
  function set(data, key = "", message = "", proof = {}) {
    pause();
    if (recorder) {
      recorder.onstop = null;
      if (recorder.state !== "inactive") recorder.stop();
      release();
    }
    frames = timeline(data?.frames || [], proof);
    preview = proof.version === 12 || frames.some((frame) => frame.fold?.kind);
    colours = data?.colours;
    seed = key;
    slider.max = frames.length;
    position = 0;
    $("viewer").hidden = !frames.length;
    $("transport").hidden = !frames.length;
    $("simCount").textContent = "";
    $("simInstruction").textContent = message;
    play.textContent = "Play";
    paint();
  }
  return { set };
})();
