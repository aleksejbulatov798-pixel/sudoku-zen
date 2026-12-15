// Интерфейс игры и связь с Telegram.
const $ = (id) => document.getElementById(id);
const MAX_HINTS = 3;
const MAX_MISTAKES = 3;
const LEVELS = Sudoku.LEVELS;

const THEMES = {
  auto: 'Как в Telegram',
  light: 'Мята',
  ocean: 'Океан',
  cherry: 'Вишня',
  dark: 'Тёмный лес',
  midnight: 'Полночь',
};

// Короткая запись для создания элементов: el('small', 'класс', 'текст или вложенные элементы').
function el(tag, className, ...children) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children);
  return node;
}

// ---------- Telegram ----------
// Скрипт Telegram грузится отдельно: если он недоступен, игра всё равно запустится.
let tg = null;

function loadTelegram() {
  const script = document.createElement('script');
  script.src = 'https://telegram.org/js/telegram-web-app.js';
  script.onload = () => {
    const app = window.Telegram?.WebApp;
    if (app && app.platform !== 'unknown') connectTelegram(app); // иначе открыто в обычном браузере
  };
  document.head.append(script);
}

function connectTelegram(app) {
  tg = app;
  tg.ready();
  tg.expand();
  if (tg.isVersionAtLeast('7.7')) tg.disableVerticalSwipes(); // чтобы свайп не закрывал игру
  if (tg.isVersionAtLeast('6.1')) {
    tg.BackButton.onClick(showMenu);
    // Вместо наших кнопок «Меню» работает кнопка «Назад» самого Telegram.
    for (const button of document.querySelectorAll('.to-menu')) button.hidden = true;
    if ($('menu').hidden) tg.BackButton.show();
  }
  if (tg.isVersionAtLeast('6.9')) Store.connect(tg, onCloudLoaded);
  tg.onEvent('themeChanged', applyTheme);
  applyTheme();
}

// Прогресс пришёл из облака. Начатую партию не трогаем, если аккаунт прежний.
function onCloudLoaded(accountChanged) {
  applyTheme();
  if (accountChanged) {
    game = null;
    showMenu();
  } else if (!$('menu').hidden) renderMenu();
  else if (!$('progress').hidden) renderProgress();
  else if (!$('settings').hidden) renderSettings();
}

const systemDark = window.matchMedia('(prefers-color-scheme: dark)');

