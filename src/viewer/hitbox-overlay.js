/**
 * hitbox-overlay.js: show bone-following shapes and capture drawing on the preview canvas.
 *
 * INDEX
 *   createHitboxOverlay   mount the outline layer and bind pointer input
 *     show                rebuild saved outlines after an edit
 *     begin / cancel      enter or leave drawing mode
 *     down / move / up / lost   sample exactly one captured pointer
 *     refresh             move outlines with the live pose
 *   stagePoint            pointer position in preview stage px
 *   outline               create one SVG path for a saved shape
 *   place                 project an outline from its bone into stage px
 */
import { MAX_VERTICES } from "../drawing/shapes.js";
import { makeHitboxShape } from "./hitbox-gesture.js";

const SVG = "http://www.w3.org/2000/svg";

/** In: stage, preview canvas, project(bone) -> affine transform, onShape(tool, shape|null) and
 *   optional pickBone(stage-px points) -> bone|null (the bone to save the finished shape on).
 * Out: { show(hitboxes), begin(tool), cancel() } for the active asset session.
 * Why: drawing state is local to this viewport; editing and asset storage don't own pointers. */
export function createHitboxOverlay({ stage, canvas, project, onShape, pickBone = () => null }) {
  // PLACEHOLDER: not designed. Minimal outlines positioned over the preview canvas.
  const layer = document.createElementNS(SVG, "svg");
  layer.dataset.viewerHitboxOverlay = "";
  layer.setAttribute("aria-hidden", "true");
  layer.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none";
  stage.append(layer);
  let outlines = [];
  let tool = null;
  let gesture = null;
  let cursorOutline = null;
  let frame = 0;
  canvas.addEventListener("pointerdown", down);
  canvas.addEventListener("pointermove", move);
  canvas.addEventListener("pointerup", up);
  canvas.addEventListener("pointercancel", lost);
  canvas.addEventListener("lostpointercapture", lost);

  /** In: saved hitboxes for the current asset. Out: replaces only the saved outlines.
   * Why: SVG nodes are reused across pose frames and rebuilt only when authored data changes. */
  function show(hitboxes) {
    for (const { element } of outlines) element.remove();
    outlines = hitboxes.map(({ bone, id, shape }) => {
      const element = outline(shape);
      element.dataset.viewerHitbox = id;
      layer.append(element);
      return { element, bone };
    });
    if (outlines.length && !frame) frame = requestAnimationFrame(refresh);
    if (!outlines.length && frame) {
      cancelAnimationFrame(frame);
      frame = 0;
    }
  }

  /** In: one tool { bone, kind, width, name }. Out: none; waits for a preview pointer.
   * Why: normal playback inspection doesn't submit drawing input. */
  function begin(nextTool) {
    cancel();
    tool = nextTool;
    canvas.style.touchAction = "none";
  }

  /** In: none. Out: drops active gesture and releases capture without committing.
   * Why: asset switches and cancelling must not leave a pending shape on another asset. */
  function cancel() {
    const pointer = gesture?.pointer;
    gesture = null;
    tool = null;
    cursorOutline?.remove();
    cursorOutline = null;
    canvas.style.touchAction = "";
    if (pointer != null && canvas.hasPointerCapture(pointer)) canvas.releasePointerCapture(pointer);
  }

  /** In: canvas pointerdown. Out: optional start with initial stage-space point.
   * Why: one primary pointer owns each gesture. */
  function down(event) {
    if (!tool || gesture || event.button !== 0 || !project(tool.bone)) return;
    const points = stagePoint(canvas, event);
    gesture = { pointer: event.pointerId, points };
    canvas.setPointerCapture(event.pointerId);
    event.preventDefault();
  }

  /** In: canvas pointermove from the captured pointer. Out: samples and previews the shape.
   * Why: intermediate positions of a freehand path matter; primitive aids only need start/end. */
  function move(event) {
    if (event.pointerId !== gesture?.pointer) return;
    const [x, y] = stagePoint(canvas, event);
    const { points } = gesture;
    const freehand = tool.kind === "lasso" || tool.kind === "stroke";
    if (!freehand || points.length >= MAX_VERTICES * 4) points.splice(freehand ? points.length - 2 : 2, 2, x, y);
    else if (x !== points.at(-2) || y !== points.at(-1)) points.push(x, y);
    const transform = project(tool.bone);
    const shape = makeHitboxShape({ ...tool, points, transform, smooth: event.altKey });
    cursorOutline?.remove();
    cursorOutline = shape && outline(shape);
    if (cursorOutline) {
      place(cursorOutline, transform);
      layer.append(cursorOutline);
    }
  }

  /** In: canvas pointerup. Out: one completed bone-local shape (or null) to the caller, with the
   *   tool's bone replaced by pickBone's choice when it has one (B-083).
   * Why: a shape becomes draft data only when the gesture is finished; it is converted into the
   *   space of the bone it will be saved on. */
  function up(event) {
    if (event.pointerId !== gesture?.pointer) return;
    move(event);
    const picked = pickBone(gesture.points);
    const current = picked && project(picked) ? { ...tool, bone: picked } : tool;
    const shape = makeHitboxShape({ ...current, points: gesture.points,
      transform: project(current.bone), smooth: event.altKey });
    cancel();
    onShape(current, shape);
  }

  /** In: pointercancel or lost capture. Out: cancels only an active matching gesture.
   * Why: an interrupted gesture should neither add a shape nor strand the UI in drawing mode. */
  function lost(event) {
    if (event.pointerId !== gesture?.pointer) return;
    const current = tool;
    cancel();
    onShape(current, null);
  }

  /** In: current saved outlines. Out: updates their transforms and requests the next pose frame.
   * Why: continuously follow the preview model, without adding work to scene/wallpaper rendering. */
  function refresh() {
    for (const { element, bone } of outlines) place(element, project(bone));
    frame = outlines.length ? requestAnimationFrame(refresh) : 0;
  }

  return { show, begin, cancel };
}

