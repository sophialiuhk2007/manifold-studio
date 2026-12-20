// The reference set only filters out existing designs.
(() => {
  const size = Sheet.SIZE;
  const corners = ["NW", "NE", "SE", "SW"];
  const storagePrefix = "foldstudio-v1-design-";

  let grid = Array.from({ length: size }, () => Array(size).fill("."));
  let certificate = {};

  let busy = false;

  const $ = (selector) => document.querySelector(selector);
  const board = $("#board");
  const notation = $("#notation");
  const certificateBox = $("#certificate");
  const status = $("#status");
  const blackCount = $("#blackCount");
  const whiteCount = $("#whiteCount");
  const foldStatus = $("#foldStatus");
  const generateBtn = $("#generateBtn");
  const cells = Sheet.build(board);

  let corpusDesigns = [];
  function colorAreaCounts(source) {
    return Sheet.areaCounts(source);
  }

  function serializeGrid(source) {
    return source.map((row) => row.map((cell) => cell.padEnd(3, " ")).join(" ")).join("\n");
  }

  function parseGridText(text) {
    return text
      .trimEnd()
      .split(/\n/)
      .map((row) => row.trim().split(/\s+/));
  }

  /* ── library sampling (symmetries of the 9×9 square) ───────── */
  const corpusTransforms = [
    {
      name: "identity",
      mapCell: (row, col) => [row, col],
      mapCorner: { NW: "NW", NE: "NE", SE: "SE", SW: "SW" },
    },
    {
      name: "rotate 90",
      mapCell: (row, col) => [col, size - 1 - row],
      mapCorner: { NW: "NE", NE: "SE", SE: "SW", SW: "NW" },
    },
    {
      name: "rotate 180",
      mapCell: (row, col) => [size - 1 - row, size - 1 - col],
      mapCorner: { NW: "SE", NE: "SW", SE: "NW", SW: "NE" },
    },
    {
      name: "rotate 270",
      mapCell: (row, col) => [size - 1 - col, row],
      mapCorner: { NW: "SW", NE: "NW", SE: "NE", SW: "SE" },
    },
    {
      name: "mirror left-right",
      mapCell: (row, col) => [row, size - 1 - col],
      mapCorner: { NW: "NE", NE: "NW", SE: "SW", SW: "SE" },
    },
    {
      name: "mirror top-bottom",
      mapCell: (row, col) => [size - 1 - row, col],
      mapCorner: { NW: "SW", NE: "SE", SE: "NE", SW: "NW" },
    },
    {
      name: "transpose",
      mapCell: (row, col) => [col, row],
      mapCorner: { NW: "NW", NE: "SW", SE: "SE", SW: "NE" },
    },
    {
      name: "anti-transpose",
      mapCell: (row, col) => [size - 1 - col, size - 1 - row],
      mapCorner: { NW: "SE", NE: "NE", SE: "NW", SW: "SW" },
    },
  ];

  function transformToken(token, transform) {
    const match = token.match(/^(x|w|wb)(NW|NE|SE|SW)$/);
    if (!match) return token;
    return `${match[1]}${transform.mapCorner[match[2]]}`;
  }

  function transformGrid(source, transform) {
    const next = Array.from({ length: size }, () => Array(size).fill("."));
    for (let row = 0; row < size; row += 1) {
      for (let col = 0; col < size; col += 1) {
        const [nextRow, nextCol] = transform.mapCell(row, col);
        next[nextRow][nextCol] = transformToken(source[row][col], transform);
      }
    }
    return next;
  }

  async function loadCorpusDesigns() {
    if (corpusDesigns.length) return corpusDesigns;
    const response = await fetch("data/library.json", { cache: "no-cache" });
    if (!response.ok) throw new Error("Could not load data/library.json.");
    const data = await response.json();
    const loaded = Object.entries(data.designs || {}).map(([id, text]) => {
      const parsed = parseGridText(text);
      const counts = colorAreaCounts(parsed);
      return {
        id,
        seed: data.solutions[id].seed,
        grid: parsed,
        black: counts.black,
        white: counts.white,
        validArea:
          parsed.length === size &&
          parsed.every((row) => row.length === size) &&
          counts.black === 16 &&
          counts.white === 16,
        hasHalfCells: parsed.flat().some((token) => /^(x|w|wb)(NW|NE|SE|SW)$/.test(token)),
      };
    });
    corpusDesigns = loaded.filter((entry) => entry.validArea);
    return corpusDesigns;
  }

  function renderBoard() {
    Sheet.paint(cells, grid);
  }

  let flashTimer = 0;
  function setStatus(message) {
    status.textContent = message;
    status.classList.add("flash");
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => status.classList.remove("flash"), 1400);
  }

  function setFoldStatus(text) {
    const kind =
      { valid: "pass", "known valid": "known", failed: "fail", generating: "busy", "checking...": "busy" }[
        text
      ] || "";
    foldStatus.textContent = text;
    foldStatus.className = `v ${kind}`.trim();
  }

  function setAreaCounts(counts) {
    for (const [el, value] of [
      [blackCount, counts.black],
      [whiteCount, counts.white],
    ]) {
      el.textContent = `${Sheet.formatCount(value)} / 16`;
      el.className = `v ${value === 16 ? "pass" : "fail"}`;
    }
  }

  const libraryVariants = [];
  const levels = ["beginner", "intermediate", "advanced", "expert", "master", "extreme"];
  const freshLevels = [...levels, "classic", "gentle"];
  const descriptions = {
    beginner: "Use straight folds and simple corners. Fold a whole stack over or underneath.",
    intermediate:
      "Work across stacked layers on both diagonals. A simple corner is a single triangular layer.",
    advanced:
      "Move one connected flap while other layers stay put. Whole-stack folds cannot solve the sheet.",
    expert: "Solve a marked pocket or swivel fold.",
    master: "Spread two pockets together on a single moving edge.",
    extreme: "Solve linked pockets or a square twist.",
    classic: "Replay an earlier Classic sheet.",
    gentle: "Replay an earlier Gentle sheet.",
  };
  const focuses = {
    expert: { swivel: "Swivel fold" },
    extreme: { twist: "Square twist" },
    intermediate: {
      pleat: "Z-fold",
      offset: "Offset pleat",
      accordion: "Accordion",
      gate: "Gate fold",
      blintz: "Blintz fold",
    },
    advanced: {
      single: "Single-layer flap",
      packet: "Connected layers",
      diagonal: "Partial diagonal",
      crease: "Pre-crease and refold",
    },
  };

  function findPuzzle(args) {
    if (typeof Worker === "undefined") return TriangleSolver.draw(...args);
    return new Promise((resolve, reject) => {
      let worker;
      const fallback = () => {
        worker?.terminate();
        try {
          resolve(TriangleSolver.draw(...args));
        } catch (e) {
          reject(e);
        }
      };
      try {
        worker = new Worker("triangleSolver.js");
        worker.onmessage = ({ data }) => {
          worker.terminate();
          if (data.error) reject(Error(data.error));
          else resolve(data.result);
        };
        worker.onerror = (e) => {
          e.preventDefault();
          fallback();
        };
        worker.postMessage(args);
      } catch {
        fallback();
      }
    });
  }
  const picker = $("#solutionType");
  function challenge(q) {
    $("#checkpoint").hidden = !q;
    if (!q) return;
    function shape(id, color) {
      const n = id - 1,
        x = (n >> 2) % 9,
        y = Math.floor(n / 36),
        e = n % 4;
      const p = [
        [x, y],
        [x + 1, y],
        [x + 1, y + 1],
        [x, y + 1],
      ];
      return (
        '<polygon fill="' +
        color +
        '" points="' +
        [p[e], p[(e + 1) % 4], [x + 0.5, y + 0.5]].join(" ") +
        '"/>'
      );
    }
    let art = "";
    for (let i = 0; i <= 9; i++)
      art += '<path stroke="#c4baad" stroke-width=".022" d="M0 ' + i + "H9 M" + i + ' 0V9"/>';
    function line(a, b, color, width = 0.065) {
      art += '<path stroke="' + color + '" stroke-width="' + width + '" d="M' + a + "L" + b + '"/>';
    }
    const setup = [];
    for (const f of q.setup) {
      if (f.kind === "tuck") {
        for (const end of q.tuck.ends) line(q.tuck.pivot, end, "#b03870");
        setup.push(
          "Use the pink lines and the folded edge. The two tips must end up between the original skins with their printed sides facing each other.",
        );
      } else {
        const x = f.axis === "x",
          v = f.line;
        line(x ? [v, 0] : [0, v], x ? [v, 9] : [9, v], "#95724c", 0.09);
        const edge = (x ? ["left", "right"] : ["top", "bottom"])[+(f.side === "max")];
        setup.push("Fold the " + edge + " edge underneath on the tan line.");
      }
    }
    art += shape(q.upper, "#05835f") + shape(q.lower, "#ee942e");
    for (const l of q.lines) line(l.a, l.b, "#25558c");
    for (const p of q.junctions)
      art += '<circle fill="#25558c" cx="' + p[0] + '" cy="' + p[1] + '" r=".12"/>';
    $("#creaseMap").innerHTML = art;
    $("#setup").textContent = setup.join(" ") || "Begin with the sheet flat, printed side up.";
    $("#requirement").textContent = q.name;
    $("#why").textContent =
      "At every blue dot, the solver checked every subset of hinges. Only the unchanged and fully changed arrangements can lie flat. The marked pair forces the change along all " +
      q.lines.length +
      " segments. This verifies the fold geometry between flat stops. The colours alone may allow easier solutions.";
  }
  function guide(proof) {
    const { level, verifiedLevel, checkpoint: q } = proof;
    const badge = $("#methodBadge");
    badge.textContent = q ? "Verified with marks" : verifiedLevel ? "Verified level" : "Solution checked";
    badge.className = "badge " + (verifiedLevel ? "proof" : "area");
    $("#methodNote").textContent = q
      ? q.name + " · Complete the marked checkpoint first, then finish the black and white square."
      : descriptions[level];
    const n = proof.sequence.length + " moves. ";
    if (q)
      return (
        n + "The level depends on the marked checkpoint. Whole-stack folds alone also fail the colour test."
      );
    if (!verifiedLevel) return n + "The solution replays successfully. Easier solutions may exist.";
    return (
      n +
      {
        beginner: "Uses straight folds and simple corners.",
        intermediate: "Straight folds and simple corners alone cannot solve this sheet.",
        advanced: "At least one move must separate layers.",
      }[level]
    );
  }
  let method = "advanced";
  const seedBox = $("#seedInput");
  const controls = ".method,#generateBtn,#reuse,#solutionType,#seedInput";
  function randomSeed() {
    const bytes = new Uint8Array(12);
    if (globalThis.crypto?.getRandomValues) crypto.getRandomValues(bytes);
    else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
    return Array.from(bytes, (n) => "abcdefghijkmnpqrstuvwxyz2356789"[n % 31]).join("");
  }
  const variants = (g) => corpusTransforms.map((t) => transformGrid(g, t).flat());
  const keyFor = (g) => {
    const inverse = (t) =>
      t === "."
        ? t
        : t.startsWith("wb")
          ? "wb" + corners[(corners.indexOf(t.slice(2)) + 2) % 4]
          : { X: "W", W: "X", x: "w", w: "x" }[t[0]] + t.slice(1);
    return variants(g)
      .flatMap((v) => [v.join(""), v.map(inverse).join("")])
      .sort()[0];
  };
  // Persist a short list of symmetry-independent keys. History affects only
  // seed selection, so an explicit replay always takes the same search path.
  const recentKey = "foldstudio-v1-recent-folds";
  let recent = [];
  try {
    const stored = JSON.parse(localStorage.getItem(recentKey));
    if (Array.isArray(stored)) recent = stored.slice(-200);
  } catch {}
  function remember(g) {
    recent = [...recent.slice(-199), keyFor(g)];
    try {
      localStorage.setItem(recentKey, JSON.stringify(recent));
    } catch {}
  }
  function selectMethod(next) {
    const active = next === "classic" ? "expert" : next === "gentle" ? "advanced" : next;
    method = next;
    document.querySelectorAll(".method").forEach((button) => {
      const selected = button.dataset.method === active;
      button.setAttribute("aria-checked", String(selected));
      button.tabIndex = selected ? 0 : -1;
    });
    $("#methodBadge").className = "badge proof";
    $("#methodBadge").textContent = "New folds";
    $("#methodNote").textContent = descriptions[method];
  }
  async function prepare() {
    const library = await loadCorpusDesigns();
    if (!library.length) throw Error("Could not read the puzzle library.");
    if (!libraryVariants.length) for (const { grid } of library) libraryVariants.push(...variants(grid));
  }
  function display({ grid: next, certificate: proof }) {
    const list = TriangleSolver.solutions(proof, next);
    picker.replaceChildren(...list.map(({ label }, i) => new Option(label, i)));
    $("#solutionRow").hidden = list.length < 2;
    const wanted = proof.seed === seed ? params.get("solution") : null;
    picker.selectedIndex = Math.max(
      0,
      list.findIndex((o) => o.label === wanted),
    );
    picker.onchange = () => showSolution(next, list[picker.selectedIndex].proof);
    picker.onchange();
    remember(next);
  }
  function showSolution(next, proof) {
    challenge(proof.checkpoint);
    const movie = TriangleSolver.replay(proof.sequence, next);
    grid = next;
    renderBoard();
    const counts = colorAreaCounts(grid);
    notation.value = serializeGrid(grid);
    setAreaCounts(counts);
    certificate = {
      ...proof,
      checks: { ...proof.checks, blackArea: counts.black, whiteArea: counts.white },
      notation: notation.value,
    };
    certificateBox.value = JSON.stringify(certificate, null, 2);
    seedBox.value = proof.seed;
    if (proof.techniques) certificateBox.closest("details").open = false;
    if (proof.version === 10) {
      $("#methodBadge").textContent = "Earlier seed";
      $("#methodNote").textContent =
        "Replaying the earlier full-crease model. Choose Generate for a new layered puzzle.";
    } else selectMethod(method);
    certificateBox.scrollTop = notation.scrollTop = 0;
    $("#validateFoldBtn").disabled = !proof.exactFoldValidated;
    $("#validateFoldBtn").title = proof.exactFoldValidated
      ? "Replay the folds against this sheet"
      : "No exact sequence in this mode";
    FoldMovie.set(movie, proof.seed, "", proof);
    setFoldStatus("valid");
    $("#profile").textContent =
      proof.version === 12
        ? guide(proof)
        : proof.techniques
          ? proof.sequence.length +
            " moves in the walkthrough. Folding every layer together along grid lines and diagonals cannot solve this sheet."
          : proof.sequence.length +
            " folds · " +
            proof.diagonalFolds +
            " diagonal · " +
            proof.checks.halfOrSplitCells +
            " half or split squares";
    setStatus("Solution checked · " + proof.seed);
    if (proof.version === 11) {
      $("#methodBadge").textContent = "Earlier seed";
      $("#methodNote").textContent =
        "Replaying a saved layered solution. Its original difficulty was an estimate.";
    }
  }
  async function run({ reuse = false, previous = false } = {}) {
    if (busy) return;
    if (!reuse && (method === "gentle" || method === "classic"))
      selectMethod(method === "classic" ? "expert" : "advanced");
    const requested = seedBox.value.trim();
    if (reuse && !requested) {
      setStatus("Enter a seed or choose Generate.");
      return;
    }
    if (reuse) {
      const level = requested.split("-")[0];
      if (freshLevels.includes(level)) selectMethod(level);
    }
    busy = true;
    $("#saveSlotBtn").disabled = $("#downloadBtn").disabled = true;
    document.querySelectorAll(controls).forEach((el) => (el.disabled = true));
    setStatus("Preparing puzzle…");
    try {
      await new Promise((resolve) => requestAnimationFrame(resolve));
      await prepare();
      const choices = Object.keys(focuses[method] || {});
      for (let i = 0; i < 20; i++) {
        // Preserve already issued automatic seeds and old saved-slot URLs.
        const legacy =
          reuse &&
          ((previous === 10 && ["classic", "expert", "gentle"].includes(method)) ||
            (certificate.version === 10 &&
              certificate.seed === requested &&
              certificate.level === method) ||
            /^(classic|gentle|expert)-[abcdefghijkmnpqrstuvwxyz2356789]{12}$/.test(requested));
        const old =
          reuse &&
          (previous === 11 ||
            method === "gentle" ||
            method === "classic" ||
            /^expert-pocket-/.test(requested) ||
            (certificate.version === 11 && certificate.seed === requested && certificate.level === method));
        const code = requested.split("-");
        const focus =
          reuse && code[1] === "folds"
            ? Object.hasOwn(focuses[method] || {}, code[2])
              ? code[2]
              : "auto"
            : reuse
              ? "auto"
              : choices.length && i < 3 && Math.random() < 0.38
                ? choices[Math.floor(Math.random() * choices.length)]
                : "auto";
        const seed = reuse ? requested : method + "-folds-" + focus + "-" + randomSeed();
        const version = legacy ? 10 : old ? 11 : 12;
        // The bundled seeds were drawn before the new library existed.
        // Recreate those exact sheets, then check their stored notation.
        const included = reuse && corpusDesigns.find((entry) => entry.seed === seed);
        const result = await findPuzzle([seed, method, included ? [] : libraryVariants, version, focus]);
        if (included && JSON.stringify(result?.grid) !== JSON.stringify(included.grid))
          throw Error("This seed no longer matches the library sheet.");
        if (!result) {
          if (reuse) throw Error("No suitable sequence for this seed. Try Generate.");
          continue;
        }
        if (!reuse && (!result.certificate.verifiedLevel || recent.includes(keyFor(result.grid)))) continue;
        display(result);
        return;
      }
      throw Error("No new puzzle found. Try Generate again.");
    } catch (e) {
      if (certificate.notation) {
        selectMethod(certificate.level);
        if (certificate.version === 12) guide(certificate);
      }
      setStatus(e.message);
    } finally {
      busy = false;
      $("#saveSlotBtn").disabled = $("#downloadBtn").disabled = !certificate.notation;
      document.querySelectorAll(controls).forEach((el) => (el.disabled = false));
    }
  }
  function validateFold() {
    try {
      const proof = JSON.parse(certificateBox.value);
      if (proof.seed !== certificate.seed || proof.level !== certificate.level)
        throw Error("The seed or level differs from the current puzzle.");
      if (proof.notation !== notation.value) throw Error("Certificate notation differs from the sheet.");
      if (proof.simulationType === "triangle") {
        if (!freshLevels.includes(method)) throw Error("Select a generated puzzle.");
        const movie = TriangleSolver.replay(proof.sequence, grid);
        if (
          certificate.checkpoint &&
          JSON.stringify(TriangleSolver.checkpoint(movie)) !== JSON.stringify(certificate.checkpoint)
        )
          throw Error("This solution misses the marked checkpoint.");
        if (JSON.stringify(proof.sequence) !== JSON.stringify(certificate.sequence)) {
          delete certificate.focus;
          delete certificate.preparation;
          certificate.solution = "Custom sequence";
          certificate.techniques = proof.sequence.map((f) => f.kind || f.axis);
          certificate.checks.peakLayers = Math.max(...movie.frames.map((s) => s.depth));
          certificate.diagonalFolds = proof.sequence.filter((f) => f.axis.startsWith("diag")).length;
          picker.selectedIndex = -1;
        }
        FoldMovie.set(movie, proof.seed, "", certificate);
      } else throw Error("No exact fold sequence for this sheet.");
      certificate = { ...certificate, sequence: proof.sequence, exactFoldValidated: true };
      certificateBox.value = JSON.stringify(certificate, null, 2);
      setFoldStatus("valid");
      setStatus("Both faces checked");
    } catch (e) {
      setFoldStatus("failed");
      setStatus(e.message);
    }
  }
  function saveToSlot() {
    const slot = Number.parseInt($("#slotNumber").value, 10);
    if (!Number.isInteger(slot) || slot < 1 || slot > 100) {
      setStatus("Use a save slot from 1 to 100.");
      return;
    }
    const key = `${storagePrefix}${slot}`;
    const replaced = Boolean(localStorage.getItem(key));
    if (replaced && !window.confirm("Replace saved puzzle " + slot + "?")) return;
    localStorage.setItem(key, serializeGrid(grid));
    if (certificate.simulationType === "triangle") {
      localStorage.setItem(
        key + "-solution",
        JSON.stringify({
          notation: serializeGrid(grid),
          seed: certificate.seed,
          level: certificate.level,
          version: certificate.version,
          solution: certificate.solution,
        }),
      );
    } else localStorage.removeItem(key + "-solution");
    setStatus(`Saved puzzle ${slot}${replaced ? ", replacing the design that was there" : ""}`);
  }

  function downloadCertificate() {
    const blob = new Blob([JSON.stringify(certificate, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `manifold-candidate-${certificate.seed || "generated"}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  async function copyNotation() {
    try {
      await navigator.clipboard.writeText(notation.value);
    } catch (error) {
      notation.focus();
      notation.select();
      document.execCommand("copy");
    }
    setStatus("Copied notation");
  }

  /* ── wiring ────────────────────────────────────────────────── */
  document.querySelectorAll(".method").forEach((button) => {
    button.addEventListener("click", () => {
      selectMethod(button.dataset.method);
      run();
    });
  });
  $(".methods").addEventListener("keydown", (event) => {
    const order = [...document.querySelectorAll(".method")];
    const index = order.findIndex((button) => button.getAttribute("aria-checked") === "true");
    const delta = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (!delta) return;
    event.preventDefault();
    const next = order[(index + delta + order.length) % order.length];
    next.focus();
    selectMethod(next.dataset.method);
    run();
  });

  generateBtn.onclick = () => run();
  $("#reuse").onclick = () => run({ reuse: true });
  seedBox.onfocus = () => seedBox.select();
  seedBox.onkeydown = (e) => {
    if (e.key === "Enter") run({ reuse: true });
  };
  $("#copyBtn").onclick = copyNotation;
  $("#downloadBtn").onclick = downloadCertificate;
  $("#saveSlotBtn").onclick = saveToSlot;
  $("#validateFoldBtn").onclick = validateFold;
  const params = new URLSearchParams(location.hash.slice(1));
  const level = params.get("level"),
    seed = params.get("seed");
  selectMethod(freshLevels.includes(level) ? level : "advanced");
  seedBox.value = (seed || "").slice(0, 96);
  run({ reuse: Boolean(seedBox.value), previous: Number(params.get("version")) });
})();
