# src/guides/
Responsible for: solving user-marked perspective guides into a ground scale, and the scale/height maths around it. Pure functions, no DOM.
Not responsible for: drawing or editing guides on the stage (`src/editor/perspective-ui.js`), or scene storage.
How it works: callers pass guide elements in frame pixels to `solvePerspective`; the result answers how tall a 1 m upright object is at any image point. See the header of `perspective.js` for the model.

## Public interface (other modules may call only these)
- `solvePerspective(elements, frame)`, `rectanglePosts`, `homography4`
- Scale limits and helpers: `CHAR_SCALE_MIN/MAX`, `OVERRIDE_MIN/MAX`, `clampCharScale`, `clampOverride`, `POSE_BANDS`, `poseLabel`
- Units: `CM_PER_INCH`, `DEFAULT_GUIDE_HEIGHT_CM`, `DEFAULT_CHARACTER_HEIGHT_CM`, `cmToFtIn`, `ftInToCm`, `formatHeight`, `formatLength`

## Files
| File | Holds |
|---|---|
| `perspective.js` | Guide solver, scale clamps, pose bands and height units |

## Depends on
Nothing.

## Gotchas
- `POSE_BANDS` labels and `formatHeight`/`formatLength` return user-facing text from a logic module (BACKLOG B-015).

## Tests
`tests/e2e/perspective-math.spec.js`
