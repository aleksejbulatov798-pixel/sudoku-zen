// Логика судоку без интерфейса: генерация поля и поиск решения.
// Поле — массив из 81 числа по строкам, 0 означает пустую клетку.
// Набор возможных цифр хранится битовой маской: бит 0 — цифра 1, бит 8 — цифра 9.
const Sudoku = (() => {
  const ALL = 0x1ff;

  const LEVELS = {
    easy: { name: 'Лёгкий', clues: 40 },
    medium: { name: 'Средний', clues: 32 },
    hard: { name: 'Сложный', clues: 26 },
  };

  const rowOf = (i) => Math.floor(i / 9);
  const colOf = (i) => i % 9;
  const boxOf = (i) => Math.floor(rowOf(i) / 3) * 3 + Math.floor(colOf(i) / 3);

  // 27 групп: 9 строк, 9 столбцов, 9 квадратов.
  const UNITS = [];
  for (let k = 0; k < 9; k++) {
    for (const of of [rowOf, colOf, boxOf]) {
      UNITS.push([...Array(81).keys()].filter((i) => of(i) === k));
    }
  }

  // Соседи клетки: все, с кем она не может иметь одинаковую цифру.
  const PEERS = [...Array(81).keys()].map((i) => [
    ...new Set(UNITS.filter((u) => u.includes(i)).flat().filter((j) => j !== i)),
  ]);

  const bitCount = (m) => {
    let n = 0;
    for (; m; m &= m - 1) n++;
    return n;
  };
  const digitOf = (bit) => 32 - Math.clz32(bit);

  function shuffle(list) {
    const a = [...list];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function candidates(grid, i) {
    let used = 0;
    for (const p of PEERS[i]) if (grid[p]) used |= 1 << (grid[p] - 1);
    return ALL & ~used;
  }

  // Перебор с возвратом. Каждый раз берём клетку с наименьшим числом вариантов.
  // Останавливается, когда найдено limit решений.
  function search(grid, limit, onSolution) {
    let found = 0;
    const step = () => {
      let best = -1;
      let bestMask = 0;
      let bestCount = 10;
      for (let i = 0; i < 81; i++) {
        if (grid[i]) continue;
        const mask = candidates(grid, i);
        const count = bitCount(mask);
        if (count === 0) return false;
        if (count < bestCount) {
          [best, bestMask, bestCount] = [i, mask, count];
          if (count === 1) break;
        }
      }
      if (best === -1) {
        found++;
        if (onSolution) onSolution([...grid]);
        return found >= limit;
      }
      const digits = [];
      for (let d = 1; d <= 9; d++) if (bestMask & (1 << (d - 1))) digits.push(d);
      for (const d of shuffle(digits)) {
        grid[best] = d;
        const stop = step();
        grid[best] = 0;
        if (stop) return true;
      }
      return false;
    };
    step();
    return found;
  }

  function solve(puzzle) {
    let result = null;
    search([...puzzle], 1, (s) => (result = s));
    return result;
  }

  const countSolutions = (puzzle, limit = 2) => search([...puzzle], limit);

  // Решается ли поле простыми приёмами, без догадок:
  // в клетке осталась одна цифра или цифре осталась одна клетка в группе.
  function solvableBySingles(puzzle) {
    const grid = [...puzzle];
    let left = grid.filter((v) => !v).length;
    while (left > 0) {
      let placed = 0;
      for (let i = 0; i < 81; i++) {
        if (grid[i]) continue;
        const mask = candidates(grid, i);
        if (bitCount(mask) === 1) {
          grid[i] = digitOf(mask);
          placed++;
        }
      }
      for (const unit of UNITS) {
        for (let d = 1; d <= 9; d++) {
          if (unit.some((i) => grid[i] === d)) continue;
          const spots = unit.filter((i) => !grid[i] && candidates(grid, i) & (1 << (d - 1)));
          if (spots.length === 1) {
            grid[spots[0]] = d;
            placed++;
          }
        }
      }
      if (!placed) return false;
      left -= placed;
    }
    return true;
  }

  // Берём готовое решение и убираем цифры по одной, пока поле остаётся честным.
  function dig(solution, clues, isFair) {
    const puzzle = [...solution];
    let left = 81;
    for (const i of shuffle(puzzle.keys())) {
      if (left <= clues) break;
      const digit = puzzle[i];
      puzzle[i] = 0;
      if (isFair(puzzle)) left--;
      else puzzle[i] = digit;
    }
    return { puzzle, left };
  }

  // Лёгкий и средний всегда решаются простыми приёмами.
  // Для сложного ищем поле, где простых приёмов не хватает, но решение одно.
  function generate(level) {
    const { clues } = LEVELS[level];
    const hard = level === 'hard';
    const isFair = hard ? (p) => countSolutions(p) === 1 : solvableBySingles;
    let best = null;
    for (let attempt = 0; attempt < 30; attempt++) {
      const solution = solve(Array(81).fill(0));
      const { puzzle, left } = dig(solution, clues, isFair);
      if (!best || left < best.left) best = { puzzle, solution, left };
      if (left <= clues && (!hard || !solvableBySingles(puzzle))) {
        return { puzzle, solution };
      }
    }
    return { puzzle: best.puzzle, solution: best.solution };
  }

  return { LEVELS, UNITS, PEERS, rowOf, colOf, boxOf, solve, countSolutions, solvableBySingles, generate };
})();

// Нужно только для тестов в Node.js, в браузере этой переменной нет.
if (typeof module !== 'undefined') module.exports = Sudoku;
