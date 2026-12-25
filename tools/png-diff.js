// How many points differ between two pictures of a screen, the bottom bar with
// its clock left out: for contact-sheet.js --changed. Run as a worker: it gets
// pairs of files and answers with a number for each (-1: not the same size, or
// one is missing).
'use strict';
const { readPng } = require('./png.js');
function diff(a, b) {
  let A, B; try { A = readPng(a); B = readPng(b); } catch (e) { return -1; }
  if (A.w !== B.w || A.h !== B.h) return -1;
  let n = 0;
  for (let i = 0, end = A.w * Math.round(A.h * 0.915); i < end; i++) if (Math.abs(A.g[i] - B.g[i]) > 64) n++;
  return n;
}
module.exports = { diff };
const w = require('worker_threads');
if (!w.isMainThread && w.workerData && w.workerData.pairs) w.parentPort.postMessage(w.workerData.pairs.map((p) => diff(p[0], p[1])));
