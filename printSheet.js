// Print a vector sheet. The screen board's decorative spacing, focus
// indicator and hover effects should not change the folded geometry.
(() => {
  const board = document.querySelector("#board");
  const trigger = document.querySelector("#printBtn");
  const key = "foldstudio-v1-print-mm";
  const settings = document.createElement("dialog");
  settings.className = "paper-settings";
  settings.innerHTML = `<form>
    <h2>Print one puzzle</h2>
    <label>Side length <input class="field" type="number" step="0.1" min="50" max="160" value="90" required> mm</label>
    <p>Use 100% scale and turn off headers and footers. Trim at the corner marks.</p>
    <div class="btn-row"><button class="btn" type="button">Cancel</button><button class="btn primary">Print</button></div>
  </form>`;
  const input = settings.querySelector("input");
  let mm = 90;
  try {
    const n = Number(localStorage.getItem(key));
    if (n >= 50 && n <= 160) mm = n;
  } catch {}
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.id = "paper-print";
  svg.setAttribute("viewBox", "-6 -6 102 102");
  const rules = document.createElement("section");
  rules.id = "paper-checkpoint";
  document.body.append(settings, svg, rules);
  function refresh() {
    svg.style.width = svg.style.height = (mm * 102) / 90 + "mm";
    let art = '<rect width="90" height="90" fill="#d4518a"/>';
    const points = {
      NW: "0,0 10,0 0,10",
      NE: "0,0 10,0 10,10",
      SE: "10,0 10,10 0,10",
      SW: "0,0 10,10 0,10",
    };
    const black = "#201e24",
      white = "#fff";
    for (const cell of board.querySelectorAll(".cell")) {
      const { row, col, value: v = "." } = cell.dataset;
      const x = 10 * col,
        y = 10 * row;
      if (v === ".") continue;
      art += '<g transform="translate(' + x + " " + y + ')">';
      if (v === "X" || v === "W" || v.startsWith("wb"))
        art += '<rect width="10" height="10" fill="' + (v === "W" ? white : black) + '"/>';
      if (points[v.slice(-2)])
        art +=
          '<polygon points="' +
          points[v.slice(-2)] +
          '" fill="' +
          (v.startsWith("x") ? black : white) +
          '"/>';
      art += "</g>";
    }
    for (let p = 0; p <= 90; p += 10)
      art += '<path d="M0 ' + p + "h90M" + p + ' 0v90" stroke="#e596b7" stroke-width=".15"/>';
    for (const x of [0, 90])
      for (const y of [0, 90]) {
        const sx = x ? 1 : -1,
          sy = y ? 1 : -1;
        art +=
          '<path d="M' +
          (x + sx) +
          " " +
          y +
          "h" +
          3 * sx +
          " M" +
          x +
          " " +
          (y + sy) +
          "v" +
          3 * sy +
          '" stroke="#25232a" stroke-width=".16"/>';
      }
    svg.innerHTML = art;
    rules.replaceChildren();
    const panel = document.getElementById("checkpoint");
    if (panel && !panel.hidden) {
      const map = panel.querySelector("svg").cloneNode(true);
      map.removeAttribute("id");
      const instructions = document.createElement("div");
      const heading = document.createElement("strong");
      heading.textContent = panel.querySelector("summary").textContent + " · Marked checkpoint";
      instructions.append(
        heading,
        ...[...panel.querySelectorAll(":scope > p")].map((p) => {
          const text = p.cloneNode(true);
          text.removeAttribute("id");
          return text;
        }),
      );
      rules.append(map, instructions);
    }
  }
  window.addEventListener("beforeprint", refresh);
  trigger.onclick = () => {
    input.value = mm;
    settings.showModal();
  };
  settings.querySelector('button[type="button"]').onclick = () => settings.close();
  settings.querySelector("form").onsubmit = (e) => {
    e.preventDefault();
    mm = input.valueAsNumber;
    try {
      localStorage.setItem(key, String(mm));
    } catch {}
    settings.close();
    refresh();
    window.print();
  };
})();
