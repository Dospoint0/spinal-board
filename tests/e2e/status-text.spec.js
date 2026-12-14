/**
 * Unit tests (Node) for editor status wording (B-018, B-023): runtime statuses
 * and error codes must keep the exact text the editor previously displayed.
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

test("loaded and variant statuses keep their text", () => {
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
  expect(statusText({ code: "variantMissing", variant: "alt", characterId: "hero" })).toBe(
    'Variant "alt" is not available for hero.'
  );
});

test("runtime load error codes keep their exact wording", () => {
  const cases = [
    ["httpFetchFailed", { path: "a/b.skel", httpStatus: 404 }, "Cannot fetch a/b.skel (HTTP 404)"],
    ["imageLoadFailed", { url: "a/b.png" }, "Cannot load image: a/b.png"],
    ["videoLoadFailed", { url: "a/b.webm" }, "Cannot load video: a/b.webm"],
    ["spineContextMissing", {}, "SpineModel.gl must be set before load()"],
    ["gifNoFrames", { url: "a/b.gif" }, "No frames found in a/b.gif"],
    ["live2dCanvasMissing", {}, "Live2D offscreen canvas unavailable"],
    ["spineTextureLoadFailed", { path: "a/texture.png" }, "Failed to load texture image: a/texture.png"],
    ["spineVersionUnsupported", { version: "4.3.01" },
      'Unsupported Spine skeleton version "4.3.01" — Spinal Board supports Spine 3.7, 3.8, 4.0, 4.1 and 4.2 exports.'],
    ["spineVersionUnsupported", { version: null },
      'Unsupported Spine skeleton version "unknown" — Spinal Board supports Spine 3.7, 3.8, 4.0, 4.1 and 4.2 exports.'],
    ["spineRuntimeMissing", { runtime: "4.2.120" }, "Spine 4.2.120 runtime failed to load (vendor/spine-4.2.120)."],
    ["cubismScriptLoadFailed", { src: "cubism/Core/live2dcubismcore.min.js" },
      "Failed to load Cubism script: cubism/Core/live2dcubismcore.min.js"],
    ["cubismRuntimeMissing", {}, "Cubism runtime is not installed (see vendor/cubism/README.md)"],
    ["live2dMocUnreferenced", { url: "a/model.model3.json" }, "a/model.model3.json: no model (.moc3) referenced"],
    ["live2dMocFetchFailed", { path: "a/model.moc3" }, "Cannot fetch a/model.moc3"],
    ["live2dMocLoadFailed", { name: "model.moc3" }, "model.moc3: failed to load .moc3"],
    ["live2dBoundsMissing", { name: "model.moc3" }, "model.moc3: could not measure model bounds"],
    ["live2dWebglUnavailable", {}, "WebGL unavailable for Live2D offscreen canvas"],
    ["live2dTextureLoadFailed", { name: "textures/tex.png" }, "Cannot load texture textures/tex.png"],
    ["libraryFileMissing", { path: "a/b.png" }, "Missing library file: a/b.png"],
  ];
  for (const [errorCode, data, message] of cases) {
    expect(statusText({ code: "error", errorCode, ...data }), errorCode).toBe(`Error: ${message}`);
  }
});

test("native and legacy error messages keep their original text and fallback", () => {
  expect(statusText({ code: "error", errorCode: "native", message: "The operation was aborted." })).toBe(
    "Error: The operation was aborted."
  );
  expect(statusText({ code: "error", errorCode: "native", message: "" })).toBe("Error: ");
  expect(statusText({ code: "error", errorCode: "native", message: undefined })).toBe("Error: undefined");
  expect(statusText({ code: "error", message: "HTTP 404" })).toBe("Error: HTTP 404");
  expect(statusText({ code: "error", message: undefined })).toBe("Error: undefined");
});

test("no status and unknown codes give empty text", () => {
  expect(statusText(null)).toBe("");
  expect(statusText(undefined)).toBe("");
  expect(statusText({ code: "somethingNew" })).toBe("");
  expect(statusText({ code: "loading", kind: "unknownKind" })).toBe("");
  expect(statusText({ code: "loading", kind: "toString" })).toBe("");
  expect(statusText({ code: "loaded", kind: "unknownKind", url: "x" })).toBe("");
});
