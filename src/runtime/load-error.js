/**
 * load-error.js: structured runtime load failures (internal to src/runtime/).
 *
 * INDEX
 *   RuntimeLoadFailure   error codes and their data
 *   RuntimeLoadError     throwable runtime-owned load failure
 *   loadErrorStatus      convert a thrown value to an editor-facing status
 */

/**
 * @typedef {
 *   {errorCode: "httpFetchFailed", path: string, httpStatus: number} |
 *   {errorCode: "imageLoadFailed" | "videoLoadFailed" | "gifNoFrames" | "live2dMocUnreferenced", url: string} |
 *   {errorCode: "spineContextMissing" | "live2dCanvasMissing" | "cubismRuntimeMissing" | "live2dWebglUnavailable" | "webglUnavailable"} |
 *   {errorCode: "spineTextureLoadFailed" | "live2dMocFetchFailed" | "libraryFileMissing", path: string} |
 *   {errorCode: "spineVersionUnsupported", version: string | null} |
 *   {errorCode: "spineRuntimeMissing", runtime: string} |
 *   {errorCode: "cubismScriptLoadFailed", src: string} |
 *   {errorCode: "live2dMocLoadFailed" | "live2dBoundsMissing" | "live2dTextureLoadFailed", name: string} |
 *   {errorCode: "live2dMotionFetchFailed", file: string, httpStatus: number}
 * } RuntimeLoadFailure
 */

export class RuntimeLoadError extends Error {
  /**
   * In:   failure code and its data.
   * Out:  Error with stack and machine-readable failure; message is the code for diagnostics.
   * Why:  failures must propagate through promises without owning display text.
   * @param {RuntimeLoadFailure} failure
   */
  constructor(failure) {
    super(failure.errorCode);
    this.name = "RuntimeLoadError";
    this.failure = failure;
  }
}

/**
 * In:   thrown value from a runtime load, including browser or vendor failures.
 * Out:  error status with a flat code and data; native failures retain their original message.
 * Why:  subscribers format errors without depending on exceptions or runtime wording.
 */
export function loadErrorStatus(error) {
  return error instanceof RuntimeLoadError
    ? { code: "error", ...error.failure }
    : { code: "error", errorCode: "native", message: error?.message };
}
