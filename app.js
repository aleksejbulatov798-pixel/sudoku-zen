// Интерфейс игры и связь с Telegram.
const $ = (id) => document.getElementById(id);
const SAVE_KEY = 'sudoku-save';
const BEST_KEY = 'sudoku-best';

// ---------- Хранилище: данные лежат в памяти браузера на этом устройстве ----------
const store = {
  get(key) {
    try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
  },
  set(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* память недоступна, играем без сохранения */ }
  },
  remove(key) {
    try { localStorage.removeItem(key); } catch { /* то же самое */ }
  },
};

// ---------- Telegram ----------
// Скрипт Telegram грузится отдельно: если он недоступен, игра всё равно запустится.
let tg = null;

function loadTelegram() {
  const script = document.createElement('script');
  script.src = 'https://telegram.org/js/telegram-web-app.js';
  script.onload = () => {
    const app = window.Telegram?.WebApp;
    if (!app || app.platform === 'unknown') return; // открыто в обычном браузере
    tg = app;
    tg.ready();
    tg.expand();
    if (tg.isVersionAtLeast('7.7')) tg.disableVerticalSwipes(); // чтобы свайп не закрывал игру
    if (tg.isVersionAtLeast('6.1')) {
      tg.BackButton.onClick(showMenu);
      $('back').hidden = true; // вместо неё работает кнопка «Назад» самого Telegram
      if (!$('game').hidden) tg.BackButton.show();
    }
    tg.onEvent('themeChanged', applyTheme);
    applyTheme();
  };
  document.head.append(script);
}

const systemDark = window.matchMedia('(prefers-color-scheme: dark)');

function applyTheme() {
  const dark = tg ? tg.colorScheme === 'dark' : systemDark.matches;
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  if (tg?.isVersionAtLeast('6.1')) {
    const bg = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
    tg.setBackgroundColor(bg);
    if (tg.isVersionAtLeast('6.9')) tg.setHeaderColor(bg);
  }
}

function buzz(kind) {
  if (!tg?.isVersionAtLeast('6.1')) return;
  if (kind === 'tap') tg.HapticFeedback.selectionChanged();
  else tg.HapticFeedback.notificationOccurred(kind); // 'error' или 'success'
}

// ---------- Состояние ----------
// game: level, puzzle, solution, values, notes (битовые маски), seconds, mistakes, history
let game = null;
let selected = -1;
let notesMode = false;

const formatTime = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const save = () => { if (game) store.set(SAVE_KEY, game); };

// ---------- Экраны ----------
function showMenu() {
  save();
  game = null;
  $('win').close();
  $('game').hidden = true;
  $('menu').hidden = false;
  if (tg?.isVersionAtLeast('6.1')) tg.BackButton.hide();
  renderMenu();
}

function renderMenu() {
  const saved = store.get(SAVE_KEY);
  const best = store.get(BEST_KEY) || {};
  $('resume').hidden = !saved;
  if (saved) {
    $('resume-info').textContent = `${Sudoku.LEVELS[saved.level].name}, ${formatTime(saved.seconds)}`;
  }
  $('levels').replaceChildren(...Object.entries(Sudoku.LEVELS).map(([id, level]) => {
    const button = document.createElement('button');
    const info = document.createElement('small');
    info.textContent = best[id] ? `рекорд ${formatTime(best[id])}` : `открыто цифр: ${level.clues}`;
    button.append(level.name, info);
    button.onclick = () => newGame(id);
    return button;
  }));
}

function newGame(level) {
  const { puzzle, solution } = Sudoku.generate(level);
  openGame({
    level, puzzle, solution,
    values: [...puzzle],
    notes: Array(81).fill(0),
    seconds: 0,
    mistakes: 0,
    history: [],
  });
}

function openGame(state) {
  game = state;
  selected = -1;
  notesMode = false;
  $('menu').hidden = true;
  $('game').hidden = false;
  $('level-name').textContent = Sudoku.LEVELS[game.level].name;
  if (tg?.isVersionAtLeast('6.1')) tg.BackButton.show();
  save();
  render();
}

// ---------- Ходы ----------
function remember() {
  game.history.push({ values: [...game.values], notes: [...game.notes] });
  if (game.history.length > 100) game.history.shift();
}

// Менять можно только пустые клетки и свои ошибки.
const canEdit = () => game && selected >= 0 && game.values[selected] !== game.solution[selected];

function enterDigit(d) {
  if (!canEdit()) return;
  const bit = 1 << (d - 1);

  if (notesMode) {
    if (game.values[selected]) return;
    remember();
    game.notes[selected] ^= bit;
    buzz('tap');
  } else {
    if (game.values[selected] === d) return;
    remember();
    game.values[selected] = d;
    game.notes[selected] = 0;
    if (d === game.solution[selected]) {
      for (const p of Sudoku.PEERS[selected]) game.notes[p] &= ~bit;
      buzz('tap');
    } else {
      game.mistakes++;
      buzz('error');
    }
  }
  save();
  render();
  if (game.values.every((v, i) => v === game.solution[i])) finish();
}

