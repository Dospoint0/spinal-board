# src/drawing/
Responsible for: DOM-free hitbox shape logic: the saved shape model (polygon, stroke), cleaning saved shapes, drawing aids that build polygons (rect, square, ellipse, circle, lasso), path simplify/smooth, hit-testing, bounds/move/scale, and bone-space transforms.
Not responsible for: on-screen tools/overlays and when smoothing applies (editor, pending design), pixel painting (`src/pixel-editing/`), storage format (companion file, B-009/B-022), triggering animations (runtime).
How it works: a shape is plain data in one local 2D space (units-agnostic; in practice the local space of the bone it follows). Only `polygon` and `stroke` are saved; aids exist while drawing and return the polygon to commit. Loaders pass saved data through `normaliseShape`; everything else trusts normalised shapes. On a click the runtime converts the skeleton-world point with `toBoneSpace(point, bone)` and asks `pointInShape`. Overlays map `shape.points` with `fromBoneSpace`. Plain data in and out; files import only each other.

## Public interface (other modules may call only these)
- `shapes.js`: `SHAPE_TYPES` (`["polygon","stroke"]`), `MAX_VERTICES`, `normaliseShape(raw) -> shape | null`
- `drawing-aids.js`: `ELLIPSE_SEGMENTS` (`{default,min,max}`), `LASSO_TOLERANCE_RATIO`, `rectPolygon(x, y, w, h)`, `squarePolygon(x, y, size)`, `ellipsePolygon(cx, cy, rx, ry, segments?)`, `circlePolygon(cx, cy, r, segments?)`, `lassoPolygon(points, tolerance?)`; each -> polygon shape | null
- `path-filters.js`: `SMOOTH_ITERATIONS` (`{default,min,max}`), `simplifyPath(points, tolerance) -> [x, y, ...]`, `smoothPath(points, { iterations, closed }) -> [x, y, ...]`
- `hit-test.js`: `pointInShape(shape, x, y)`, `pointInPolygon(outline, x, y)`, `pointNearPath(points, x, y, radius)` -> boolean
- `shape-geometry.js`: `shapeBounds(shape, out?) -> { minX, minY, maxX, maxY }`, `translateShape(shape, dx, dy)`, `scaleShape(shape, sx, sy, ox?, oy?)`
- `bone-space.js`: `toBoneSpace(points, bone, out?) -> points | null`, `fromBoneSpace(points, bone, out?) -> points`; bone = `{ a, b, c, d, worldX, worldY }` (a Spine 3.7-4.2 Bone works as is)

## Files
| File | Holds |
|---|---|
| `shapes.js` | Saved shape model (documented in its NOTES) and `normaliseShape` validation/cleaning |
| `drawing-aids.js` | Rect/square/ellipse/circle/lasso aids -> normalised polygon shapes |
| `path-filters.js` | Ramer-Douglas-Peucker simplification; Chaikin smoothing (open or closed) |
| `hit-test.js` | Point-in-shape: even-odd polygons, distance-to-path strokes |
| `shape-geometry.js` | Bounds, translate, scale about a point |
| `bone-space.js` | World <-> bone-local affine transforms for flat point lists |

## Performance-critical
- `pointInShape` / `pointInPolygon` / `pointNearPath` / `toBoneSpace` run per click (per hitbox); allocation-free when `toBoneSpace` gets an `out`. 100k bone-space clicks on a 400-vertex stroke: ~95 ms.
- `simplifyPath` is iterative; 200k vertices in ~20 ms. `smoothPath` allocates only the result plus one half-size scratch array.

## Gotchas
- Stroke `width` is the full thickness (hit radius = width / 2) in the shape's local units, so it follows the bone's scale; under non-uniform bone scale it is not round in world space. `scaleShape` multiplies width by (|sx| + |sy|) / 2.
- Polygons are closed implicitly (`normaliseShape` strips a closing copy); strokes are open and keep a return to their start. A 1-vertex stroke is a dot.
- Edges: polygons follow the half-open crossing rule (either way); stroke edges count as inside. Self-crossing polygons are even-odd (overlaps are holes).
- Smoothing multiplies vertices by 2^iterations: smooth, then simplify, before saving (`normaliseShape` decimates over `MAX_VERTICES` evenly).
- "World" here is the skeleton's world space (y-up unless the Spine runtime is set to y-down), not canvas pixels; the caller converts canvas <-> skeleton world.
- `normaliseShape` drops unknown fields (ids, bone names, triggers belong to the caller's hitbox record); old `rect`/`ellipse`/`freehand` data is rejected (null).

## Tests
`tests/e2e/drawing-math.spec.js`; Node-side, run with the Playwright suite.
