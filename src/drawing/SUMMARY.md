# src/drawing/
Responsible for: DOM-free hitbox shape logic: the shape model (rect, ellipse, polygon, freehand), cleaning saved shapes, outlines and path simplification, hit-testing, bounds/move/scale, and bone-space transforms.
Not responsible for: on-screen tools/overlays (editor, pending design), pixel painting (separate future module), storage format (companion file, B-009/B-022), triggering animations (runtime).
How it works: a shape is plain data in one local 2D space (units-agnostic; in practice the local space of the bone it follows). Loaders pass saved data through `normaliseShape`; everything else trusts normalised shapes. On a click the runtime converts the skeleton-world point with `toBoneSpace(point, bone)` and asks `pointInShape`. Overlays draw `shapeToPolygon` outlines mapped back with `fromBoneSpace`. Plain data in, plain data out; no imports.

## Public interface (other modules may call only these)
- `shapes.js`: `SHAPE_TYPES`, `MAX_VERTICES`, `normaliseShape(raw) -> shape | null`
- `outline.js`: `ELLIPSE_SEGMENTS` (`{default,min,max}`), `FREEHAND_TOLERANCE_RATIO`, `shapeToPolygon(shape, { segments, tolerance }) -> [x, y, ...]`, `simplifyPath(points, tolerance) -> [x, y, ...]`
- `hit-test.js`: `pointInShape(shape, x, y) -> boolean`, `pointInPolygon(outline, x, y) -> boolean`
- `shape-geometry.js`: `shapeBounds(shape, out?) -> { minX, minY, maxX, maxY }`, `translateShape(shape, dx, dy)`, `scaleShape(shape, sx, sy, ox?, oy?)`
- `bone-space.js`: `toBoneSpace(points, bone, out?) -> points | null`, `fromBoneSpace(points, bone, out?) -> points`; bone = `{ a, b, c, d, worldX, worldY }` (a Spine 3.7-4.2 Bone works as is)

## Files
| File | Holds |
|---|---|
| `shapes.js` | Shape model (documented in its NOTES) and `normaliseShape` validation/cleaning |
| `outline.js` | Shape -> closed polygon outline; Ramer-Douglas-Peucker simplification |
| `hit-test.js` | Point-in-shape (exact rect/ellipse) and even-odd point-in-polygon |
| `shape-geometry.js` | Bounds, translate, scale about a point |
| `bone-space.js` | World <-> bone-local affine transforms for flat point lists |

## Depends on
Nothing.

## Performance-critical
- `pointInShape` / `pointInPolygon` / `toBoneSpace` run per click (per hitbox); they do not allocate when `toBoneSpace` gets an `out` (a reused 2-slot array). Keep them allocation-free.
- `simplifyPath` is iterative (no recursion limit); 200k vertices simplify in ~20 ms. Outlines are fresh arrays; callers cache them.

## Gotchas
- Outlines and polygon points are closed implicitly: the first vertex is never repeated at the end (`normaliseShape` strips a closing copy).
- Rect and ellipse are axis-aligned in their own space; under a rotated/sheared bone they are no longer axis-aligned in world space, so convert their outline (polygon), not their fields, when moving between spaces.
- Edges: rect/ellipse boundaries count as inside; polygon/freehand edges follow the half-open crossing rule (either way). Self-crossing outlines are even-odd (overlaps are holes).
- "World" here is the skeleton's world space (y-up unless the Spine runtime is set to y-down), not canvas pixels; the caller converts canvas <-> skeleton world.
- `normaliseShape` drops unknown fields (ids, bone names, triggers belong to the caller's hitbox record) and decimates outlines over `MAX_VERTICES` evenly.

## Tests
`tests/e2e/drawing-math.spec.js`; Node-side, run with the Playwright suite.