function erase() {
  if (!canEdit() || (!game.values[selected] && !game.notes[selected])) return;
  remember();
  game.values[selected] = 0;
  game.notes[selected] = 0;
  save();
  render();
}

function undo() {
  const last = game?.history.pop();
  if (!last) return;
  Object.assign(game, last);
  save();
  render();
}

function finish() {
  const { level, seconds, mistakes } = game;
  const best = store.get(BEST_KEY) || {};
  const record = !best[level] || seconds < best[level];
  if (record) store.set(BEST_KEY, { ...best, [level]: seconds });
  store.remove(SAVE_KEY);
  game = null;
  buzz('success');
  $('win-text').textContent =
    `Время ${formatTime(seconds)}, ошибок: ${mistakes}.${record ? ' Это ваш рекорд.' : ''}`;
  $('again').onclick = () => { $('win').close(); newGame(level); };
  $('win').showModal();
}

// ---------- Отрисовка ----------
const cells = Array.from({ length: 81 }, (_, i) => {
  const cell = document.createElement('button');
  const row = Sudoku.rowOf(i);
  const col = Sudoku.colOf(i);
  cell.className = 'cell';
  if (col === 2 || col === 5) cell.classList.add('thick-right');
  if (row === 2 || row === 5) cell.classList.add('thick-bottom');
  if (col === 8) cell.classList.add('last-col');
  if (row === 8) cell.classList.add('last-row');
  cell.onclick = () => { if (game) { selected = i; render(); } };
  return cell;
});

const padButtons = Array.from({ length: 9 }, (_, n) => {
  const button = document.createElement('button');
  button.onclick = () => enterDigit(n + 1);
  return button;
});

function drawNotes(cell, mask) {
  const marks = document.createElement('span');
  marks.className = 'marks';
  for (let d = 1; d <= 9; d++) {
    const mark = document.createElement('span');
    mark.textContent = mask & (1 << (d - 1)) ? d : '';
    marks.append(mark);
  }
  cell.replaceChildren(marks);
}

function render() {
  const { values, notes, puzzle, solution } = game;
  const active = selected >= 0 ? values[selected] : 0;

  cells.forEach((cell, i) => {
    const value = values[i];
    const wrong = value !== 0 && value !== solution[i];
    if (!value && notes[i]) drawNotes(cell, notes[i]);
    else cell.textContent = value || '';
    cell.classList.toggle('given', puzzle[i] !== 0);
    cell.classList.toggle('selected', i === selected);
    cell.classList.toggle('peer', selected >= 0 && Sudoku.PEERS[selected].includes(i));
    cell.classList.toggle('same', active !== 0 && value === active && i !== selected);
    cell.classList.toggle('error', wrong);
    cell.setAttribute('aria-label',
      `Строка ${Sudoku.rowOf(i) + 1}, столбец ${Sudoku.colOf(i) + 1}, ${value || 'пусто'}${wrong ? ', ошибка' : ''}`);
  });

  padButtons.forEach((button, n) => {
    const left = 9 - values.filter((v, i) => v === n + 1 && v === solution[i]).length;
    const small = document.createElement('small');
    small.textContent = left;
    button.replaceChildren(String(n + 1), small);
    button.disabled = left === 0;
    button.setAttribute('aria-label', `Цифра ${n + 1}, осталось ${left}`);
  });

  $('undo').disabled = game.history.length === 0;
  $('notes').setAttribute('aria-pressed', notesMode);
  $('mistakes').textContent = game.mistakes ? `✕ ${game.mistakes}` : '';
  $('mistakes').setAttribute('aria-label', `Ошибок: ${game.mistakes}`);
  $('timer').textContent = formatTime(game.seconds);
}

// ---------- Запуск ----------
$('board').append(...cells);
$('pad').append(...padButtons);
$('resume').onclick = () => openGame(store.get(SAVE_KEY));
$('back').onclick = showMenu;
$('to-menu').onclick = showMenu;
$('undo').onclick = undo;
$('erase').onclick = erase;
$('notes').onclick = () => { notesMode = !notesMode; render(); };
$('win').addEventListener('cancel', (e) => { e.preventDefault(); showMenu(); });

document.addEventListener('keydown', (e) => {
  if (!game || e.ctrlKey || e.metaKey || e.altKey) return;
  const move = { ArrowUp: -9, ArrowDown: 9, ArrowLeft: -1, ArrowRight: 1 }[e.key];
  if (move) {
    e.preventDefault();
    selected = selected < 0 ? 40 : (selected + move + 81) % 81;
    cells[selected].focus();
    render();
  } else if (/^[1-9]$/.test(e.key)) enterDigit(Number(e.key));
  else if (e.key === 'Backspace' || e.key === 'Delete') erase();
});

// Таймер идёт, только когда игра на экране.
setInterval(() => {
  if (!game || document.hidden) return;
  game.seconds++;
  $('timer').textContent = formatTime(game.seconds);
  if (game.seconds % 5 === 0) save();
}, 1000);
document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });

systemDark.addEventListener('change', applyTheme);
applyTheme();
renderMenu();
loadTelegram();
