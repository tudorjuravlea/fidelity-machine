// path-core.mjs — a path that arrives with a lock or a request, turned into an open file
// (CONTRACT.md §Files read by path). One function, used wherever the engine hands a file's bytes
// to something else by a path it did not choose itself.
//
// openContained(baseDir, rel, { extensions, maxBytes }) answers one of:
//   { fd, file, size }     opened read-only: `file` is its real path, `size` its length in bytes.
//                          The caller reads from `fd` and closes it.
//   { directory }          the real path of a folder inside the base; never opened.
//   { missing: true }      nothing at that path.
//   { refused: reason }    'outside'    the path, or the real file behind it, is not inside the base
//                          'type'       the REAL file's extension is not in `extensions`
//                          'not-a-file' a pipe, a socket, a device
//                          'too-large'  longer than `maxBytes`
//                          'changed'    what was opened is not what is at the path after opening
//                          'unreadable' the disk refused (permissions, a name it cannot take)
//
// The order is the point. The base and the file are both resolved to real paths, and "inside" is
// path.relative on those, so a folder beside the base whose name merely starts like it is
// outside. A path that leaves the base lexically is refused before the disk is asked, so the
// answer cannot say what exists out there. The extension is read from the real path, never from
// the name asked for: a link called hero.png that points at .env is a .env. Only a regular file
// is opened (a pipe would wait for a writer), and after opening the descriptor must be the file
// the real path still names: a file or a link swapped in during the open is refused.
//
// What this does not close. Node cannot open a path one folder at a time, so a folder on the
// path that is swapped for a link and swapped back around the open call is not seen. A hard link
// to a file elsewhere is a regular file inside the base by every test here. `maxBytes` is the
// size when opened; a caller that reads reads that many bytes, not the file's later length.
//
// Self-contained on purpose: it uses nothing but `fs` and `path` under those names, because
// motion.mjs copies this function's source into the server of a packed deck.

import fs from 'node:fs';
import path from 'node:path';

export function openContained(baseDir, rel, { extensions, maxBytes }) {
  const within = (dir, p) => {
    const r = path.relative(dir, p);
    return r === '' || (r !== '..' && !r.startsWith(`..${path.sep}`) && !path.isAbsolute(r));
  };
  let fd;
  try {
    const base = fs.realpathSync(baseDir);
    const asked = path.resolve(base, rel);
    if (!within(base, asked)) return { refused: 'outside' };
    let real;
    try { real = fs.realpathSync(asked); } catch (e) {
      if (e.code === 'ENOENT' || e.code === 'ENOTDIR') return { missing: true };
      throw e;
    }
    if (!within(base, real)) return { refused: 'outside' };
    const before = fs.lstatSync(real);
    if (before.isDirectory()) return { directory: real };
    if (!before.isFile()) return { refused: 'not-a-file' };
    if (!extensions.includes(path.extname(real).toLowerCase())) return { refused: 'type' };
    fd = fs.openSync(real, 'r');
    const opened = fs.fstatSync(fd, { bigint: true });
    const now = fs.lstatSync(real, { bigint: true });
    const same = opened.isFile() && opened.dev === now.dev && opened.ino === now.ino && fs.realpathSync(real) === real;
    const refused = !same ? 'changed' : opened.size > maxBytes ? 'too-large' : null;
    if (refused) { fs.closeSync(fd); return { refused }; }
    return { fd, file: real, size: Number(opened.size) };
  } catch {
    if (fd !== undefined) { try { fs.closeSync(fd); } catch { /* already closed */ } }
    return { refused: 'unreadable' };
  }
}
