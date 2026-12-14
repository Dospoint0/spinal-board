/**
 * Unit tests (Node) for the editor's status wording (B-018): every runtime
 * status object must turn back into the exact text the runtime used to emit.
 */
import { test, expect } from "playwright/test";
import { statusText } from "../../src/editor/status-text.js";

test("loading and preparing statuses keep their text", () => {
  expect(statusText({ code: "loading", kind: "spine" })).toBe("Loading\u2026");
  expect(statusText({ code: "loading", kind: "image" })).toBe("Loading image\u2026");
  expect(statusText({ code: "loading", kind: "video" })).toBe("Loading video\u2026");
  expect(statusText({ code: "loading", kind: "gif" })).toBe("Loading GIF\u2026");
  expect(statusText({ code: "loading", kind: "live2d" })).toBe("Loading Live2D\u2026");
  expect(statusText({ code: "loading", kind: "live2dModel" })).toBe("Loading Live2D model\u2026");
  expect(statusText({ code: "parsingSkeleton", version: "4.2.43", runtime: "4.2" })).toBe(
    "Parsing skeleton (Spine 4.2.43, runtime 4.2)\u2026"
  );
  expect(statusText({ code: "preparing", kind: "image" })).toBe("Preparing image\u2026");
  expect(statusText({ code: "preparing", kind: "video" })).toBe("Preparing video\u2026");
  expect(statusText({ code: "preparing", kind: "gif" })).toBe("Preparing GIF\u2026");
  expect(statusText({ code: "preparing", kind: "live2dRenderer" })).toBe("Preparing Live2D renderer\u2026");
});

test("loaded, error and variant statuses keep their text", () => {
  expect(statusText({ code: "loaded", kind: "spine", name: "hero", animations: 3 })).toBe(
    "Loaded hero \u2014 3 animation(s)"
  );
  expect(statusText({ code: "loaded", kind: "spine", name: "", animations: 0 })).toBe(
    "Loaded character \u2014 0 animation(s)"
  );
  expect(statusText({ code: "loaded", kind: "image", url: "a/b.png" })).toBe("Loaded image a/b.png");
  expect(statusText({ code: "loaded", kind: "video", url: "a/b.webm" })).toBe("Loaded video a/b.webm");
  expect(statusText({ code: "loaded", kind: "gif", url: "a/b.gif", frames: 12 })).toBe(
    "Loaded GIF a/b.gif \u2014 12 frame(s)"
  );
  expect(statusText({ code: "loaded", kind: "live2d", url: "m/model3.json" })).toBe("Loaded Live2D m/model3.json");
  expect(statusText({ code: "error", message: "HTTP 404" })).toBe("Error: HTTP 404");
  expect(statusText({ code: "error", message: undefined })).toBe("Error: undefined");
  expect(statusText({ code: "variantMissing", variant: "alt", characterId: "hero" })).toBe(
    'Variant "alt" is not available for hero.'
  );
});

test("no status and unknown codes give empty text", () => {
  expect(statusText(null)).toBe("");
  expect(statusText(undefined)).toBe("");
  expect(statusText({ code: "somethingNew" })).toBe("");
  expect(statusText({ code: "loading", kind: "unknownKind" })).toBe("");
  expect(statusText({ code: "loading", kind: "toString" })).toBe("");
  expect(statusText({ code: "loaded", kind: "unknownKind", url: "x" })).toBe("");
});
