// Прогресс игрока: рекорды, статистика, серия дней, достижения, история.
// Здесь нет ни экрана, ни хранилища, поэтому всё можно проверить тестами.
const Profile = (() => {
  const HISTORY_SIZE = 30;

  // test получает профиль уже после партии и саму партию.
  const ACHIEVEMENTS = [
    { id: 'first', name: 'Начало положено', text: 'Решить первое поле', test: (p) => wins(p) >= 1 },
    { id: 'clean', name: 'Чистая работа', text: 'Решить поле без ошибок', test: (p, g) => isClean(g) },
    { id: 'hard', name: 'Крепкий орешек', text: 'Решить сложное поле, откроется «Эксперт»', test: (p, g) => g.level === 'hard' },
    { id: 'expert', name: 'Эксперт', text: 'Решить поле уровня «Эксперт»', test: (p, g) => g.level === 'expert' },
    { id: 'lives', name: 'На волоске', text: 'Победить в режиме «три ошибки»', test: (p, g) => g.lives },
    { id: 'own', name: 'Своим умом', text: 'Решить сложное поле или «Эксперта» без подсказок', test: (p, g) => ['hard', 'expert'].includes(g.level) && isHonest(g) },
    { id: 'fastEasy', name: 'Разминка', text: 'Лёгкое поле быстрее 5 минут, без подсказок', test: (p, g) => g.level === 'easy' && g.seconds < 300 && isHonest(g) },
    { id: 'fastMedium', name: 'Скоростной', text: 'Среднее поле быстрее 10 минут, без подсказок', test: (p, g) => g.level === 'medium' && g.seconds < 600 && isHonest(g) },
    { id: 'streak3', name: 'Три дня подряд', text: 'Решать хотя бы одно поле в день', test: (p) => p.streak.count >= 3 },
    { id: 'streak7', name: 'Неделя подряд', text: 'Семь дней без пропусков', test: (p) => p.streak.count >= 7 },
    { id: 'wins10', name: 'Десятка', text: 'Решить 10 полей', test: (p) => wins(p) >= 10 },
    { id: 'wins50', name: 'Полсотни', text: 'Решить 50 полей', test: (p) => wins(p) >= 50 },
  ];

  const isClean = (g) => g.mistakes === 0 && !g.restarted;
  // Честная партия идёт в рекорды: без подсказок и не повтор уже знакомого поля.
  const isHonest = (g) => g.hints === 0 && !g.restarted;
  const wins = (p) => Object.values(p.stats).reduce((sum, s) => sum + s.won, 0);

  const empty = () => ({
    best: {}, // уровень → секунды
    stats: {}, // уровень → { won, lost, clean }
    streak: { count: 0, best: 0, last: 0 }, // last — номер дня последней победы
    achievements: {}, // id → время получения
    history: [], // [время, уровень, секунды, ошибки, подсказки, победа, три ошибки]
    settings: { theme: 'auto', showErrors: true, lives: false, updated: 0 },
  });

  // Номер дня по местному времени: соседние дни отличаются ровно на 1.
  const dayNumber = (date) =>
    Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 864e5);

  // Серия жива, если последняя победа была сегодня или вчера.
  function currentStreak(p, now = new Date()) {
    return dayNumber(now) - p.streak.last <= 1 ? p.streak.count : 0;
  }

  // Записывает законченную партию: level, seconds, mistakes, hints, restarted, lives, won.
  function record(p, g, now = new Date()) {
    const stats = (p.stats[g.level] ??= { won: 0, lost: 0, clean: 0 });
    const result = { record: false, previous: p.best[g.level], unlocked: [] };

    p.history.unshift([now.getTime(), g.level, g.seconds, g.mistakes, g.hints, g.won ? 1 : 0, g.lives ? 1 : 0]);
    p.history.length = Math.min(p.history.length, HISTORY_SIZE);

    if (!g.won) {
      stats.lost++;
      return result;
    }
    stats.won++;
    if (isClean(g)) stats.clean++;

    if (isHonest(g) && (result.previous === undefined || g.seconds < result.previous)) {
      p.best[g.level] = g.seconds;
      result.record = true;
    }

    const today = dayNumber(now);
    if (p.streak.last !== today) {
      p.streak.count = p.streak.last === today - 1 ? p.streak.count + 1 : 1;
      p.streak.last = today;
      p.streak.best = Math.max(p.streak.best, p.streak.count);
    }

    for (const a of ACHIEVEMENTS) {
      if (p.achievements[a.id] || !a.test(p, g)) continue;
      p.achievements[a.id] = now.getTime();
      result.unlocked.push(a);
    }
    return result;
  }

  // Объединяет прогресс с двух устройств так, чтобы ничего не потерять.
  function merge(a, b) {
    const out = empty();
    for (const level of new Set([...Object.keys(a.best), ...Object.keys(b.best)])) {
      out.best[level] = Math.min(a.best[level] ?? Infinity, b.best[level] ?? Infinity);
    }
    for (const level of new Set([...Object.keys(a.stats), ...Object.keys(b.stats)])) {
      const x = a.stats[level] ?? {};
      const y = b.stats[level] ?? {};
      out.stats[level] = {};
      for (const key of ['won', 'lost', 'clean']) out.stats[level][key] = Math.max(x[key] ?? 0, y[key] ?? 0);
    }
    const [older, newer] = [a.streak, b.streak].sort((x, y) => x.last - y.last || x.count - y.count);
    out.streak = { ...newer, best: Math.max(older.best, newer.best) };
    for (const { id } of ACHIEVEMENTS) {
      const times = [a.achievements[id], b.achievements[id]].filter(Boolean);
      if (times.length) out.achievements[id] = Math.min(...times);
    }
    const games = new Map([...a.history, ...b.history].map((h) => [h[0], h]));
    out.history = [...games.values()].sort((x, y) => y[0] - x[0]).slice(0, HISTORY_SIZE);
    out.settings = { ...(a.settings.updated >= b.settings.updated ? a : b).settings };
    return out;
  }

  // Доля побед без ошибок среди всех законченных партий, в процентах.
  function cleanPercent(stats) {
    const played = stats.won + stats.lost;
    return played ? Math.round((stats.clean / played) * 100) : 0;
  }

  // Переносит рекорды из первой версии игры, где хранилось только время.
  function fromOldBest(best) {
    const p = empty();
    Object.assign(p.best, best);
    if (Object.keys(best).length) p.achievements.first = Date.now();
    if (best.hard) p.achievements.hard = Date.now();
    return p;
  }

  const isOpen = (p, level) => level !== 'expert' || Boolean(p.achievements.hard);

  return { ACHIEVEMENTS, empty, record, merge, currentStreak, cleanPercent, fromOldBest, isOpen, wins };
})();

if (typeof module !== 'undefined') module.exports = Profile;
