const LayerPlayer = (() => {
  const $ = (id) => document.getElementById(id),
    canvas = $("movie"),
    ctx = canvas.getContext("2d"),
    W = canvas.width,
    H = canvas.height;
  const { paper, pc, pixels, rgba, depth, raster } = paperRaster(W, H);
  const { sin, cos, PI } = Math,
    slider = $("timeline"),
    play = $("play"),
    save = $("save");
  const ease = (t) => (1 - cos(PI * Math.min(1, Math.max(0, t)))) / 2;
  let m,
    seed,
    frame = 0,
    position = 0,
    recorder,
    sections;
  const clamp = (t) => Math.min(1, Math.max(0, t));
  function project(xy, t) {
    const tilt = 0.28 + (m.sink ? 1.08 : 0.09) * sin(PI * t),
      yaw = m.yaw * sin(PI * t);
    return xy.map(([x, y, z]) => {
      const X = x * cos(yaw) - z * sin(yaw),
        Z = x * sin(yaw) + z * cos(yaw);
      return [X, y * cos(tilt) - Z * sin(tilt), y * sin(tilt) + Z * cos(tilt)];
    });
  }
  function paint(p) {
    position = p;
    slider.value = p / sections;
    const n = Math.max(0, Math.min(sections - 1, Math.ceil(p) - 1)),
      u = ease((p - n - 0.17) / 0.66);
    const t = m.cuts[n] * (1 - u) + m.cuts[n + 1] * u;
    const pos = project(m.pose(t), t),
      xs = pos.map((p) => p[0]),
      ys = pos.map((p) => p[1]);
    const lo = Math.min(...xs),
      hi = Math.max(...xs),
      top = Math.min(...ys),
      bottom = Math.max(...ys);
    const scale = Math.min(760 / (hi - lo), 487 / (bottom - top), m.maxScale);
    const points = pos.map(([x, y, z]) => [
      450 + (x - (lo + hi) / 2) * scale,
      325 + (y - (top + bottom) / 2) * scale,
      z * scale,
    ]);
    const area = ([a, b, c]) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    depth.fill(-Infinity);
    rgba.fill(0);
    const approach = m.pose(t < 0.5 ? 0.0001 : 0.9999);
    if (t === 0 || t === 1) points.forEach((p, i) => (p[2] += approach[i][2] * 120));
    m.faces.forEach((f, i) => {
      const polygon = f.map((j) => points[j]),
        centre = LayerPuzzle.mean(polygon);
      const front = area(polygon) * area(f.map((j) => m.net[j])) > 0;
      // Evaluate the limiting side at closure at every vertex. A
      // deterministic tie break handles coincident zero-thickness plies.
      const bias = (m.parent[i] + 1) * 0.0006;
      const ink = front ? 0 : 3;
      for (let j = 0; j < f.length; j++)
        raster(
          [polygon[j], polygon[(j + 1) % f.length], centre],
          ink,
          bias,
          m.roots.includes(m.parent[i]) ? 0.58 : 0,
        );
    });
    pc.putImageData(pixels, 0, 0);
    ctx.fillStyle = "#f8f5ee";
    ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.shadowColor = "rgba(57,37,24,.18)";
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 5;
    ctx.drawImage(paper, 0, 0);
    ctx.restore();
    ctx.textAlign = "center";
    ctx.fillStyle = "#244667";
    ctx.font = "22px system-ui";
    ctx.fillText(m.title + "   ·   " + (n + 1) + " / " + sections, 450, 46);
    ctx.fillStyle = "#352e29";
    ctx.font = "26px Georgia,serif";
    if (m.kind === "lock" && t > 0.4) {
      // Side section through the overlap, with layer spacing exaggerated.
      const pts = m.pose(t);
      ctx.save();
      ctx.translate(450, 582);
      ctx.lineWidth = 5;
      ctx.lineJoin = "round";
      for (const [offset, colour] of [
        [0, "#bd3370"],
        [6, "#164e80"],
      ]) {
        const y = offset ? -25 : 15;
        ctx.strokeStyle = colour;
        ctx.beginPath();
        ctx.moveTo((pts[offset][0] - 3) * 49, y);
        ctx.lineTo((pts[offset + 1][0] - 3) * 49, y);
        ctx.lineTo((pts[offset + 1][0] - 3) * 49, offset ? 3 : -13);
        ctx.lineTo((pts[offset + 2][0] - 3) * 49, offset ? 3 : -13);
        ctx.stroke();
      }
      ctx.restore();
    }
    const caption = m.stages[p < 0.16 ? 0 : n + 1];
    ctx.fillText(caption, 450, 646, 840);
    slider.setAttribute("aria-valuetext", caption);
    $("prev").disabled = !!recorder || p <= 0;
    $("next").disabled = !!recorder || p >= sections;
  }
  function pause() {
    cancelAnimationFrame(frame);
    frame = 0;
    play.textContent = position >= sections ? "Replay" : "Play";
  }
  function finish() {
    const r = recorder;
    if (!r) return;
    recorder = null;
    if (r.state !== "inactive") r.stop();
    r.stream.getTracks().forEach((t) => t.stop());
    play.disabled = slider.disabled = false;
    save.textContent = "Save video";
  }
  function stop() {
    pause();
    if (recorder) {
      recorder.onstop = null;
      finish();
    }
  }
  function animate(end) {
    pause();
    const start = position,
      from = performance.now(),
      length = Math.max(650, Math.abs(end - start) * 3600);
    play.textContent = "Pause";
    function tick(now) {
      const fraction = clamp((now - from) / length);
      paint(start + (end - start) * fraction);
      if (fraction < 1) frame = requestAnimationFrame(tick);
      else {
        pause();
        finish();
        paint(end);
      }
    }
    frame = requestAnimationFrame(tick);
  }
  play.onclick = () => {
    if (frame) return pause();
    if (position >= sections) paint(0);
    animate(sections);
  };
  $("prev").onclick = () => animate(Math.max(0, Math.ceil(position) - 1));
  $("next").onclick = () => animate(Math.min(sections, Math.floor(position) + 1));
  slider.oninput = () => {
    pause();
    paint(Number(slider.value) * sections);
  };
  const type =
    window.MediaRecorder &&
    canvas.captureStream &&
    ["video/mp4", "video/webm"].find((t) => MediaRecorder.isTypeSupported(t));
  save.hidden = !type;
  save.onclick = () => {
    if (recorder) {
      stop();
      paint(position);
      return;
    }
    pause();
    paint(0);
    const stream = canvas.captureStream(30),
      chunks = [],
      file = seed.replace(/[^a-z0-9_-]/gi, "-");
    try {
      recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 4200000 });
      recorder.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      recorder.onstop = () => {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(new Blob(chunks, { type }));
        a.download = file + (type === "video/mp4" ? ".mp4" : ".webm");
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 60000);
      };
      recorder.onerror = () => {
        stop();
        $("status").textContent = "Video recording stopped unexpectedly.";
      };
      recorder.start();
      play.disabled = slider.disabled = true;
      save.textContent = "Cancel recording";
      animate(sections);
    } catch {
      stream.getTracks().forEach((t) => t.stop());
      stop();
      $("status").textContent = "Recording unavailable in this browser.";
    }
  };
  function set(model, key) {
    stop();
    m = model;
    seed = key;
    sections = m.cuts.length - 1;
    $("filmTitle").textContent = m.title;
    play.textContent = "Play";
    // Keep an edge-on pose from zooming into the folds.
    m.maxScale = Infinity;
    for (let i = 0; i <= 40; i++) {
      const pts = project(m.pose(i / 40), i / 40),
        xs = pts.map((p) => p[0]),
        ys = pts.map((p) => p[1]);
      m.maxScale = Math.min(
        m.maxScale,
        970 / (Math.max(...xs) - Math.min(...xs)),
        645 / (Math.max(...ys) - Math.min(...ys)),
      );
    }
    paint(0);
  }
  return { set, stop };
})();
