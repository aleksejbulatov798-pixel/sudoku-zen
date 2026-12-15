// Запуск: node sudoku.test.js
const assert = require('node:assert');
const S = require('./sudoku.js');

const ROUNDS = 100;
for (const level of Object.keys(S.LEVELS)) {
  let max = 0;
  let total = 0;
  let simple = 0;
  const clues = {};
  for (let n = 0; n < ROUNDS; n++) {
    const start = performance.now();
    const { puzzle, solution } = S.generate(level);
    const ms = performance.now() - start;
    max = Math.max(max, ms);
    total += ms;

    for (const unit of S.UNITS) {
      assert.strictEqual(new Set(unit.map((i) => solution[i])).size, 9, 'повтор в решении');
    }
    assert(puzzle.every((v, i) => v === 0 || v === solution[i]), 'подсказка не совпала с решением');
    assert.strictEqual(S.countSolutions(puzzle), 1, 'решение не единственное');
    if (S.solvableBySingles(puzzle)) simple++;
    const c = puzzle.filter(Boolean).length;
    clues[c] = (clues[c] || 0) + 1;
  }
  if (level !== 'hard') assert.strictEqual(simple, ROUNDS, 'уровень требует сложных приёмов');
  console.log(level, 'ok | подсказок:', clues, '| простыми приёмами:', simple,
    '| мс в среднем:', (total / ROUNDS).toFixed(1), 'максимум:', max.toFixed(1));
}
