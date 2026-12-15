// Запуск: node sudoku.test.js
const assert = require('node:assert');
const S = require('./sudoku.js');

const ROUNDS = 100;
for (const [level, { clues }] of Object.entries(S.LEVELS)) {
  const times = [];
  for (let n = 0; n < ROUNDS; n++) {
    const start = performance.now();
    const { puzzle, solution } = S.generate(level);
    times.push(performance.now() - start);

    for (const unit of S.UNITS) {
      assert.strictEqual(new Set(unit.map((i) => solution[i])).size, 9, 'повтор в решении');
    }
    assert(puzzle.every((v, i) => v === 0 || v === solution[i]), 'подсказка не совпала с решением');
    assert.strictEqual(S.countSolutions(puzzle), 1, 'решение не единственное');
    assert.strictEqual(puzzle.filter(Boolean).length, clues, 'не то число открытых цифр');

    const simple = S.solvableByLogic(puzzle);
    const pairs = S.solvableByLogic(puzzle, true);
    const expected = { easy: [true, true], medium: [true, true], hard: [false, true], expert: [false, false] };
    assert.deepStrictEqual([simple, pairs], expected[level], `сложность не подходит уровню ${level}`);
  }
  const average = times.reduce((a, b) => a + b) / ROUNDS;
  console.log(`${level}: ок, в среднем ${average.toFixed(1)} мс, максимум ${Math.max(...times).toFixed(1)} мс`);
}