/** In: preview canvas and pointer event. Out: [x, y] in CSS layout px.
 * Why: the renderer's projector uses viewport layout dimensions rather than device pixels. */
export function stagePoint(canvas, event) {
  const bounds = canvas.getBoundingClientRect();
  return [(event.clientX - bounds.left) * canvas.clientWidth / (bounds.width || 1),
    (event.clientY - bounds.top) * canvas.clientHeight / (bounds.height || 1)];
}

/** In: a polygon or stroke. Out: native SVG outline in bone-local units.
 * Why: SVG transforms preserve both outline geometry and nonuniform bone scaling of strokes. */
function outline({ type, points, width }) {
  const dot = type === "stroke" && points.length === 2;
  const tag = dot ? "circle" : type === "polygon" ? "polygon" : "polyline";
  const element = document.createElementNS(SVG, tag);
  if (dot) {
    element.setAttribute("cx", points[0]);
    element.setAttribute("cy", points[1]);
    element.setAttribute("r", width / 2);
    element.setAttribute("fill", "currentColor");
  } else {
    element.setAttribute("points", points.join(" "));
    element.setAttribute("fill", "none");
    element.setAttribute("stroke", "currentColor");
    if (type === "stroke") {
      element.setAttribute("stroke-width", width);
      element.setAttribute("stroke-linecap", "round");
      element.setAttribute("stroke-linejoin", "round");
    } else element.setAttribute("vector-effect", "non-scaling-stroke");
  }
  return element;
}

/** In: SVG outline and affine transform, or null for a missing/inactive bone.
 * Out: projected outline or temporarily hidden node.
 * Why: unavailable bones do not have a meaningful position to display. */
function place(element, transform) {
  element.style.visibility = transform ? "" : "hidden";
  if (!transform) return;
  const { a, b, c, d, worldX, worldY } = transform;
  element.setAttribute("transform", `matrix(${a} ${c} ${b} ${d} ${worldX} ${worldY})`);
}
