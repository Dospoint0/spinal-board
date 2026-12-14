// Desktop and build-time filesystem adapter for the shared library scanner.
import { readdirSync, existsSync, openSync, readSync, closeSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { createLibraryScanner } from "../src/library/library-scan.js";

function list(fsDir) {
  const files = [];
  const dirs = [];
  let entries = [];
  try {
    entries = readdirSync(fsDir, { withFileTypes: true });
  } catch {
    return { files, dirs };
  }
  for (const e of entries) {
    if (e.name.startsWith(".")) continue;
    let dir = e.isDirectory();
    if (e.isSymbolicLink()) {
      try {
        dir = readdirSync(join(fsDir, e.name)) && true;
      } catch {
        dir = false;
      }
    }
    (dir ? dirs : files).push(e.name);
  }
  files.sort();
  dirs.sort();
  return { files, dirs };
}

/** Read only the first bytes of a file as utf8 (cheap content sniffing). */
function fileHead(fsPath, max = 1024) {
  let fd;
  try {
    fd = openSync(fsPath, "r");
    const buf = Buffer.alloc(max);
    const n = readSync(fd, buf, 0, max, 0);
    return buf.subarray(0, n).toString("utf8");
  } catch {
    return "";
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

const scan = createLibraryScanner({ list, fileHead, join });

export function scanContentRoot(contentDir) {
  return existsSync(contentDir)
    ? scan(contentDir, basename(resolve(contentDir)) || "library")
    : { characters: [], warnings: [] };
}
