// Хранение: сразу в памяти устройства, а внутри Telegram ещё и в CloudStorage.
// CloudStorage принадлежит паре «игрок + бот», поэтому прогресс виден на всех его устройствах.
const Store = (() => {
  const PROFILE = 'profile';
  const GAME = 'game';
  const OWNER = 'owner';
  const CLOUD_DELAY = 3000;

  // Если память устройства недоступна, данные живут до закрытия игры.
  const local = {
    get(key) {
      try { return JSON.parse(localStorage.getItem(`sudoku-${key}`)); } catch { return null; }
    },
    set(key, value) {
      try { localStorage.setItem(`sudoku-${key}`, JSON.stringify(value)); } catch { /* играем без сохранения */ }
    },
    remove(key) {
      try { localStorage.removeItem(`sudoku-${key}`); } catch { /* то же самое */ }
    },
  };

  let profile = local.get(PROFILE) ?? Profile.fromOldBest(local.get('best') ?? {});
  // updated нужен, чтобы из двух сохранений выбрать более свежее.
  // state: null означает «партия закончена», это тоже важно передать на другое устройство.
  let saved = local.get(GAME) ?? { updated: 0, state: local.get('save') };

  let cloud = null;
  let timer = null;
  const changed = new Set();

  // Отмена ходов в облако не идёт: одно значение там не длиннее 4096 символов.
  function pack(key) {
    if (key === PROFILE) return JSON.stringify(profile);
    if (!saved.state) return JSON.stringify(saved);
    const { history, redo, ...state } = saved.state;
    return JSON.stringify({ updated: saved.updated, state });
  }

  function flush() {
    clearTimeout(timer);
    timer = null;
    if (!cloud) return;
    for (const key of [...changed]) {
      changed.delete(key);
      cloud.setItem(key, pack(key), (error) => {
        if (!error) return;
        console.warn('CloudStorage:', error);
        changed.add(key); // попробуем при следующем сохранении
      });
    }
  }

  function touch(key) {
    changed.add(key);
    timer ??= setTimeout(flush, CLOUD_DELAY);
  }

  function saveProfile() {
    local.set(PROFILE, profile);
    touch(PROFILE);
  }

  function saveGame(state) {
    saved = { updated: Date.now(), state };
    local.set(GAME, saved);
    touch(GAME);
  }

  // Сначала читаем облако, и только после удачного чтения разрешаем в него писать,
  // иначе пустое новое устройство затёрло бы старый прогресс.
  function connect(tg, onReady) {
    const user = tg.initDataUnsafe?.user?.id;
    const owner = local.get(OWNER);
    const foreign = Boolean(owner && user && owner !== user); // на устройстве сменили аккаунт Telegram

    tg.CloudStorage.getItems([PROFILE, GAME], (error, values) => {
      if (error) {
        console.warn('CloudStorage:', error);
        return;
      }
      const parse = (text) => {
        try { return JSON.parse(text); } catch { return null; }
      };
      const cloudProfile = parse(values[PROFILE]);
      const cloudGame = parse(values[GAME]);
      if (foreign) {
        profile = Profile.empty();
        saved = { updated: 0, state: null };
      }
      if (cloudProfile) profile = Profile.merge(profile, cloudProfile);
      if (cloudGame && cloudGame.updated > saved.updated) saved = cloudGame;
      if (user) local.set(OWNER, user);
      local.set(PROFILE, profile);
      local.set(GAME, saved);
      cloud = tg.CloudStorage;
      touch(PROFILE);
      if (saved.updated || saved.state) touch(GAME);
      onReady(foreign);
    });
  }

  local.set(PROFILE, profile);
  local.set(GAME, saved);
  local.remove('best');
  local.remove('save');

  return {
    get profile() { return profile; },
    get game() { return saved.state; },
    saveProfile, saveGame, flush, connect,
  };
})();
