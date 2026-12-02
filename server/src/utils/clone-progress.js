// How far a `git clone --progress` has come, as one number from 1 to 99, read from what git itself prints.
//
// The phone app shows it while a project's code is downloaded to the cloud computer for the AI (owner, 2026-12-02:
// "show the download to Classgrid cloud, stepped, with the number 1 to 100"; routes/ide.routes.js POST
// /projects/:id/open with progress: true). Nothing here is guessed from time: every number comes from a line git
// printed. 100 is never given here: the route says "ready" itself once the code is really there.
//
// git prints its progress as lines that rewrite themselves (parts separated by \r), in this order:
//   remote: Counting objects:  45% (9/20)
//   remote: Compressing objects: 100% (18/18), done.
//   Receiving objects:  45% (450/1000), 1.20 MiB | 2.00 MiB/s
//   Resolving deltas:  30% (3/10)
//   Updating files:  80% (800/1000)          (only a big repo shows this one)
// Each kind of line has its own part of the whole, so the number only ever goes up. Receiving is by far the longest
// part of a download, so it gets most of the room.
const PARTS = [
  [/Counting objects:\s+(\d{1,3})%/g, 2, 5],
  [/Compressing objects:\s+(\d{1,3})%/g, 5, 10],
  [/Receiving objects:\s+(\d{1,3})%/g, 10, 80],
  [/Resolving deltas:\s+(\d{1,3})%/g, 80, 92],
  [/Updating files:\s+(\d{1,3})%/g, 92, 99],
];

/** The furthest point any progress line in `text` reaches (1 to 99), or 0 when it has none. */
export function cloneProgressPercent(text) {
  let best = 0;
  const s = String(text || "");
  for (const [pattern, from, to] of PARTS) {
    pattern.lastIndex = 0;
    let m;
    while ((m = pattern.exec(s))) {
      const part = Math.min(Math.max(Number(m[1]) || 0, 0), 100);
      best = Math.max(best, Math.round(from + ((to - from) * part) / 100));
    }
  }
  return best;
}

/**
 * Follows a clone as its output arrives in pieces. add(piece) gives the number so far: it never goes down, and a
 * line cut in two between pieces is still read (the end of the last piece is kept).
 */
export function makeCloneProgress(start = 1) {
  let best = Math.min(Math.max(Number(start) || 1, 1), 99);
  let tail = "";
  return {
    add(piece) {
      const text = tail + String(piece ?? "");
      tail = text.slice(-120);
      best = Math.max(best, cloneProgressPercent(text));
      return best;
    },
    get percent() {
      return best;
    },
  };
}