function applyTheme() {
  let theme = Store.profile.settings.theme;
  if (theme === 'auto' || !THEMES[theme]) {
    const dark = tg ? tg.colorScheme === 'dark' : systemDark.matches;
    theme = dark ? 'dark' : 'light';
  }
  document.documentElement.dataset.theme = theme;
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
// game: level, puzzle, solution, values, notes (битовые маски), seconds,
//       mistakes, hints, restarted, lives, history и redo (снимки для отмены и повтора)
let game = null;
let selected = -1;
let notesMode = false;

const formatTime = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const save = () => { if (game) Store.saveGame(game); };
const isWrong = (i) => game.values[i] !== 0 && game.values[i] !== game.solution[i];
// Если подсветка выключена, игра нигде не должна выдавать, верна ли цифра.
const errorsShown = () => game.lives || Store.profile.settings.showErrors;

function changeSettings(patch) {
  Object.assign(Store.profile.settings, patch, { updated: Date.now() });
  Store.saveProfile();
}

// ---------- Экраны ----------
function showScreen(id) {
  for (const screen of document.querySelectorAll('.screen')) screen.hidden = screen.id !== id;
  window.scrollTo(0, 0);
  $('toast').hidden = true;
  if (tg?.isVersionAtLeast('6.1')) tg.BackButton[id === 'menu' ? 'hide' : 'show']();
}

function showMenu() {
  save();
  Store.flush();
  game = null;
  $('dialog').close();
  showScreen('menu');
  renderMenu();
}

function plural(n, one, few, many) {
  const form = new Intl.PluralRules('ru').select(n);
  return `${n} ${{ one, few }[form] ?? many}`;
}

function renderMenu() {
  const { profile, game: saved } = Store;
  const streak = Profile.currentStreak(profile);
  $('streak').textContent = streak ? `Серия: ${plural(streak, 'день', 'дня', 'дней')}` : '';
  $('resume').hidden = !saved;
  if (saved) $('resume-info').textContent = `${LEVELS[saved.level].name}, ${formatTime(saved.seconds)}`;

  $('levels').replaceChildren(...Object.entries(LEVELS).map(([id, level]) => {
    const open = Profile.isOpen(profile, id);
    const best = profile.best[id];
    let info = `открыто цифр: ${level.clues}`;
    if (best !== undefined) info = `рекорд ${formatTime(best)}`;
    if (!open) info = 'сначала решите сложный';
    const button = el('button', 'row', level.name, el('small', '', info));
    button.disabled = !open;
    button.onclick = () => newGame(id);
    return button;
  }));
  $('lives').setAttribute('aria-checked', profile.settings.lives);
}

function renderProgress() {
  const { profile } = Store;
  const row = (tag, values) => el('tr', '', ...values.map((v, i) => el(i ? tag : 'th', '', String(v))));
  const body = Object.entries(LEVELS).map(([id, level]) => {
    const s = profile.stats[id];
    const best = profile.best[id];
    return row('td', [
      level.name,
      s ? s.won : 0,
      s ? `${Profile.cleanPercent(s)}%` : '–',
      best === undefined ? '–' : formatTime(best),
    ]);
  });
  $('stats').replaceChildren(el('table', '',
    el('thead', '', row('th', ['', 'Решено', 'Без ошибок', 'Рекорд'])),
    el('tbody', '', ...body)));

  const done = Profile.ACHIEVEMENTS.filter((a) => profile.achievements[a.id]).length;
  $('achievements-title').textContent = `Достижения: ${done} из ${Profile.ACHIEVEMENTS.length}`;
  $('achievements').replaceChildren(...Profile.ACHIEVEMENTS.map((a) => {
    const got = profile.achievements[a.id];
    return el('div', got ? 'row' : 'row locked',
      el('span', '', a.name, el('small', '', a.text)),
      el('span', 'mark', got ? '✓' : ''));
  }));

  const format = new Intl.DateTimeFormat('ru', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const games = profile.history.map(([time, level, seconds, mistakes, hints, won, lives]) => {
    const details = [`ошибок: ${mistakes}`];
    if (hints) details.push(`подсказок: ${hints}`);
    if (lives) details.push('три ошибки');
    return el('div', 'row',
      el('span', '', `${LEVELS[level].name}${won ? '' : ', поражение'}`, el('small', '', details.join(', '))),
      el('small', '', formatTime(seconds), el('br'), format.format(time)));
  });
  $('history').replaceChildren(...(games.length ? games : [el('div', 'row locked', 'Здесь появятся законченные игры')]));
}

function renderSettings() {
  const { settings } = Store.profile;
  $('show-errors').setAttribute('aria-checked', settings.showErrors);
  $('themes').replaceChildren(...Object.entries(THEMES).map(([id, name]) => {
    const swatch = el('i', 'swatch');
    // Образец берёт цвета своей темы, а не текущей.
    for (const key of ['--bg', '--selected', '--accent', '--line-strong']) swatch.style.setProperty(key, themeColor(id, key));
    swatch.hidden = id === 'auto';
    const button = el('button', 'row', el('span', '', name), swatch);
    button.setAttribute('role', 'radio');
    button.setAttribute('aria-checked', settings.theme === id);
    button.onclick = () => { changeSettings({ theme: id }); applyTheme(); renderSettings(); };
    return button;
  }));
}

function themeColor(theme, key) {
  const root = document.documentElement;
  const current = root.dataset.theme;
  root.dataset.theme = theme;
  const value = getComputedStyle(root).getPropertyValue(key);
  root.dataset.theme = current;
  return value;
}

// ---------- Окно и короткое сообщение ----------
function showDialog({ title, text, list = [], buttons }) {
  $('dialog-title').textContent = title;
  $('dialog-text').textContent = text;
  $('dialog-list').hidden = list.length === 0;
  $('dialog-list').replaceChildren(...list.map((a) => el('li', '', `Достижение: ${a.name}`, el('small', '', a.text))));
  $('dialog-buttons').replaceChildren(...buttons.map(([label, action], i) => {
    const button = el('button', i === 0 ? 'primary' : 'text-btn', label);
    button.onclick = () => { $('dialog').close(); action?.(); };
    return button;
  }));
  $('dialog').showModal();
}

let toastTimer = null;
function toast(text) {
  $('toast').textContent = text;
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, 3000);
}

// ---------- Начало партии ----------
const newGame = (level) => startField(level, Sudoku.generate(level), false);

function startField(level, { puzzle, solution }, restarted) {
  openGame({
    level, puzzle, solution, restarted,
    values: [...puzzle],
    notes: Array(81).fill(0),
    seconds: 0,
    mistakes: 0,
    hints: 0,
    lives: Store.profile.settings.lives,
  });
  save();
}

function openGame(state) {
  // Значения по умолчанию нужны сохранениям из облака и из первой версии игры.
  game = { hints: 0, restarted: false, lives: false, ...state, history: state.history ?? [], redo: state.redo ?? [] };
  selected = -1;
  notesMode = false;
  $('level-name').textContent = LEVELS[game.level].name;
  showScreen('game');
  render();
}

function askRestart() {
  if (!game) return;
  const { level, puzzle, solution } = game;
  showDialog({
    title: 'Начать это поле заново?',
    text: 'Ваши цифры и заметки сотрутся. Повтор поля не идёт в рекорды.',
    buttons: [['Начать заново', () => startField(level, { puzzle, solution }, true)], ['Играть дальше']],
  });
}

// ---------- Ходы ----------
const snapshot = () => ({ values: [...game.values], notes: [...game.notes] });

function remember() {
  game.history.push(snapshot());
  if (game.history.length > 100) game.history.shift();
  game.redo = [];
}

function canEdit(i) {
  if (!game || i < 0 || game.puzzle[i]) return false;
  // Верную цифру нельзя испортить, но только если игрок и так видит, что она верная.
  return !errorsShown() || game.values[i] !== game.solution[i];
}

function place(i, d) {
  const filledBefore = completeUnits();
  game.values[i] = d;
  game.notes[i] = 0;
  if (!errorsShown() || !isWrong(i)) {
    for (const p of Sudoku.PEERS[i]) game.notes[p] &= ~(1 << (d - 1));
  }
  save();
  render();
  for (const unit of completeUnits()) if (!filledBefore.includes(unit)) flash(unit, i);
}

function enterDigit(d) {
  if (!canEdit(selected)) return;

  if (notesMode) {
    if (game.values[selected]) return;
    remember();
    game.notes[selected] ^= 1 << (d - 1);
    buzz('tap');
    save();
    render();
    return;
  }

  if (game.values[selected] === d) return;
  remember();
  const wrong = d !== game.solution[selected];
  if (wrong) game.mistakes++;
  buzz(wrong && errorsShown() ? 'error' : 'tap');
  place(selected, d);
  checkEnd();
}

function checkEnd() {
  if (game.lives && game.mistakes >= MAX_MISTAKES) finish(false);
  else if (game.values.every((v, i) => v === game.solution[i])) finish(true);
  else if (!errorsShown() && game.values.every(Boolean)) toast('Поле заполнено, но где-то есть ошибка');
}

function erase() {
  if (!canEdit(selected) || (!game.values[selected] && !game.notes[selected])) return;
  remember();
  game.values[selected] = 0;
  game.notes[selected] = 0;
  save();
  render();
}

// Отмена и повтор: снимок уходит из одной стопки, а текущее поле ложится в другую.
function travel(from, to) {
  const state = game?.[from].pop();
  if (!state) return;
  game[to].push(snapshot());
  Object.assign(game, state);
  save();
  render();
}

function autoNotes() {
  if (!game) return;
  remember();
  game.notes = game.values.map((v, i) => (v ? 0 : Sudoku.candidates(game.values, i)));
  save();
  render();
}

// Открывает выбранную клетку, а если она уже решена, то случайную нерешённую.
function useHint() {
  if (!game || game.hints >= MAX_HINTS) return;
  const unsolved = game.values.flatMap((v, i) => (v === game.solution[i] ? [] : [i]));
  if (!unsolved.includes(selected)) selected = unsolved[Math.floor(Math.random() * unsolved.length)];
  remember();
  game.hints++;
  buzz('tap');
  place(selected, game.solution[selected]);
  checkEnd();
}

// ---------- Конец партии ----------
function finish(won) {
  const { level, puzzle, solution, seconds, mistakes, hints } = game;
  const result = Profile.record(Store.profile, { ...game, won });
  Store.saveProfile();
  Store.saveGame(null);
  Store.flush();
  game = null;
  buzz(won ? 'success' : 'error');

  const again = ['Новое поле', () => newGame(level)];
  const menu = ['В меню', showMenu];
  if (!won) {
    showDialog({
      title: 'Три ошибки',
      text: `Игра окончена. Вы продержались ${formatTime(seconds)}.`,
      buttons: [again, ['Попробовать это же поле', () => startField(level, { puzzle, solution }, true)], menu],
    });
    return;
  }

  let title = 'Решено!';
  let text = `Время ${formatTime(seconds)}, ошибок: ${mistakes}`;
  if (hints) text += `, подсказок: ${hints}`;
  text += '.';
  if (result.record && result.previous !== undefined) {
    title = 'Новый рекорд!';
    text += ` Прошлый был ${formatTime(result.previous)}.`;
  } else if (result.record) {
    text += ' Это ваш первый рекорд на этом уровне.';
  }
  flash([...Array(81).keys()], selected);
  // Даём волне пройти по полю. Если за это время вышли в меню, окно не нужно.
  setTimeout(() => {
    if (!$('game').hidden && !game) showDialog({ title, text, list: result.unlocked, buttons: [again, menu] });
  }, 1100);
}

// ---------- Отрисовка ----------
const cells = Array.from({ length: 81 }, (_, i) => {
  const cell = el('button', 'cell');
  const row = Sudoku.rowOf(i);
  const col = Sudoku.colOf(i);
  if (col === 2 || col === 5) cell.classList.add('thick-right');
  if (row === 2 || row === 5) cell.classList.add('thick-bottom');
  if (col === 8) cell.classList.add('last-col');
  if (row === 8) cell.classList.add('last-row');
  cell.onclick = () => { if (game) { selected = i; render(); } };
  return cell;
});

const padButtons = Array.from({ length: 9 }, (_, n) => {
  const button = el('button');
  button.onclick = () => enterDigit(n + 1);
  return button;
});

// Заполненные строки, столбцы и квадраты.
function completeUnits() {
  return Sudoku.UNITS.filter((unit) => (errorsShown()
    ? unit.every((i) => game.values[i] === game.solution[i])
    : new Set(unit.map((i) => game.values[i]).filter(Boolean)).size === 9));
}

// Волна от последней поставленной цифры.
function flash(unit, from) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const color = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim();
  for (const i of unit) {
    const distance = Math.abs(Sudoku.rowOf(i) - Sudoku.rowOf(from)) + Math.abs(Sudoku.colOf(i) - Sudoku.colOf(from));
    cells[i].animate(
      [{}, { backgroundColor: color, transform: 'scale(.9)' }, {}],
      { duration: 420, delay: distance * 35, easing: 'ease-out' },
    );
  }
}

