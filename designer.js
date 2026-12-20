/* designer.js: the Manifold Studio puzzle designer.
   Paint a 9×9 sheet, keep up to 100 designs in this browser (localStorage,
   keys "foldstudio-v1-design-<n>"), and move designs in and out as notation or JSON. */
(() => {
  const size = Sheet.SIZE;
  const emptyGrid = Array.from({ length: size }, () => Array(size).fill("."));

  const samples = {},
    sampleSolutions = {};
  const sampleSlots = [1, 25, 73];

  const storagePrefix = "foldstudio-v1-design-";
  // set once the designs in data/library.json have been copied into empty slots
  const libraryFlag = "foldstudio-v1-library-seeded";
  const extensionFlag = "foldstudio-v1-library-100";
  const triangleTools = new Set(["w", "x", "wb"]);
  const toolNames = {
    ".": "blank",
    W: "white square",
    X: "black square",
    w: "white half",
    x: "black half",
    wb: "split square",
  };
  const cornerNames = { NW: "top-left", NE: "top-right", SE: "bottom-right", SW: "bottom-left" };

  let grid = cloneGrid(emptyGrid);
  let activeTool = ".";
  let activeCorner = "NW";
  let selected = { row: 0, col: 0 };
  let isPainting = false;
  let lastPaint = null;
  let ghostCell = null;
  let history = [serializeGrid(grid)];
  let historyIndex = 0;
  let activeSlot = 1;

  const $ = (selector) => document.querySelector(selector);
  const board = $("#board");
  const notation = $("#notation");
  const status = $("#status");
  const slotNumber = $("#slotNumber");
  const slotStatus = $("#slotStatus");
  const slotGrid = $("#slotGrid");
  const cells = Sheet.build(board, { interactive: true });

  /* ── grid text ─────────────────────────────────────────────── */
  function cloneGrid(source) {
    return source.map((row) => [...row]);
  }

  function normalizeToken(token) {
    const clean = token.trim();
    if ([".", "W", "X"].includes(clean)) return clean;
    if (/^[wx](NW|NE|SE|SW)$/i.test(clean)) return clean[0].toLowerCase() + clean.slice(1).toUpperCase();
    if (/^wb(NW|NE|SE|SW)$/i.test(clean)) return "wb" + clean.slice(2).toUpperCase();
    if (["w", "x"].includes(clean)) return clean + activeCorner;
    if (clean.toLowerCase() === "wb") return clean.toLowerCase() + activeCorner;
    return ".";
  }

  function serializeGrid(source) {
    return source.map((row) => row.map((cell) => cell.padEnd(3, " ")).join(" ")).join("\n");
  }

  function parseGrid(text) {
    const rows = text
      .trim()
      .split(/\n+/)
      .map((line) => line.trim().split(/\s+/).map(normalizeToken));
    if (rows.length !== size || rows.some((row) => row.length !== size)) {
      throw new Error("Notation must contain 9 rows with 9 cells each.");
    }
    return rows;
  }

  /* ── history ───────────────────────────────────────────────── */
  function pushHistory() {
    const current = serializeGrid(grid);
    if (current === history[historyIndex]) return;
    history = history.slice(0, historyIndex + 1);
    history.push(current);
    historyIndex = history.length - 1;
    updateHistoryButtons();
  }

  function restoreFromHistory(index) {
    historyIndex = index;
    grid = parseGrid(history[historyIndex]);
    render();
    updateStatus(`Restored step ${historyIndex + 1}`);
  }

  function updateHistoryButtons() {
    $("#undoBtn").disabled = historyIndex === 0;
    $("#redoBtn").disabled = historyIndex === history.length - 1;
  }

  /* ── painting ──────────────────────────────────────────────── */
  function valueForPaint(corner = activeCorner) {
    return triangleTools.has(activeTool) ? activeTool + corner : activeTool;
  }

  function cornerFromPointer(event, cell) {
    const rect = cell.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width;
    const y = (event.clientY - rect.top) / rect.height;
    if (x < 0.5 && y < 0.5) return "NW";
    if (x >= 0.5 && y < 0.5) return "NE";
    if (x >= 0.5 && y >= 0.5) return "SE";
    return "SW";
  }

  function paintCell(row, col, shouldSave = true) {
    const next = valueForPaint();
    selected = { row, col };
    if (grid[row][col] === next) {
      renderBoard();
      return;
    }
    grid[row][col] = next;
    render();
    if (shouldSave) pushHistory();
  }

  function moveSelection(rowDelta, colDelta) {
    selected = {
      row: Math.max(0, Math.min(size - 1, selected.row + rowDelta)),
      col: Math.max(0, Math.min(size - 1, selected.col + colDelta)),
    };
    renderBoard();
  }

  function advanceSelection() {
    if (selected.col < size - 1) selected = { row: selected.row, col: selected.col + 1 };
    else if (selected.row < size - 1) selected = { row: selected.row + 1, col: 0 };
    renderBoard();
  }

  function cellAt(x, y) {
    const hit = document.elementFromPoint(x, y)?.closest?.(".cell");
    return hit && board.contains(hit) ? hit : null;
  }

  function showGhost(cell, event) {
    if (ghostCell && ghostCell !== cell) clearGhost();
    if (!cell) return;
    const value = valueForPaint(
      triangleTools.has(activeTool) ? cornerFromPointer(event, cell) : activeCorner,
    );
    cell.style.setProperty("--ghost", Sheet.tokenBackground(value));
    cell.dataset.ghost = value;
    ghostCell = cell;
  }

  function clearGhost() {
    if (!ghostCell) return;
    delete ghostCell.dataset.ghost;
    ghostCell.style.removeProperty("--ghost");
    ghostCell = null;
  }

  /* ── rendering ─────────────────────────────────────────────── */
  function renderBoard() {
    Sheet.paint(cells, grid, selected);
  }

  function renderNotation() {
    notation.value = serializeGrid(grid);
  }

  function renderMeters() {
    const counts = colorAreaCounts();
    for (const [kind, value] of Object.entries(counts)) {
      const meter = $(`#${kind}Meter`);
      $(`#${kind}Val`).textContent = formatCount(value);
      meter.querySelector(".m-bar i").style.width = `${Math.min(100, (value / 16) * 100)}%`;
      meter.classList.toggle("exact", value === 16);
      meter.classList.toggle("over", value > 16);
    }
  }

  function render() {
    renderBoard();
    renderNotation();
    renderMeters();
    showSource();
    updateHistoryButtons();
  }

  let flashTimer = 0;
  function updateStatus(message) {
    status.textContent = message;
    status.classList.add("flash");
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => status.classList.remove("flash"), 1400);
  }

  /* ── saved slots ───────────────────────────────────────────── */
  function storageKey(slot) {
    return `${storagePrefix}${slot}`;
  }

  function validSlot(value) {
    const slot = Number.parseInt(value, 10);
    if (!Number.isInteger(slot) || slot < 1 || slot > 100) return null;
    return slot;
  }

  function savedSlots() {
    const slots = [];
    for (let slot = 1; slot <= 100; slot += 1) {
      if (localStorage.getItem(storageKey(slot))) slots.push(slot);
    }
    return slots;
  }

  // Only link a solution when the displayed sheet matches the original.
  function showSource() {
    const link = $("#sourceSolution");
    let saved;
    try {
      saved = JSON.parse(localStorage.getItem(storageKey(activeSlot) + "-solution"));
    } catch {
      /* Ignore missing or unreadable metadata from other versions. */
    }
    const original = samples[activeSlot];
    $("#loadOriginalBtn").hidden = !original || localStorage.getItem(storageKey(activeSlot)) === original;
    const current = serializeGrid(grid);
    if (current === original && saved?.notation !== current) saved = sampleSolutions[activeSlot];
    if (saved?.notation === current && saved.seed && saved.level) {
      link.hidden = false;
      link.removeAttribute("target");
      link.href =
        "generator.html#" +
        new URLSearchParams({
          seed: saved.seed,
          level: saved.level,
          version: saved.version || 10,
          solution: saved.solution || "",
        });
      link.textContent = saved.level[0].toUpperCase() + saved.level.slice(1) + " · Play 3D solution →";
      return;
    }
    link.hidden = true;
    link.removeAttribute("href");
  }

  async function seedLibrary() {
    try {
      const response = await fetch("data/library.json", { cache: "no-cache" });
      if (!response.ok) return;
      const data = await response.json();
      const firstVisit = !localStorage.getItem(libraryFlag);
      // Upgrade the old 88-puzzle collection once. Existing user designs
      // and intentional deletions in the earlier slots stay untouched.
      const extend = !localStorage.getItem(extensionFlag);
      let added = 0;
      for (const [slotText, design] of Object.entries(data.designs || {})) {
        const slot = validSlot(slotText);
        if (!slot || typeof design !== "string") continue;
        samples[slot] = serializeGrid(parseGrid(design));
        sampleSolutions[slot] = { ...data.solutions[slot], notation: samples[slot] };
        if ((firstVisit || (extend && slot > 88)) && localStorage.getItem(storageKey(slot)) === null) {
          localStorage.setItem(storageKey(slot), design);
          localStorage.setItem(storageKey(slot) + "-solution", JSON.stringify(sampleSolutions[slot]));
          added++;
        }
      }
      if (extend) localStorage.setItem(extensionFlag, "1");
      if (firstVisit) localStorage.setItem(libraryFlag, new Date().toISOString());
      renderSlotGrid();
      if (added) updateStatus(`Added ${added} designs from the library to empty slots`);
      for (const slot of sampleSlots) $("#sample" + slot + "Btn").disabled = !samples[slot];
      showSource();
    } catch {
      // The local editor also works offline.
    }
  }

  function renderSlotGrid() {
    const saved = new Set(savedSlots());
    slotGrid.innerHTML = "";
    const thumbs = [];
    for (let slot = 1; slot <= 100; slot += 1) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "slot";
      button.dataset.slot = String(slot);
      button.title = saved.has(slot) ? `Load saved puzzle ${slot}` : `Select puzzle ${slot}`;
      button.classList.toggle("saved", saved.has(slot));
      button.classList.toggle("active", slot === activeSlot);
      if (saved.has(slot)) {
        const canvas = document.createElement("canvas");
        canvas.setAttribute("aria-hidden", "true");
        button.appendChild(canvas);
        thumbs.push([canvas, slot]);
      }
      const label = document.createElement("span");
      label.textContent = String(slot);
      button.appendChild(label);
      slotGrid.appendChild(button);
    }
    for (const [canvas, slot] of thumbs) {
      try {
        Sheet.thumb(canvas, parseGrid(localStorage.getItem(storageKey(slot))));
      } catch (error) {
        // a slot with unreadable notation keeps its number only
      }
    }
    slotStatus.textContent = `${saved.size} saved`;
  }

  function setActiveSlot(slot) {
    activeSlot = slot;
    slotNumber.value = String(slot);
    showSource();
    slotGrid.querySelectorAll(".slot").forEach((button) => {
      button.classList.toggle("active", Number(button.dataset.slot) === slot);
    });
  }

  function currentSlot() {
    return validSlot(slotNumber.value);
  }

  function saveSlot(slot) {
    if (!slot) {
      updateStatus("Use a puzzle number from 1 to 100.");
      return;
    }
    const counts = colorAreaCounts();
    if (counts.black !== 16 || counts.white !== 16) {
      updateStatus(
        `Save blocked: black ${formatCount(counts.black)}/16, white ${formatCount(counts.white)}/16`,
      );
      return;
    }
    const existing = localStorage.getItem(storageKey(slot));
    if (
      existing &&
      existing !== serializeGrid(grid) &&
      !window.confirm("Replace saved puzzle " + slot + "?")
    )
      return;
    localStorage.setItem(storageKey(slot), serializeGrid(grid));
    activeSlot = slot;
    slotNumber.value = String(slot);
    showSource();
    renderSlotGrid();
    updateStatus(`Saved puzzle ${slot}`);
  }

  function colorAreaCounts() {
    return Sheet.areaCounts(grid);
  }

  function formatCount(value) {
    return Sheet.formatCount(value);
  }

  function loadSlot(slot) {
    if (!slot) {
      updateStatus("Use a puzzle number from 1 to 100.");
      return false;
    }
    const saved = localStorage.getItem(storageKey(slot));
    if (!saved) {
      updateStatus(`Puzzle ${slot} has no saved design.`);
      setActiveSlot(slot);
      return false;
    }
    grid = parseGrid(saved);
    selected = { row: 0, col: 0 };
    setActiveSlot(slot);
    render();
    pushHistory();
    updateStatus(`Loaded saved puzzle ${slot}`);
    return true;
  }

  function deleteSlot(slot) {
    if (!slot) {
      updateStatus("Use a puzzle number from 1 to 100.");
      return;
    }
    localStorage.removeItem(storageKey(slot));
    localStorage.removeItem(storageKey(slot) + "-solution");
    activeSlot = slot;
    slotNumber.value = String(slot);
    showSource();
    renderSlotGrid();
    updateStatus(`Deleted saved puzzle ${slot}`);
  }

  function exportSavedDesigns() {
    const designs = {};
    for (const slot of savedSlots()) designs[slot] = localStorage.getItem(storageKey(slot));
    if (!Object.keys(designs).length) {
      updateStatus("No saved designs to export.");
      return;
    }
    const output = JSON.stringify({ version: 1, designs }, null, 2);
    const blob = new Blob([output], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "designs.json";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    updateStatus(`Downloaded ${Object.keys(designs).length} saved designs`);
  }

  function importSavedDesigns(payload) {
    const imported = JSON.parse(payload);
    if (!imported || typeof imported !== "object" || !imported.designs) {
      throw new Error("File must contain a designs object.");
    }
    let count = 0;
    for (const [slotText, design] of Object.entries(imported.designs)) {
      const slot = validSlot(slotText);
      if (!slot || typeof design !== "string") continue;
      parseGrid(design);
      localStorage.setItem(storageKey(slot), design);
      count += 1;
    }
    renderSlotGrid();
    showSource();
    updateStatus(`Imported ${count} saved design${count === 1 ? "" : "s"}`);
  }

  /* ── tools ─────────────────────────────────────────────────── */
  function syncToolUI() {
    document.querySelectorAll(".tool").forEach((button) => {
      button.classList.toggle("active", button.dataset.tool === activeTool);
      button.setAttribute("aria-pressed", String(button.dataset.tool === activeTool));
    });
    document.querySelectorAll("[data-swatch]").forEach((swatch) => {
      swatch.dataset.value = swatch.dataset.swatch + activeCorner;
    });
    document.querySelectorAll(".corner").forEach((button) => {
      button.classList.toggle("active", button.dataset.corner === activeCorner);
      button.setAttribute("aria-pressed", String(button.dataset.corner === activeCorner));
    });
    const isTriangle = triangleTools.has(activeTool);
    $("#compass").classList.toggle("dim", !isTriangle);
    $("#cornerPreview").dataset.value = isTriangle ? activeTool + activeCorner : activeTool;
  }

  function setTool(tool) {
    activeTool = tool;
    syncToolUI();
    updateStatus(`Paint: ${toolNames[tool] || tool}`);
  }

  function setCorner(corner) {
    if (corner === activeCorner) return;
    activeCorner = corner;
    syncToolUI();
    if (triangleTools.has(activeTool)) updateStatus(`Half-square corner: ${cornerNames[corner]}`);
  }

  function loadSample(number) {
    setActiveSlot(number);
    grid = parseGrid(samples[number]);
    selected = { row: 0, col: 0 };
    render();
    pushHistory();
    updateStatus(`Loaded puzzle ${number}`);
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
    } catch (error) {
      notation.focus();
      notation.select();
      document.execCommand("copy");
    }
  }

  /* ── pointer: click or drag to paint ───────────────────────── */
  board.addEventListener("pointerdown", (event) => {
    if (event.button > 0) return;
    const cell = event.target.closest(".cell");
    if (!cell) return;
    event.preventDefault();
    clearGhost();
    if (triangleTools.has(activeTool)) setCorner(cornerFromPointer(event, cell));
    isPainting = true;
    board.setPointerCapture?.(event.pointerId);
    lastPaint = { x: event.clientX, y: event.clientY };
    // the whole stroke becomes one undo step when the pointer lifts
    paintCell(Number(cell.dataset.row), Number(cell.dataset.col), false);
  });

  board.addEventListener("pointermove", (event) => {
    if (!isPainting) {
      if (event.pointerType === "mouse" || event.pointerType === "pen")
        showGhost(cellAt(event.clientX, event.clientY), event);
      return;
    }
    // walk from the last point to this one, so a fast drag doesn't skip squares
    const from = lastPaint || { x: event.clientX, y: event.clientY };
    const step = Math.max(4, cells[0].getBoundingClientRect().width / 3);
    const n = Math.max(1, Math.ceil(Math.hypot(event.clientX - from.x, event.clientY - from.y) / step));
    for (let i = 1; i <= n; i += 1) {
      const x = from.x + ((event.clientX - from.x) * i) / n;
      const y = from.y + ((event.clientY - from.y) * i) / n;
      const cell = cellAt(x, y);
      if (!cell) continue;
      if (triangleTools.has(activeTool)) setCorner(cornerFromPointer({ clientX: x, clientY: y }, cell));
      paintCell(Number(cell.dataset.row), Number(cell.dataset.col), false);
    }
    lastPaint = { x: event.clientX, y: event.clientY };
  });

  board.addEventListener("pointerleave", clearGhost);

  function endPaint() {
    if (!isPainting) return;
    isPainting = false;
    lastPaint = null;
    pushHistory();
  }
  window.addEventListener("pointerup", endPaint);
  window.addEventListener("pointercancel", endPaint);

  /* ── buttons ───────────────────────────────────────────────── */
  document.querySelectorAll(".tool").forEach((button) => {
    button.addEventListener("click", () => setTool(button.dataset.tool));
  });
  document.querySelectorAll(".corner").forEach((button) => {
    button.addEventListener("click", () => setCorner(button.dataset.corner));
  });

  $("#importBtn").addEventListener("click", () => {
    try {
      grid = parseGrid(notation.value);
      selected = { row: 0, col: 0 };
      render();
      pushHistory();
      updateStatus("Imported notation");
    } catch (error) {
      updateStatus(error.message);
    }
  });

  $("#copyBtn").addEventListener("click", async () => {
    await copyText(notation.value);
    updateStatus("Copied notation");
  });

  $("#clearBtn").addEventListener("click", () => {
    grid = cloneGrid(emptyGrid);
    selected = { row: 0, col: 0 };
    render();
    pushHistory();
    updateStatus("Cleared board");
  });

  $("#sample1Btn").addEventListener("click", () => loadSample(1));
  $("#sample25Btn").addEventListener("click", () => loadSample(25));
  $("#sample73Btn").addEventListener("click", () => loadSample(73));
  $("#saveSlotBtn").addEventListener("click", () => saveSlot(currentSlot()));
  $("#loadOriginalBtn").addEventListener("click", () => loadSample(activeSlot));
  $("#loadSlotBtn").addEventListener("click", () => loadSlot(currentSlot()));
  $("#deleteSlotBtn").addEventListener("click", () => deleteSlot(currentSlot()));
  $("#exportSavedBtn").addEventListener("click", exportSavedDesigns);
  $("#importFileBtn").addEventListener("click", () => $("#importFileInput").click());
  $("#importFileInput").addEventListener("change", async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      importSavedDesigns(await file.text());
    } catch (error) {
      renderSlotGrid();
      updateStatus(error.message);
    } finally {
      event.target.value = "";
    }
  });

  slotNumber.addEventListener("change", () => {
    const slot = validSlot(slotNumber.value);
    if (slot) setActiveSlot(slot);
    else updateStatus("Use a puzzle number from 1 to 100.");
  });

  slotGrid.addEventListener("click", (event) => {
    const button = event.target.closest(".slot");
    if (!button) return;
    const slot = Number(button.dataset.slot);
    setActiveSlot(slot);
    if (button.classList.contains("saved")) loadSlot(slot);
    else updateStatus(`Selected empty puzzle ${slot}`);
  });

  $("#undoBtn").addEventListener("click", () => {
    if (historyIndex > 0) restoreFromHistory(historyIndex - 1);
  });
  $("#redoBtn").addEventListener("click", () => {
    if (historyIndex < history.length - 1) restoreFromHistory(historyIndex + 1);
  });

  /* ── keyboard ──────────────────────────────────────────────── */
  window.addEventListener("keydown", (event) => {
    const target = event.target;
    // typing in a field (notation, puzzle number) never paints
    if (target.closest?.("input, textarea, select, [contenteditable]")) return;

    const key = event.key.toLowerCase();
    const command = event.metaKey || event.ctrlKey;

    if (command && key === "z") {
      if (event.shiftKey && historyIndex < history.length - 1) restoreFromHistory(historyIndex + 1);
      else if (!event.shiftKey && historyIndex > 0) restoreFromHistory(historyIndex - 1);
      event.preventDefault();
      return;
    }
    if (command || event.altKey) return;

    const toolKeys = { 1: ".", 2: "W", 3: "X", 4: "w", 5: "x", 6: "wb" };
    const cornerKeys = { q: "NW", e: "NE", c: "SE", z: "SW" };

    if (toolKeys[event.key]) {
      setTool(toolKeys[event.key]);
      paintCell(selected.row, selected.col);
      advanceSelection();
      event.preventDefault();
      return;
    }

    if (cornerKeys[key]) {
      setCorner(cornerKeys[key]);
      event.preventDefault();
      return;
    }

    // Space / Enter paint only when the sheet (not another button) has focus
    if (
      (event.key === " " || event.key === "Enter") &&
      (target === document.body || board.contains(target))
    ) {
      paintCell(selected.row, selected.col);
      event.preventDefault();
      return;
    }

    const moves = { ArrowUp: [-1, 0], ArrowRight: [0, 1], ArrowDown: [1, 0], ArrowLeft: [0, -1] };
    if (moves[event.key]) {
      moveSelection(...moves[event.key]);
      event.preventDefault();
    }
  });

  /* ── start ─────────────────────────────────────────────────── */

  syncToolUI();
  render();
  renderSlotGrid();
  seedLibrary();
})();
