# Manifold Studio

A paper-folding puzzle designer, seeded generator and 3D player by Sophia Liu. Fold a 9×9 sheet into a square with a black front and white back.

[Open Manifold Studio](https://sophialiuhk2007.github.io/manifold-studio/) · [Generate a puzzle](https://sophialiuhk2007.github.io/manifold-studio/generator.html)

GitHub Pages publishes the browser files and original puzzle collection on pushes to `main`. Designs you save stay in your browser.

## Run locally

From the repository root, run `python3 -m http.server 8080 --bind 127.0.0.1` and open [the designer](http://127.0.0.1:8080/). No build step, account or third-party scripts are needed. Use a local server so the browser can load the puzzle data and generator worker.

- **Design** lets you paint squares, half-squares and split cells. Each colour must cover 16 squares. Save your work in this browser or export the designs as JSON.
- **Generate** makes a new puzzle and records its seed. Paste a saved seed to replay it. Play, step or scrub through the folds. Video export depends on browser recording support.
- **Layer puzzles** asks you to reconstruct a folded shape from its crease map and registration points.

## Original library

All 100 puzzles were generated specifically for this collection. Slots 1–12 are Beginner, 13–24 Intermediate, 25–40 Advanced, 41–56 Expert, 57–72 Master and 73–88 Extreme. Slots 89–100 add two puzzles per level in the same order. Existing personal designs stay in their slots. Use **Load original** to see a bundled puzzle if its slot has been edited or cleared. Select a saved sheet and follow its solution link to see its animation and certificate. Editing the grid hides the link until it matches again.

Each entry in `data/library.json` contains a sheet and a reproducible solution seed. The test suite checks the seed, both exposed faces, the rigidity of the animated mesh and separation from every other library sheet across rotations, reflections and colour swaps. Run `node check-manifold.cjs` using Node.js 22 or newer.

## Verified levels

These levels use a specific grid model. Straight and diagonal creases lie on integer grid lines. Simple corners are right isosceles triangles with axis-aligned legs, one layer thick. The whole-stack levels allow sequences of flat folds with no reopening or layer selection. A repeated sequence like a pleat is counted by its elementary folds.

- Beginner has a solution with horizontal and vertical overfolds and underfolds, sometimes with a single triangular corner.
- Intermediate includes both diagonal directions in its walkthrough. Its check retains every blank wedge and the location of overlapping layers. It searches both diagonal directions for single-ply corners and permits all straight whole-stack folds. A rejected search excludes an easier solution in this model. It does not prove that a particular pleat or both diagonal directions are necessary.
- Advanced uses a connected flap. Every way of solving it in this model must go beyond whole-stack folding.

## Higher levels

Every sheet has the same goal. Make a black square with a white reverse. Expert, Master and Extreme describe the techniques in the demonstrated solution. The solver checks the geometry of that solution and rules out whole-stack solutions within the grid model. Other layer-selective techniques may work.

- Expert uses a pocket squash or swivel fold.
- Master spreads two pockets along one crease.
- Extreme uses a square twist or combines an inside reverse with a spread squash.

Print produces a single sheet with trim marks. Use actual size and turn off browser headers. The default side length is 90 mm.

## Solutions and layer puzzles

When the search finds alternative solutions, the player lists their fold choices. Each sequence is replayed against the same grid. A single solution in the player does not establish uniqueness. In the loose-corner demonstration, pre-creasing and refolding is a presentation of the same net fold.

The Layer puzzles tab is a separate set of geometric problems. It includes an outside reverse, crimp, rabbit ear, open and closed sinks, petal fold and interlocking flaps. These use prepared bases, including two strips for the interlock. Select the folded edges on the unfolded pattern. The solver enumerates every numbered crease assignment, propagates both possible orientations of adjacent flat panels, checks loop closure and chooses registration marks that isolate one layout. The check covers flat geometry. Follow the indicated layer and handling rules separately. Show 3D solution reveals a path from the prepared base. Saved layer puzzles stay in the browser.

## Limits

The solver models thin paper. It checks connectivity and final layer order on the grid. It does not simulate friction, thickness or every possible collision. A search that runs out of time cannot certify a difficulty exclusion.
