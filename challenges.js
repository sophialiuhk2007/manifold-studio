(() => {
  const $ = (id) => document.getElementById(id);
  const { catalogue, mean, build, place } = LayerPuzzle;
  let m,
    mask = 0,
    seed,
    key = "foldstudio-layer-puzzles",
    saved = [];
  try {
    saved = JSON.parse(localStorage.getItem(key)) || [];
  } catch {}
  function list() {
    $("saved").replaceChildren(new Option("Saved puzzles", ""), ...saved.map((s) => new Option(s, s)));
  }
  list();
  for (const [k, [title]] of Object.entries(catalogue)) $("kind").add(new Option(title, k));
  function draw(target) {
    const xy = target ? m.goal : m.net,
      svg = $(target ? "goal" : "net");
    const xs = xy.map((p) => p[0]),
      ys = xy.map((p) => p[1]),
      x = Math.min(...xs),
      y = Math.min(...ys),
      w = Math.max(...xs) - x,
      h = Math.max(...ys) - y;
    const scale = Math.max(w / 1.5, h) / 15;
    svg.setAttribute("viewBox", [x - scale, y - scale, w + 2 * scale, h + 2 * scale].join(" "));
    let art = "";
    const pts = (f) => f.map((n) => xy[n].slice(0, 2)).join(" ");
    for (const root of [false, true])
      m.faces.forEach((f, i) => {
        if (m.roots.includes(i) === root)
          art +=
            '<polygon points="' +
            pts(f) +
            '" stroke="#baa89c" stroke-width="' +
            0.04 * scale +
            '" fill="' +
            (root ? "#d4cdc0" : target ? "#f4bfd4" : "#fce1eb") +
            '"/>';
      });
    const labels = [];
    function badge([a, b], text, color) {
      labels.push(
        '<g transform="translate(' +
          a +
          " " +
          b +
          ')" fill="' +
          color +
          '"><circle r="' +
          scale * 0.47 +
          '" stroke="white" stroke-width="' +
          scale * 0.065 +
          '"/><text y="' +
          scale * 0.22 +
          '" text-anchor="middle" font-size="' +
          scale * 0.63 +
          '" font-family="system-ui" fill="white">' +
          text +
          "</text></g>",
      );
    }
    if (!target)
      for (const { a, b, bit } of m.buttons) {
        const on = mask & (1 << bit),
          color = on ? "#25558c" : "#795d6d";
        art +=
          '<polyline points="' +
          pts([a, b]) +
          '" stroke="' +
          color +
          '" stroke-width="' +
          scale * 0.112 +
          '" ' +
          (on ? "" : 'stroke-dasharray="' + 0.24 * scale + " " + 0.14 * scale + '"') +
          "/>";
        badge(mean([xy[a], xy[b]]), bit + 1, color);
      }
    m.pins.forEach((i, j) =>
      badge(mean(m.faces[i].map((n) => xy[n])), String.fromCharCode(65 + j), "#007557"),
    );
    svg.innerHTML = art + labels.join("");
  }
  function update(message = "") {
    draw(false);
    [...$("choices").children].forEach((b, i) =>
      b.setAttribute("aria-pressed", String(!!(mask & (1 << i)))),
    );
    $("result").textContent = message;
  }
  function start(value) {
    const k = value.split("-")[0];
    if (Object.hasOwn(catalogue, k)) $("kind").value = k;
    const kind = $("kind").value;
    seed = value.startsWith(kind + "-") ? value : kind + "-" + value;
    LayerPlayer.stop();
    $("film").hidden = true;
    $("seed").value = seed;
    m = build(kind, seed);
    mask = 0;
    $("status").textContent = "Layer puzzle · " + m.title;
    $("rule").textContent = m.rule;
    $("choices").replaceChildren(
      ...m.buttons.map(({ bit }) => {
        const b = document.createElement("button");
        b.className = "btn sm";
        b.textContent = bit + 1;
        b.onclick = () => {
          mask ^= 1 << bit;
          update();
        };
        return b;
      }),
    );
    $("proof").textContent =
      "Checked all " +
      m.count.toLocaleString() +
      " crease selections. " +
      m.consistent +
      " close geometrically. Only one matches the letters and fixed bases. This checks flat geometry. Follow the layer rule separately. The animation shows one path from the prepared paper.";
    draw(true);
    update();
  }
  function fresh() {
    start(
      $("kind").value +
        "-" +
        Array.from(
          crypto.getRandomValues(new Uint8Array(10)),
          (n) => "abcdefghijkmnpqrstuvwxyz2356789"[n % 31],
        ).join(""),
    );
  }
  $("fresh").onclick = $("kind").onchange = fresh;
  $("reuse").onclick = () => {
    const v = $("seed").value.trim();
    if (v) start(v);
  };
  $("seed").onkeydown = (e) => {
    if (e.key === "Enter") $("reuse").click();
  };
  $("keep").onclick = () => {
    saved = [seed, ...saved.filter((x) => x !== seed)];
    try {
      localStorage.setItem(key, JSON.stringify(saved));
      list();
      $("status").textContent = "Saved on this device";
    } catch {
      $("status").textContent = "Unable to save. Copy the seed to keep this puzzle.";
    }
  };
  $("saved").onchange = () => {
    if ($("saved").value) start($("saved").value);
  };
  $("check").onclick = () =>
    update(
      mask === m.answer
        ? "Correct. These creases match the target."
        : place(m, mask)
          ? "The paper closes, but the letters miss their targets."
          : "These creases cannot close flat. Try a different selection.",
    );
  $("reset").onclick = () => {
    mask = 0;
    update();
  };
  $("hint").onclick = () => {
    const n = m.buttons.find((e) => (mask ^ m.answer) & (1 << e.bit));
    update(
      n
        ? "Edge " + (n.bit + 1) + (n.folded < 0 ? " folds back." : " stays open.")
        : "All selected creases are correct.",
    );
  };
  $("show").onclick = () => {
    mask = m.answer;
    update("Showing the solution.");
    $("film").hidden = false;
    LayerPlayer.set(m, seed);
    $("film").scrollIntoView({ behavior: "smooth", block: "center" });
  };
  const initial = new URLSearchParams(location.hash.slice(1)).get("seed");
  if (initial) start(initial.slice(0, 96));
  else fresh();
})();
