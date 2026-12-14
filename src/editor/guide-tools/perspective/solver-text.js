/**
 * solver-text.js: words for the guide solver's status codes, shown in the perspective panel.
 *
 * INDEX
 *   NEEDS_TEXT  solver `needs` code -> panel hint
 *   NOTE_TEXT   guide `elementInfo.note` code -> guide-row hint
 *   needsText   hint for a solve result ("" when none)
 *   noteText    hint for one guide's elementInfo ("" when none)
 *
 * NOTES
 *   src/guides/perspective.js (`solvePerspective`) returns the codes; only the wording lives here.
 */

export const NEEDS_TEXT = {
  "add-guide": "Add a guide to start.",
  "one-reference": "One height reference is not enough: add a second one nearer or farther away, side lines or a ground rectangle.",
  "same-distance": "The references are all at the same distance: add one nearer or farther away.",
  "second-eye-test": "Add a second eye-test reference somewhere nearer or farther away to check the first.",
  "no-depth-change": "Height is calibrated, but the guides do not show a change with depth. Add a receding ground guide for perspective scaling.",
  "level-assumed": "The horizon was assumed horizontal. Add side lines or a ground rectangle if the camera is tilted sideways.",
  "check-points": "Check the guide points or add a guide at another depth.",
  "parallel-lines": "The guide's lines are parallel on screen: the horizon cannot be found. Add a height reference.",
  "flat-guide": "No perspective found (the guide looks flat). Add height references instead.",
  "relative-only": "Relative sizes only: the first character you place sets the scale. Add an eye-test reference (a character of known height, sized by eye) for true heights.",
};

export const NOTE_TEXT = {
  incomplete: "incomplete",
  "zero-height": "zero height",
  "points-overlap": "points overlap",
  "top-below-bottom": "the top line must be above the bottom line",
  "corner-order": "Mark four distinct corners in order around the rectangle.",
  "camera-unrecovered": "size ignored: camera could not be recovered from this view",
  "no-size": "no size: relative scaling",
};

/** In: solved (solvePerspective result or null).
 * Out: the panel hint for solved.needs, or "" when there is none.
 * Why: the solver returns a code; the panel shows these words. */
export function needsText(solved) {
  return solved?.needs ? NEEDS_TEXT[solved.needs] : "";
}

/** In: info ({ ok, note?, cameraHeightM? } from solved.elementInfo, or undefined).
 * Out: the guide-row hint, or "" when there is none.
 * Why: the camera-height note carries a number that is formatted here. */
export function noteText(info) {
  if (!info?.note) return "";
  if (info.note === "camera-height") return `camera ≈ ${info.cameraHeightM.toFixed(2)} m up`;
  return NOTE_TEXT[info.note];
}
