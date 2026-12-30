// Local data has a separate key so the original dashboard records remain intact.
const ArenaData = (() => {
  const KEY = "typingSpeedArena.game.v1";
  const BACKUP = KEY + ".backup";
  const LEGACY = "typingSpeedArena.results.v1";
  const VERSION = "1.0.0";
  const categories = ["Technology", "Gaming", "Science", "Sports", "Nature", "General knowledge", "Everyday life"];

  function defaults() {
    return {
      version: 1,
      profile: { nickname: "Player" },
      settings: { theme: "light", difficulty: "medium", sound: true, vioMessages: true },
      history: [], rotation: [], recovery: null
    };
  }

  const number = (value) => Number.isFinite(value) && value >= 0;
  const nicknameValid = (value) => typeof value === "string" && /^[A-Za-z0-9_]{3,16}$/.test(value);
  const passageExists = (id, passages) => passages.some((passage) => passage.id === id);

  function validEvents(events, passages) {
    return Array.isArray(events) && events.every((event) => {
      const passage = passages.find((item) => item.id === event?.passageId);
      return passage && number(event.at) && typeof event.input === "string" && event.input.length <= passage.text.length;
    });
  }

  function validMatch(match, passages) {
    return match && typeof match.id === "string" && Number.isFinite(Date.parse(match.date)) &&
      ["race", "time", "legacy"].includes(match.mode) &&
      ["easy", "medium", "hard"].includes(match.difficulty) &&
      ["elapsedMs", "wpm", "accuracy", "correct", "incorrect"].every((key) => number(match[key])) &&
      match.accuracy <= 100 && typeof match.outcome === "string" &&
      (match.mode === "legacy" || passageExists(match.passageId, passages)) &&
      validEvents(match.events, passages);
  }

  function validRecovery(state, passages) {
    if (state === null) return true;
    const passage = passages.find((item) => item.id === state?.passage?.id);
    return passage && passageExists(state.initialPassageId, passages) &&
      ["easy", "medium", "hard"].includes(state.difficulty) &&
      ["All categories", ...categories].includes(state.category) &&
      typeof state.id === "string" && ["race", "time"].includes(state.mode) &&
      ["countdown", "running", "paused"].includes(state.phase) &&
      number(state.elapsedMs) && number(state.countdownUntil) &&
      (state.phase === "running" ? number(state.startedAt) : state.startedAt === null) &&
      (state.countdownRemaining === undefined || number(state.countdownRemaining)) &&
      ["mistakes", "attempts", "completedCorrect", "completedPassages"].every((key) => number(state[key])) &&
      state.mistakes <= state.attempts &&
      typeof state.input === "string" && state.input.length <= passage.text.length &&
      validEvents(state.events, passages);
  }

  function validate(data, passages) {
    return Boolean(data && data.version === 1 && nicknameValid(data.profile?.nickname) &&
      ["light", "dark"].includes(data.settings?.theme) &&
      ["easy", "medium", "hard"].includes(data.settings?.difficulty) &&
      typeof data.settings.sound === "boolean" && typeof data.settings.vioMessages === "boolean" &&
      Array.isArray(data.history) && data.history.every((match) => validMatch(match, passages)) &&
      Array.isArray(data.rotation) && data.rotation.every((id) => passageExists(id, passages)) &&
      validRecovery(data.recovery, passages));
  }

  function migrateLegacy(raw) {
    const records = JSON.parse(raw);
    if (!Array.isArray(records)) throw new Error("Invalid legacy history");
    const valid = (record) => record && Number.isFinite(Date.parse(record.date)) &&
      ["easy", "medium", "hard"].includes(record.difficulty) &&
      ["elapsedMs", "wpm", "accuracy", "correct", "incorrect"].every((key) => number(record[key])) &&
      record.accuracy <= 100;
    if (!records.every(valid)) throw new Error("Invalid legacy history");
    return records.map((record, index) => ({
        id: "legacy-" + index + "-" + Date.parse(record.date), date: record.date,
        mode: "legacy", difficulty: record.difficulty, passageId: null,
        elapsedMs: record.elapsedMs, wpm: record.wpm, accuracy: record.accuracy,
        correct: record.correct, incorrect: record.incorrect, outcome: "Completed", events: []
      }));
  }

  function open(storage, passages) {
    const data = defaults();
    try {
      const raw = storage.getItem(KEY);
      if (raw !== null) {
        const parsed = JSON.parse(raw);
        if (!validate(parsed, passages)) throw new Error("Invalid saved data");
        return { data: parsed, writable: true, warning: "" };
      }
      const legacy = storage.getItem(LEGACY);
      if (legacy !== null) data.history = migrateLegacy(legacy);
      return { data, writable: true, warning: "" };
    } catch {
      return { data, writable: false, warning: "Saved data could not be read. It has been preserved. Export the original data or use Settings to reset it." };
    }
  }

  function save(storage, data, passages) {
    if (!validate(data, passages)) throw new Error("Invalid game data");
    storage.setItem(KEY, JSON.stringify(data));
  }

  function backup(storage) {
    const raw = storage.getItem(KEY) ?? storage.getItem(LEGACY) ?? "";
    storage.setItem(BACKUP, raw);
    return raw;
  }

  function importData(storage, raw, passages) {
    const data = JSON.parse(raw);
    if (!validate(data, passages)) throw new Error("This file is not a valid Arena backup.");
    backup(storage);
    save(storage, data, passages);
    return data;
  }

  function available(passages, rotation, difficulty, category) {
    const eligible = passages.filter((passage) => passage.difficulty === difficulty &&
      (category === "All categories" || passage.category === category));
    const fresh = eligible.filter((passage) => !rotation.includes(passage.id));
    return fresh.length ? fresh : eligible;
  }

  function consume(passages, rotation, passage, difficulty, category) {
    const eligible = passages.filter((item) => item.difficulty === difficulty &&
      (category === "All categories" || item.category === category));
    const fresh = eligible.some((item) => !rotation.includes(item.id));
    const cleaned = fresh ? rotation : rotation.filter((id) => !eligible.some((item) => item.id === id));
    return [...new Set([...cleaned, passage.id])];
  }

  function summary(history, mode = "all", difficulty = "all") {
    const matches = history.filter((match) => (mode === "all" || match.mode === mode) &&
      (difficulty === "all" || match.difficulty === difficulty));
    return {
      matches,
      best: matches.reduce((best, match) => Math.max(best, match.wpm), 0),
      average: matches.length ? Math.round(matches.reduce((sum, match) => sum + match.wpm, 0) / matches.length) : 0
    };
  }

  return { KEY, BACKUP, LEGACY, VERSION, categories, defaults, nicknameValid, validate,
    migrateLegacy, open, save, backup, importData, available, consume, summary };
})();

if (typeof module !== "undefined" && module.exports) module.exports = ArenaData;
