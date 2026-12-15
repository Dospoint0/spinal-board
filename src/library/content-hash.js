/** content-hash.js: SHA-256 helpers for conflict-safe asset writes in browser hosts. */

/** In: bytes (ArrayBuffer or typed array). Out: lowercase hex SHA-256 digest.
 * Why: compare file bytes without trusting paths or timestamps. */
export async function sha256Hex(bytes) {
  const data = bytes instanceof ArrayBuffer
    ? bytes
    : bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
