// Запуск: node profile.test.js
const assert = require('node:assert');
const P = require('./profile.js');

const game = (extra) => ({ level: 'easy', seconds: 400, mistakes: 0, hints: 0, restarted: false, lives: false, won: true, ...extra });
const day = (d, h = 12) => new Date(2026, 11, d, h);
const ids = (r) => r.unlocked.map((a) => a.id);

// Рекорды
let p = P.empty();
let r = P.record(p, game(), day(1));
assert(r.record && r.previous === undefined);
assert.deepStrictEqual(ids(r), ['first', 'clean']);
assert(!P.record(p, game({ seconds: 100, hints: 1 }), day(1)).record, 'подсказка не даёт рекорд');
assert(!P.record(p, game({ seconds: 100, restarted: true }), day(1)).record, 'повтор поля не даёт рекорд');
r = P.record(p, game({ seconds: 299 }), day(1));
assert(r.record && r.previous === 400);
assert.deepStrictEqual(ids(r), ['fastEasy']);

// Серия дней: полночь, пропуск и смена месяца
p = P.empty();
P.record(p, game(), day(30, 23));
P.record(p, game(), day(31, 0));
assert.strictEqual(p.streak.count, 2);
P.record(p, game(), day(31, 20));
assert.strictEqual(p.streak.count, 2, 'две победы за день считаются одним днём');
assert(ids(P.record(p, game(), day(32))).includes('streak3'));
assert.strictEqual(P.currentStreak(p, day(33)), 3);
assert.strictEqual(P.currentStreak(p, day(34)), 0, 'пропуск обрывает серию');
P.record(p, game(), day(36));
assert.deepStrictEqual([p.streak.count, p.streak.best], [1, 3]);

// Поражение: в статистику идёт, серию и достижения не даёт
p = P.empty();
assert.deepStrictEqual(ids(P.record(p, game({ won: false, lives: true, mistakes: 3 }), day(1))), []);
assert.strictEqual(p.streak.count, 0);
P.record(p, game(), day(1));
assert.strictEqual(P.cleanPercent(p.stats.easy), 50);

// «Эксперт» открывается после сложного
assert(!P.isOpen(p, 'expert'));
assert(ids(P.record(p, game({ level: 'hard' }), day(1))).includes('own'));
assert(P.isOpen(p, 'expert'));
assert(P.isOpen(P.fromOldBest({ hard: 900 }), 'expert'));

// Объединение двух устройств
const a = P.empty();
const b = P.empty();
P.record(a, game({ seconds: 500 }), day(1));
P.record(b, game({ seconds: 300 }), day(2));
P.record(b, game({ level: 'hard' }), day(3));
const m = P.merge(a, b);
assert.strictEqual(m.best.easy, 300);
assert.strictEqual(m.history.length, 3);
assert.strictEqual(m.streak.last, b.streak.last);
assert(m.achievements.hard);
assert.deepStrictEqual(P.merge(m, m), m, 'повторное объединение ничего не меняет');

// Заполненный профиль помещается в одно значение CloudStorage
p = P.empty();
for (let i = 0; i < 400; i++) {
  P.record(p, game({ level: ['easy', 'medium', 'hard', 'expert'][i % 4], seconds: 99999 - i, mistakes: 100, lives: true }), day(1 + i));
}
const size = JSON.stringify(p).length;
assert.strictEqual(p.history.length, 30);
assert(size < 4096, `профиль слишком большой: ${size}`);
console.log(`profile: ок, размер профиля ${size} из 4096`);
