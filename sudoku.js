// Логика судоку без интерфейса: генерация поля и поиск решения.
// Поле — массив из 81 числа по строкам, 0 означает пустую клетку.
// Набор возможных цифр хранится битовой маской: бит 0 — цифра 1, бит 8 — цифра 9.
const Sudoku = (() => {
  const ALL = 0x1ff;

  const LEVELS = {
    easy: { name: 'Лёгкий', clues: 40 },
    medium: { name: 'Средний', clues: 32 },
    hard: { name: 'Сложный', clues: 26 },
    expert: { name: 'Эксперт', clues: 24 },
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

  // Решается ли поле логикой, без догадок. Простые приёмы: в клетке осталась
  // одна цифра или цифре осталась одна клетка в группе.
  // С pairs = true добавляются пары и пересечения строк с квадратами.
  function solvableByLogic(puzzle, pairs = false) {
    const grid = [...puzzle];
    const cand = grid.map((v, i) => (v ? 0 : candidates(grid, i)));
    let left = grid.filter((v) => !v).length;

    const place = (i, bit) => {
      grid[i] = digitOf(bit);
      cand[i] = 0;
      for (const p of PEERS[i]) cand[p] &= ~bit;
      left--;
    };

    while (left > 0) {
      let changed = false;
      for (let i = 0; i < 81; i++) {
        if (!grid[i] && bitCount(cand[i]) === 1) {
          place(i, cand[i]);
          changed = true;
        }
      }
      for (const unit of UNITS) {
        for (let bit = 1; bit <= ALL; bit <<= 1) {
          const spots = unit.filter((i) => cand[i] & bit);
          if (spots.length === 1) {
            place(spots[0], bit);
            changed = true;
          }
        }
      }
      if (!changed && pairs) changed = removeByPairs(cand);
      if (!changed) return false;
    }
    return true;
  }

  // Вычёркивает варианты более сложными приёмами. Возвращает true, если что-то вычеркнул.
  function removeByPairs(cand) {
    let changed = false;
    const keep = (i, mask) => {
      if (cand[i] & ~mask) {
        cand[i] &= mask;
        changed = true;
      }
    };
    for (const unit of UNITS) {
      const spotsOf = [];
      for (let bit = 1; bit <= ALL; bit <<= 1) {
        const spots = unit.filter((i) => cand[i] & bit);
        spotsOf.push({ bit, spots });
        if (spots.length < 2) continue;
        // Все места цифры лежат ещё и в другой группе: в остальной её части цифры нет.
        for (const other of UNITS) {
          if (other === unit || !spots.every((i) => other.includes(i))) continue;
          for (const i of other) if (!spots.includes(i)) keep(i, ALL & ~bit);
        }
      }
      // Две клетки с одной и той же парой цифр.
      for (const a of unit) {
        if (bitCount(cand[a]) !== 2) continue;
        const b = unit.find((i) => i !== a && cand[i] === cand[a]);
        if (b === undefined) continue;
        for (const i of unit) if (i !== a && i !== b) keep(i, ALL & ~cand[a]);
      }
      // Две цифры, которым остались одни и те же две клетки.
      for (const x of spotsOf) {
        if (x.spots.length !== 2) continue;
        const y = spotsOf.find((o) => o !== x && String(o.spots) === String(x.spots));
        if (y) for (const i of x.spots) keep(i, x.bit | y.bit);
      }
    }
    return changed;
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

  // Подходит ли готовое поле уровню по сложности приёмов.
  const FITS = {
    easy: () => true,
    medium: () => true,
    // Простых приёмов мало, но с парами поле решается.
    hard: (p) => !solvableByLogic(p) && solvableByLogic(p, true),
    // Не хватает даже пар, хотя решение одно.
    expert: (p) => !solvableByLogic(p, true),
  };

  function generate(level) {
    const { clues } = LEVELS[level];
    const simple = level === 'easy' || level === 'medium';
    const isFair = simple ? (p) => solvableByLogic(p) : (p) => countSolutions(p) === 1;
    let best = null;
    for (let attempt = 0; attempt < 200; attempt++) {
      const solution = solve(Array(81).fill(0));
      const { puzzle, left } = dig(solution, clues, isFair);
      const fits = FITS[level](puzzle);
      if (fits && left <= clues) return { puzzle, solution };
      // Запасной вариант: сначала важна сложность, потом число цифр.
      const score = (fits ? 0 : 100) + left;
      if (!best || score < best.score) best = { puzzle, solution, score };
    }
    return { puzzle: best.puzzle, solution: best.solution };
  }

  return { LEVELS, UNITS, PEERS, rowOf, colOf, boxOf, solve, candidates, countSolutions, solvableByLogic, generate };
})();

// Нужно только для тестов в Node.js, в браузере этой переменной нет.
if (typeof module !== 'undefined') module.exports = Sudoku;
