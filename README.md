# Manifold Studio

A paper-folding puzzle designer, seeded generator and 3D player by Sophia Liu. Fold a 9×9 sheet into a square with a black front and white back.

## Run locally

From the repository root, run `python3 -m http.server 8080 --bind 127.0.0.1` and open [the designer](http://127.0.0.1:8080/). No build step, account or third-party scripts are needed. Use a local server so the browser can load the puzzle data and generator worker.

- **Design** lets you paint squares, half-squares and split cells. Each colour must cover 16 squares. Save your work in this browser or export the designs as JSON.
- **Generate** makes a new puzzle and records its seed. Paste a saved seed to replay it. Play, step or scrub through the folds. Video export depends on browser recording support.
- **Layer puzzles** asks you to reconstruct a folded shape from its crease map and registration points.

## Original library

All 88 puzzles were generated specifically for this collection. Slots 1–12 are Beginner, 13–24 Intermediate, 25–40 Advanced, 41–56 Expert, 57–72 Master and 73–88 Extreme. The remaining slots start empty. Select a saved sheet and follow its solution link to see its animation, checkpoint rules and certificate. Editing the grid hides the link until it matches again.

Each entry in `data/library.json` contains a sheet and a reproducible solution seed. The test suite checks the seed, both exposed faces, the rigidity of the animated mesh and separation from every other library sheet across rotations, reflections and colour swaps. Run `node check-manifold.cjs` using Node.js 22 or newer.

## Verified levels

These levels use a specific grid model. Straight and diagonal creases lie on integer grid lines. Simple corners are right isosceles triangles with axis-aligned legs, one layer thick. The whole-stack levels allow sequences of flat folds with no reopening or layer selection. A repeated sequence like a pleat is counted by its elementary folds.

- Beginner has a solution with horizontal and vertical overfolds and underfolds, sometimes with a single triangular corner.
- Intermediate includes both diagonal directions in its walkthrough. Its check retains every blank wedge and the location of overlapping layers. It searches both diagonal directions for single-ply corners and permits all straight whole-stack folds. A rejected search excludes an easier solution in this model. It does not prove that a particular pleat or both diagonal directions are necessary.
- Advanced uses a connected flap. Every way of solving it in this model must go beyond whole-stack folding.

## Marked checkpoints

Expert, Master and Extreme include an unfolded crease map. Prepare the sheet in the indicated order, hold unmarked joints fixed and bring the green triangle directly above the orange triangle at a flat stop. Then finish the black and white packet. The map and rules print below the cut line. Use actual size, turn off browser headers and check the side length in the Print dialog. The default is 90 mm.

- Expert couples a single swivel or pocket squash junction. Some setups also require an inside reverse.
- Master couples two pockets across a shared edge, producing a spread squash.
- Extreme couples the loop of a square twist or requires both a buried reverse and a spread on the same strip. A hidden extra turn adds no challenge and is omitted.

The solver reconstructs each changing material edge from its adjacent triangle IDs before and after the marked stage. At every interior vertex it enumerates every subset of hinge changes in material order, multiplying exact grid reflection matrices. Returning to the starting panel requires the identity. A checkpoint passes only if every vertex admits just the unchanged and fully changed subsets and the required overlap forces the entire connected pattern. This rules out splitting the junctions across simpler flat stops even with arbitrary numbers of moves and reopenings. The reverse check also tests both tips, their flipped orientations and the enclosing skins at every affected position.

This certifies a geometric change between flat stops under those rules. It cannot specify a unique hand motion, prove difficulty from the two colours alone, or establish a ranking by human solve time. Removing the marked target changes the puzzle.

## Solutions and layer puzzles

When the search finds alternative solutions, the player lists their fold choices. Each sequence is replayed against the same grid and must retain the same checkpoint. A single solution in the player does not establish uniqueness. In the loose-corner demonstration, pre-creasing and refolding is a presentation of the same net fold.

The Layer puzzles tab is a separate set of geometric problems. It includes an outside reverse, crimp, rabbit ear, open and closed sinks, petal fold and interlocking flaps. These use prepared bases, including two strips for the interlock. Select the folded edges on the unfolded pattern. The solver enumerates every numbered crease assignment, propagates both possible orientations of adjacent flat panels, checks loop closure and chooses registration marks that isolate one layout. The check covers flat geometry. Follow the indicated layer and handling rules separately. Show 3D solution reveals a path from the prepared base. Saved layer puzzles stay in the browser.

## Limits

The solver models thin paper. It checks connectivity and final layer order on the grid. It does not simulate friction, thickness or every possible collision. The marked checkpoint rules are part of the higher levels. A search that runs out of time cannot certify a difficulty exclusion.
