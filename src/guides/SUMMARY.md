# src/guides/
Responsible for: perspective-guide logic, DOM-free: solving guides into a ground scale, guide data (settings, elements, validation), backdrop-frame coordinates, line geometry for drawing guides, character auto-size maths and depth order.
Not responsible for: the perspective tool's panel, overlay drawing, pointer input or applying sizes to sprites (`src/editor/guide-tools/perspective/`), scene storage.
How it works: the editor converts stored guide points (u, v) to frame px (`guideElementsInFramePx`) and passes them to `solvePerspective`; the result answers how tall a 1 m upright is at any image point. `autoSizeBox` and `compareDepth` turn that scale into box heights and draw order. Plain data in, plain data out; no imports from `src/editor/` or `src/runtime/`.

## Public interface (other modules may call only these)
- `perspective.js`: `solvePerspective(elements, frame)`, `rectanglePosts`, `homography4`; `CHAR_SCALE_MIN/MAX`, `OVERRIDE_MIN/MAX`, `clampCharScale`, `clampOverride`, `POSE_BANDS` (`{id,min,max}`), `poseBand`; `CM_PER_INCH`, `DEFAULT_GUIDE_HEIGHT_CM`, `DEFAULT_CHARACTER_HEIGHT_CM`, `cmToFtIn`, `ftInToCm`
- `guide-settings.js`: `newScenePerspective()`, `normaliseSettings(p)`
- `guide-elements.js`: `GUIDE_POINT_PATHS`, `guidePoint`, `setGuidePoint`, `validGuideSet`, `guideElementsFromPoints(kind, pts, newId)`, `guideElementsInFramePx(elements, f)`
- `backdrop-frame.js`: `imageFrame`, `stageFrame`, `uvToCanvas`, `canvasToUv`, `uvToFrame`, `canvasToFrame`, `frameToCanvas`
- `line-geometry.js`: `clipLineToBox`, `lineIntersection`, `guideRaySegment`, `horizonSegment`
- `auto-size.js`: `MIN_MARKER_GAP`, `characterMarkers`, `dragMarker`, `isDefaultMarkers`, `resolveHeight`, `autoSizeBox`, `uprightHeightPx`
- `depth-order.js`: `depthNearness`, `compareDepth`

## Files
| File | Holds |
|---|---|
| `perspective.js` | Guide solver, scale clamps, pose bands (ids) and ft/in conversion |
| `guide-settings.js` | Scene perspective settings: defaults and normalising saved ones |
| `guide-elements.js` | Guide element point slots, validation, building from clicks, to frame px |
| `backdrop-frame.js` | Cover-transform frame and uv / frame px / canvas px conversions |
| `line-geometry.js` | Line clipping, intersection, guide-ray and horizon segments |
| `auto-size.js` | Height resolution, head/feet markers, sized box height, ruler height |
| `depth-order.js` | Back-to-front comparator by layer and nearness |

## Depends on
Nothing.

## Performance-critical
- `line-geometry.js`, `uvToCanvas` and `uprightHeightPx` run in the editor overlay's per-frame redraw; keep them allocation-light.

## Gotchas
- Pose and height wording lives in the editor (`guide-tools/perspective/height-text.js`); return ids and numbers here. `solvePerspective` returns `needs`/`note` codes; their text is `guide-tools/perspective/solver-text.js`.
- `autoSizeBox` keeps the original operation order of the formulas; reordering changes floats in the last bits.

## Tests
`tests/e2e/perspective-math.spec.js` (solver, units), `tests/e2e/guides-math.spec.js` (the other files); Node-side, run with the Playwright suite.
