/**
 * panel-fields.js: DOM building blocks shared by the perspective panel and
 * the sprite "Size & height" section.
 *
 * INDEX
 *   h             create an element with props, listeners and children
 *   heightField   height entry: ft + in, or cm
 */
import { cmToFtIn, ftInToCm } from "../../../guides/perspective.js";

/** In: tag, props ({ class, text, onX: listener, DOM properties, attributes }), children.
 * Out: the new element.
 * Why: the panels are rebuilt on every change; this keeps that code readable. */
export function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null) continue;
    if (k === "class") el.className = v;
    else if (k === "text") el.textContent = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k in el && typeof v !== "string") el[k] = v;
    else el.setAttribute(k, v);
  }
  for (const kid of kids.flat()) if (kid != null) el.append(kid);
  return el;
}

/** In: { units ("metric" | "imperial"), cm, placeholderCm, allowEmpty = false,
 *   onCommit(cm | null), title, disabled = false }.
 * Out: a <span> with the inputs, read-only when disabled.
 * Why: every height in the tool is entered the same way; empty clears when
 *   allowed, values outside 10–1500 cm are ignored. */
export function heightField({ units, cm, placeholderCm, allowEmpty = false, onCommit, title, disabled = false }) {
  const wrap = h("span", { class: "persp-height", title });
  const commit = (v) => {
    if (disabled) return;
    if (v == null) {
      if (allowEmpty) onCommit(null);
      return;
    }
    if (v > 10 && v < 1500) onCommit(v);
  };
  if (units === "metric") {
    const input = h("input", { type: "number", disabled, min: "10", max: "1500", step: "1", class: "persp-num", value: cm ? String(Math.round(cm)) : "", placeholder: placeholderCm ? String(Math.round(placeholderCm)) : "" });
    input.addEventListener("change", () => commit(input.value === "" ? null : Number(input.value)));
    wrap.append(input, h("span", { class: "persp-unit", text: "cm" }));
  } else {
    const v = cm ? cmToFtIn(cm) : null;
    const ph = placeholderCm ? cmToFtIn(placeholderCm) : null;
    const ft = h("input", { type: "number", disabled, min: "0", max: "49", step: "1", class: "persp-num", value: v ? String(v.ft) : "", placeholder: ph ? String(ph.ft) : "" });
    const inch = h("input", { type: "number", disabled, min: "0", max: "11.5", step: "0.5", class: "persp-num", value: v ? String(v.inch) : "", placeholder: ph ? String(ph.inch) : "" });
    const onChange = () => {
      if (ft.value === "" && inch.value === "") return commit(null);
      commit(ftInToCm(ft.value || 0, inch.value || 0));
    };
    ft.addEventListener("change", onChange);
    inch.addEventListener("change", onChange);
    wrap.append(ft, h("span", { class: "persp-unit", text: "ft" }), inch, h("span", { class: "persp-unit", text: "in" }));
  }
  return wrap;
}
