// Classic ZIP, store method (no compression). Most wallpaper media is already
// compressed; retain the input Blobs and read them in chunks for CRC-32 rather
// than holding a second copy of every asset in memory. No ZIP64/data descriptors.
const MAX_U16 = 0xffff;
const MAX_U32 = 0xffffffff;
const UTF8 = 1 << 11;
const encoder = new TextEncoder();
const crcTable = Uint32Array.from({ length: 256 }, (_, i) => {
  for (let bit = 0; bit < 8; bit++) i = (i >>> 1) ^ (i & 1 ? 0xedb88320 : 0);
  return i;
});

// Reject both POSIX and Windows separators/traversal, including Windows ADS.
export function isSafeArchivePath(path) {
  return typeof path === "string" && !/[\\:\u0000-\u001f\u007f]/.test(path) &&
    path.split("/").every((part) => part && part !== "." && part !== ".." && !/[. ]$/.test(part));
}

async function checksum(blob) {
  let crc = MAX_U32;
  const reader = blob.stream().getReader();
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      for (let i = 0; i < value.length; i++) crc = (crc >>> 8) ^ crcTable[(crc ^ value[i]) & 255];
    }
  } finally {
    reader.releaseLock();
  }
  return (crc ^ MAX_U32) >>> 0;
}

function header(size, ints16, ints32) {
  const buf = new ArrayBuffer(size);
  const view = new DataView(buf);
  for (const [offset, value] of ints16) view.setUint16(offset, value, true);
  for (const [offset, value] of ints32) view.setUint32(offset, value, true);
  return buf;
}

/** Package a Map<string, Blob> as a ZIP rooted at its file entries. */
export async function storedZip(files) {
  const tooLarge = () => new Error("Wallpaper is too large for a standard ZIP (4 GiB or 65,534 files maximum)");
  if (files.size >= MAX_U16) throw tooLarge();
  let total = 22;
  const entries = [];
  for (const [path, blob] of files) {
    if (!isSafeArchivePath(path)) throw new Error(`Unsafe ZIP filename: ${path}`);
    const name = encoder.encode(path);
    if (name.length > MAX_U16) throw new Error("Wallpaper ZIP filename is too long");
    total += 30 + 46 + name.length * 2 + blob.size;
    if (total >= MAX_U32) throw tooLarge();
    entries.push({ name, blob });
  }

  const parts = [];
  const directory = [];
  let offset = 0;
  let dirSize = 0;
  for (const { name, blob } of entries) {
    const crc = await checksum(blob);
    // DOS date January 1, 1980 (earliest representable ZIP timestamp).
    parts.push(header(30, [[4, 20], [6, UTF8], [12, 33], [26, name.length]], [
      [0, 0x04034b50], [14, crc], [18, blob.size], [22, blob.size],
    ]), name, blob);
    directory.push(header(46, [[4, 20], [6, 20], [8, UTF8], [14, 33], [28, name.length]], [
      [0, 0x02014b50], [16, crc], [20, blob.size], [24, blob.size], [42, offset],
    ]), name);
    offset += 30 + name.length + blob.size;
    dirSize += 46 + name.length;
  }
  return new Blob([...parts, ...directory, header(22, [[8, files.size], [10, files.size]], [
    [0, 0x06054b50], [12, dirSize], [16, offset],
  ])], { type: "application/zip" });
}