function drawNotes(cell, mask, active) {
  const marks = el('span', 'marks');
  for (let d = 1; d <= 9; d++) {
    const on = mask & (1 << (d - 1));
    marks.append(el('span', on && d === active ? 'hit' : '', on ? String(d) : ''));
  }
  cell.replaceChildren(marks);
}

function render() {
  const { values, notes, puzzle, solution } = game;
  const active = selected >= 0 ? values[selected] : 0;
  const showErrors = errorsShown();

  cells.forEach((cell, i) => {
    const value = values[i];
    const wrong = showErrors && isWrong(i);
    if (!value && notes[i]) drawNotes(cell, notes[i], active);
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
    const placed = values.filter((v, i) => v === n + 1 && (!showErrors || v === solution[i])).length;
    const left = Math.max(0, 9 - placed);
    button.replaceChildren(String(n + 1), el('small', '', String(left)));
    button.disabled = showErrors && left === 0;
    button.setAttribute('aria-label', `Цифра ${n + 1}, осталось ${left}`);
  });

  $('undo').disabled = !game.history.length;
  $('redo').disabled = !game.redo.length;
  $('notes').setAttribute('aria-pressed', notesMode);
  $('hint').textContent = `Подсказка ${MAX_HINTS - game.hints}`;
  $('hint').disabled = game.hints >= MAX_HINTS;
  const count = game.lives ? `✕ ${game.mistakes}/${MAX_MISTAKES}` : `✕ ${game.mistakes}`;
  $('mistakes').textContent = showErrors && (game.lives || game.mistakes) ? count : '';
  $('timer').textContent = formatTime(game.seconds);
}

