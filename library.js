// Both pages must see the same complete set before using its seeds.
const PuzzleLibrary = (() => {
  const slots = Array.from({ length: 100 }, (_, i) => i + 1);
  const seeded = "foldstudio-v1-library-seeded";
  const extension = "foldstudio-v1-library-100";
  const complete = "complete-v2";

  function validate(data) {
    for (const n of slots) {
      const design = data?.designs?.[n],
        solution = data?.solutions?.[n];
      if (typeof design !== "string" || !solution?.seed || !solution.level || !solution.version)
        throw Error("Incomplete puzzle library");
      const grid = design
        .trim()
        .split("\n")
        .map((row) => row.trim().split(/\s+/));
      if (grid.length !== 9 || grid.some((row) => row.length !== 9)) throw Error("Invalid puzzle shape");
      const { black, white } = Sheet.areaCounts(grid);
      if (black !== 16 || white !== 16) throw Error("Invalid puzzle colours");
    }
    return data;
  }

  async function load() {
    // A stale CDN or browser response can contain the earlier 88 designs.
    const url = "data/library.json?v=studio";
    for (const path of [url, url + "&retry=" + Date.now()]) {
      try {
        const response = await fetch(path, { cache: "no-store" });
        if (response.ok) return validate(await response.json());
      } catch {
        // Retry once with an independent cache key.
      }
    }
    throw Error("Could not load all 100 puzzles. Please try again.");
  }

  function install(data, storage, key) {
    validate(data);
    const first = !storage.getItem(seeded);
    const state = storage.getItem(extension);
    // The first release wrote "1" even when none of 89–100 arrived.
    // A previously installed addition distinguishes a successful upgrade
    // from that failure. Respect earlier deletions and all personal saves.
    const repair =
      state === "1" && !slots.some((n) => n > 88 && storage.getItem(key(n)) === data.designs[n]);
    const extend = !state || repair;
    let added = 0;
    for (const n of slots) {
      if (!first && !(extend && n > 88)) continue;
      if (storage.getItem(key(n)) !== null) continue;
      const notation = data.designs[n];
      storage.setItem(key(n) + "-solution", JSON.stringify({ ...data.solutions[n], notation }));
      storage.setItem(key(n), notation);
      added++;
    }
    if (first) storage.setItem(seeded, new Date().toISOString());
    if (state !== complete) storage.setItem(extension, complete);
    return added;
  }
  return { load, install };
})();
