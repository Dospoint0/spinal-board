/**
 * height-text.js: display text for character poses, heights and lengths in the perspective tool.
 *
 * INDEX
 *   POSE_LABELS   pose band id -> label shown under the scale control
 *   poseLabel     label for a character scale
 *   formatHeight  "5′6″" or "168 cm"
 *   formatLength  like formatHeight, but metres from 10 m up in metric
 *
 * NOTES
 *   The numbers come from src/guides/ (poseBand, cmToFtIn); only the wording lives here.
 */
import { poseBand, cmToFtIn } from "../../../guides/perspective.js";

export const POSE_LABELS = {
  lying: "lying down",
  sitting: "sitting",
  leaning: "leaning",
  standing: "standing",
  tiptoe: "on tiptoes / in high heels",
  elevated: "jumping / midair / elevated",
  stilts: "S T I L T S",
};

/** In: scale (number, clamped like the character-scale slider).
 * Out: pose label string, e.g. "sitting" for 0.25.
 * Why: guides/ decides the band; the words shown to the user live in the editor. */
export function poseLabel(scale) {
  return POSE_LABELS[poseBand(scale)];
}

/** In: cm (number), units ("imperial" | "metric").
 * Out: "5′6″" (inches rounded to 0.5) or "168 cm"; "—" when cm is not finite.
 * Why: one formatter for every height readout, so they stay consistent. */
export function formatHeight(cm, units = "imperial") {
  if (!Number.isFinite(cm)) return "—";
  if (units === "metric") return `${Math.round(cm)} cm`;
  const { ft, inch } = cmToFtIn(cm);
  return `${ft}′${Number.isInteger(inch) ? inch : inch.toFixed(1)}″`;
}

/** In: cm (number), units ("imperial" | "metric").
 * Out: as formatHeight, but metric lengths of 10 m or more read "12.50 m".
 * Why: ground-rectangle sizes can be much larger than character heights. */
export function formatLength(cm, units = "imperial") {
  if (!Number.isFinite(cm)) return "—";
  if (units === "metric") return cm >= 1000 ? `${(cm / 100).toFixed(2)} m` : `${Math.round(cm)} cm`;
  return formatHeight(cm, units);
}