// ---------- Запуск ----------
$('board').append(...cells);
$('pad').append(...padButtons);
$('resume').onclick = () => openGame(Store.game);
$('restart').onclick = askRestart;
$('undo').onclick = () => travel('history', 'redo');
$('redo').onclick = () => travel('redo', 'history');
$('erase').onclick = erase;
$('notes').onclick = () => { if (game) { notesMode = !notesMode; render(); } };
$('auto-notes').onclick = autoNotes;
$('hint').onclick = useHint;
$('lives').onclick = () => { changeSettings({ lives: !Store.profile.settings.lives }); renderMenu(); };
$('show-errors').onclick = () => { changeSettings({ showErrors: !Store.profile.settings.showErrors }); renderSettings(); };
$('open-progress').onclick = () => { showScreen('progress'); renderProgress(); };
$('open-settings').onclick = () => { showScreen('settings'); renderSettings(); };
for (const button of document.querySelectorAll('.to-menu')) button.onclick = showMenu;
// Клавиша Esc: во время партии просто закрывает окно, после конца партии ведёт в меню.
$('dialog').addEventListener('cancel', (e) => { if (!game) { e.preventDefault(); showMenu(); } });

document.addEventListener('keydown', (e) => {
  if (!game || $('dialog').open || e.ctrlKey || e.metaKey || e.altKey) return;
  const move = { ArrowUp: -9, ArrowDown: 9, ArrowLeft: -1, ArrowRight: 1 }[e.key];
  if (move) {
    e.preventDefault();
    selected = selected < 0 ? 40 : (selected + move + 81) % 81;
    cells[selected].focus();
    render();
  } else if (/^[1-9]$/.test(e.key)) enterDigit(Number(e.key));
  else if (e.key === 'Backspace' || e.key === 'Delete') erase();
});

// Таймер идёт, только когда игра на экране и не закрыта окном.
setInterval(() => {
  if (!game || document.hidden || $('dialog').open) return;
  game.seconds++;
  $('timer').textContent = formatTime(game.seconds);
  if (game.seconds % 5 === 0) save();
}, 1000);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) return;
  save();
  Store.flush();
});

systemDark.addEventListener('change', applyTheme);
applyTheme();
renderMenu();
loadTelegram();
