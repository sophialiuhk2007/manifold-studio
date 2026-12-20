/* board.js: the 9×9 sheet shared by the Manifold designer and generator.
   Builds the cells once, repaints them from a grid of tokens, draws small
   canvas previews for the library, and counts black and white area.

   Tokens: "."  blank sheet          "W" / "X"  white / black square
           "wNW" … "xSE"  a white or black half-square in that corner
           "wbNW" …       white half in that corner, black in the other half */
const Sheet = (() => {
  const SIZE = 9;
  const COLORS = { sheet: "#d4518a", gutter: "#ee9fc2", black: "#24201f", white: "#fbf8f2" };

  // corners of the half-square triangle, in unit-cell coordinates
  const TRIANGLES = {
    NW: [[0, 0], [1, 0], [0, 1]],
    NE: [[0, 0], [1, 0], [1, 1]],
    SE: [[1, 0], [1, 1], [0, 1]],
    SW: [[0, 0], [1, 1], [0, 1]]
  };

  function build(container, { interactive = false } = {}) {
    container.innerHTML = "";
    const cells = [];
    for (let row = 0; row < SIZE; row += 1) {
      for (let col = 0; col < SIZE; col += 1) {
        const cell = document.createElement(interactive ? "button" : "div");
        cell.className = "cell";
        if (interactive) {
          cell.type = "button";
          cell.tabIndex = -1;
        }
        cell.dataset.row = String(row);
        cell.dataset.col = String(col);
        container.appendChild(cell);
        cells.push(cell);
      }
    }
    return cells;
  }

  function paint(cells, grid, selected = null) {
    for (const cell of cells) {
      const row = Number(cell.dataset.row);
      const col = Number(cell.dataset.col);
      const value = grid[row]?.[col] ?? ".";
      if (cell.dataset.value !== value) {
        cell.dataset.value = value;
        const label = `Row ${row + 1}, column ${col + 1}: ${value}`;
        cell.title = label;
        cell.setAttribute("aria-label", label);
      }
      cell.classList.toggle("selected", Boolean(selected) && selected.row === row && selected.col === col);
    }
  }

  function areaCounts(grid) {
    let black = 0;
    let white = 0;
    for (const row of grid) {
      for (const cell of row) {
        if (cell === "X") black += 1;
        else if (cell === "W") white += 1;
        else if (cell.startsWith("wb")) {
          black += 0.5;
          white += 0.5;
        } else if (cell.startsWith("x")) black += 0.5;
        else if (cell.startsWith("w")) white += 0.5;
      }
    }
    return { black, white };
  }

  function formatCount(value) {
    return Number.isInteger(value) ? String(value) : value.toFixed(1);
  }

  // A CSS background that previews one token, used for the hover ghost and tool swatches.
  function tokenBackground(token) {
    const angle = { NW: 135, NE: 225, SE: 315, SW: 45 };
    if (token === "W") return COLORS.white;
    if (token === "X") return COLORS.black;
    const match = /^(wb|w|x)(NW|NE|SE|SW)$/.exec(token || "");
    if (!match) return COLORS.sheet;
    const [, kind, corner] = match;
    const fill = kind === "x" ? COLORS.black : COLORS.white;
    const rest = kind === "wb" ? COLORS.black : "transparent";
    return `linear-gradient(${angle[corner]}deg, ${fill} 50%, ${rest} 50%)`;
  }

  // Small preview of a design on a canvas (library tiles).
  function thumb(canvas, grid) {
    const ratio = window.devicePixelRatio || 1;
    const px = Math.max(18, Math.round(canvas.clientWidth || 36));
    canvas.width = px * ratio;
    canvas.height = px * ratio;
    const ctx = canvas.getContext("2d");
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.fillStyle = COLORS.gutter;
    ctx.fillRect(0, 0, px, px);
    const gap = px >= 40 ? 1 : 0.6;
    const pad = gap;
    const cell = (px - pad * 2 - gap * (SIZE - 1)) / SIZE;
    for (let row = 0; row < SIZE; row += 1) {
      for (let col = 0; col < SIZE; col += 1) {
        const token = grid[row]?.[col] || ".";
        const x = pad + col * (cell + gap);
        const y = pad + row * (cell + gap);
        ctx.fillStyle = token === "W" ? COLORS.white : token === "X" || token.startsWith("wb") ? COLORS.black : COLORS.sheet;
        ctx.fillRect(x, y, cell, cell);
        const match = /^(wb|w|x)(NW|NE|SE|SW)$/.exec(token);
        if (match) {
          ctx.fillStyle = match[1] === "x" ? COLORS.black : COLORS.white;
          ctx.beginPath();
          TRIANGLES[match[2]].forEach(([u, v], index) => {
            const method = index ? "lineTo" : "moveTo";
            ctx[method](x + u * cell, y + v * cell);
          });
          ctx.closePath();
          ctx.fill();
        }
      }
    }
  }

  return { SIZE, COLORS, build, paint, areaCounts, formatCount, tokenBackground, thumb };
})();
