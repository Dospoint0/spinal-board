/**
 * guide-elements.js: the shape of user-marked guide elements: their point
 * slots, validation of a stored guide set, building elements from clicked
 * points, and converting their points to frame px for the solver.
 *
 * INDEX
 *   GUIDE_POINT_PATHS       point slots of each element type ("bottom.0", "foot", ...)
 *   guidePoint              read one point slot of an element
 *   setGuidePoint           write one point slot of an element (in place)
 *   validGuideSet           whether a stored guide set is safe to use
 *   guideElementsFromPoints build the element(s) a placement kind makes from its points
 *   guideElementsInFramePx  copy elements with their points in frame px
 *
 * NOTES
 *   Elements: side { side, bottom: [p, p], top: [p, p], heightCm },
 *   post { foot, head, heightCm, pairId?, eyeTest?, label? },
 *   rect { corners: [p, p, p, p], widthCm, lengthCm }. Points are { u, v }
 *   normalised to the frame (see backdrop-frame.js).
 */
import { uvToFrame } from "./backdrop-frame.js";
import { DEFAULT_GUIDE_HEIGHT_CM } from "./perspective.js";

export const GUIDE_POINT_PATHS = {
  side: ["bottom.0", "bottom.1", "top.0", "top.1"],
  post: ["foot", "head"],
  rect: ["corners.0", "corners.1", "corners.2", "corners.3"],
};

/** In: element el, path from GUIDE_POINT_PATHS ("foot" or "corners.2").
 * Out: the point at that slot, or undefined when missing.
 * Why: one way to reach every point of every element type (drawing, dragging, solving). */
export function guidePoint(el, path) {
  const [k, i] = path.split(".");
  return i == null ? el[k] : el[k]?.[Number(i)];
}

/** In: element el, path from GUIDE_POINT_PATHS, new point value.
 * Out: no return value.
 * Why: dragging a handle moves exactly one point slot.
 * Side effects / errors: mutates el. */
export function setGuidePoint(el, path, value) {
  const [k, i] = path.split(".");
  if (i == null) el[k] = value;
  else el[k][Number(i)] = value;
}

/** In: a guide set { elements: [...] } as stored (scene, localStorage, examples).
 * Out: true when every element has a unique id, a known type and finite points.
 * Why: guides come from saved files and storage; bad data must not reach the solver. */
export function validGuideSet(guides) {
  if (!Array.isArray(guides?.elements) || guides.elements.length > 256) return false;
  const ids = new Set();
  return guides.elements.every((el) => {
    if (typeof el?.id !== "string" || ids.has(el.id) || !Object.hasOwn(GUIDE_POINT_PATHS, el.type)) return false;
    ids.add(el.id);
    if (el.type === "side" && !(el.bottom?.length === 2 && Array.isArray(el.bottom) && el.top?.length === 2 && Array.isArray(el.top))) return false;
    if (el.type === "rect" && !(el.corners?.length === 4 && Array.isArray(el.corners))) return false;
    return GUIDE_POINT_PATHS[el.type].every((path) => {
      const p = guidePoint(el, path);
      return Number.isFinite(p?.u) && Number.isFinite(p?.v);
    });
  });
}

/** In: placement kind ("side-left" | "side-right" | "post" | "two-posts" | "rect"),
 *   its points [{ u, v }] in click order, newId(prefix) -> unique id string.
 * Out: array of new elements (two for "two-posts", none for an unknown kind).
 * Why: each placement recipe maps its clicks to element slots in a fixed order. */
export function guideElementsFromPoints(kind, pts, newId) {
  if (kind === "side-left" || kind === "side-right") {
    return [{ id: newId("side"), type: "side", side: kind === "side-left" ? "left" : "right", bottom: [pts[0], pts[1]], top: [pts[2], pts[3]], heightCm: DEFAULT_GUIDE_HEIGHT_CM }];
  }
  if (kind === "post") return [{ id: newId("post"), type: "post", foot: pts[0], head: pts[1], heightCm: DEFAULT_GUIDE_HEIGHT_CM }];
  if (kind === "two-posts") {
    const pairId = newId("pair");
    return [
      { id: newId("post"), type: "post", pairId, foot: pts[0], head: pts[1], heightCm: DEFAULT_GUIDE_HEIGHT_CM },
      { id: newId("post"), type: "post", pairId, foot: pts[2], head: pts[3], heightCm: DEFAULT_GUIDE_HEIGHT_CM },
    ];
  }
  if (kind === "rect") return [{ id: newId("rect"), type: "rect", corners: pts.slice(0, 4), widthCm: null, lengthCm: null }];
  return [];
}

/** In: stored elements (points as { u, v }), frame f (backdrop-frame.js).
 * Out: new elements with the same fields, points as { x, y } frame px; inputs unchanged.
 * Why: guides are stored normalised but solvePerspective takes frame px. */
export function guideElementsInFramePx(elements, f) {
  return elements.map((el) => {
    const out = { ...el };
    for (const path of GUIDE_POINT_PATHS[el.type] || []) {
      const p = guidePoint(el, path);
      if (!p) continue;
      const [k, i] = path.split(".");
      if (i == null) out[k] = uvToFrame(p, f);
      else {
        if (out[k] === el[k]) out[k] = [...el[k]];
        out[k][Number(i)] = uvToFrame(p, f);
      }
    }
    return out;
  });
}
