#!/usr/bin/env node
// Reader A: the seeded sample of fault rows traced in full, one or two from each lane.
//   node reader-a-sample.mjs [seed]      default seed 472
// Lanes are by where the faulty code lives (reader A's grouping of the rows of faults-judged.csv that are faults).
// Severe rows are all traced and are not drawn here. Generator: mulberry32.
const LANES = {
  'core and format': [258, 291, 406, 437, 438, 441, 463],
  'scoring and other games': [312, 307, 459, 460],
  '5e shared modules': [309, 319, 321, 331, 332, 336, 340, 343, 344, 350, 351, 352, 353, 354, 356, 365, 366, 369, 371, 375, 445, 447, 453],
  '5e spells': [384, 393, 402, 405, 411, 425, 446, 448, 449, 451, 454, 455, 432, 433, 436],
  '5e classes, monsters and items': [387, 452, 358, 360, 397, 450, 456],
  '5e computer players and closing': [427, 457, 466, 420, 430, 444, 470],
  'runtime speed': [388, 462],
};
const seed = Number(process.argv[2] || 472);
function mulberry32(a) { return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const rand = mulberry32(seed);
for (const [lane, rows] of Object.entries(LANES)) {
  const n = rows.length >= 10 ? 2 : 1; const pool = [...rows]; const drawn = [];
  for (let i = 0; i < n; i++) drawn.push(pool.splice(Math.floor(rand() * pool.length), 1)[0]);
  console.log(`${lane}: ${drawn.map((d) => '#' + d).join(' ')}  (of ${rows.length})`);
}
