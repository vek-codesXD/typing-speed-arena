const test = require("node:test");
const assert = require("node:assert/strict");
const engine = require("../game-engine.js");
const store = require("../arena-data.js");
const passages = require("../passages.js");
const passage = { id: "sample", difficulty: "easy", category: "Nature", text: "abcdefghijklmnopqrst" };
const create = (mode = "race") => engine.create(mode, passage, 1000, "match-1");
const running = (mode = "race") => engine.tick(create(mode), 4000);
function memory(initial = {}) {
  const values = new Map(Object.entries(initial));
  return { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
}
function match(wpm = 40, id = "one") {
  return { id, date: "2025-01-01T00:00:00Z", mode: "race", difficulty: "easy",
    passageId: passages[0].id, elapsedMs: 30000, wpm, accuracy: 95, correct: 100,
    incorrect: 5, outcome: "Victory", events: [] };
}

test("library has 60 unique passages and every difficulty supports all categories", () => {
  assert.equal(passages.length, 60);
  assert.equal(new Set(passages.map((p) => p.id)).size, 60);
  for (const difficulty of ["easy", "medium", "hard"]) {
    assert.equal(passages.filter((p) => p.difficulty === difficulty).length, 20);
    for (const category of store.categories) {
      assert.ok(passages.some((p) => p.difficulty === difficulty && p.category === category));
    }
  }
});
test("countdown ignores typing and uses the clock after GO", () => {
  const state = create();
  engine.type(state, "abc", 3999);
  assert.equal(state.input, "");
  assert.equal(state.phase, "countdown");
  engine.tick(state, 4500);
  assert.equal(state.phase, "running");
  assert.equal(state.elapsedMs, 500);
});
test("WPM uses five characters per word and accuracy retains corrected errors", () => {
  const state = running();
  engine.type(state, "abX", 14000);
  engine.type(state, "ab", 15000);
  engine.type(state, "abcde", 34000);
  assert.deepEqual(engine.metrics(state), { correct: 5, incorrect: 1, accuracy: 83, wpm: 2, hearts: 5, untilHeart: 1 });
  assert.equal(state.attempts, 6);
});
test("every three errors costs a heart even after backspace; fifth loss ends race", () => {
  const state = running();
  for (let i = 0; i < 15; i++) {
    engine.type(state, "!", 4100 + i * 2);
    if (state.phase !== "finished") engine.type(state, "", 4101 + i * 2);
  }
  assert.equal(state.phase, "finished");
  assert.equal(state.outcome, "Game over");
  assert.equal(engine.metrics(state).hearts, 0);
  assert.equal(state.mistakes, 15);
  engine.type(state, "abc", 99999);
  assert.equal(state.mistakes, 15);
});
test("race finishes on passage completion and pause excludes elapsed time", () => {
  const state = running();
  engine.type(state, "abc", 5000);
  engine.pause(state, 6000);
  engine.tick(state, 50000);
  assert.equal(state.elapsedMs, 2000);
  engine.resume(state, 51000);
  engine.type(state, passage.text, 52000);
  assert.equal(state.elapsedMs, 3000);
  assert.equal(state.outcome, "Victory");
});
test("a paused countdown resumes with its remaining time", () => {
  const state = create();
  engine.pause(state, 2000);
  engine.tick(state, 9000);
  assert.equal(state.phase, "paused");
  engine.resume(state, 10000);
  engine.tick(state, 11999);
  assert.equal(state.phase, "countdown");
  engine.tick(state, 12000);
  assert.equal(state.phase, "running");
  assert.equal(state.elapsedMs, 0);
});
test("time challenge advances passages and expires after three minutes even after a tab delay", () => {
  const state = running("time");
  engine.type(state, passage.text, 5000);
  assert.equal(state.needsPassage, true);
  assert.equal(state.completedCorrect, 20);
  engine.nextPassage(state, { ...passage, id: "next" });
  engine.type(state, "ab!", 6000);
  engine.pause(state, 7000);
  assert.equal(state.phase, "running");
  engine.tick(state, 999999);
  assert.equal(state.elapsedMs, 180000);
  assert.equal(state.outcome, "Time is up");
  assert.equal(engine.metrics(state).correct, 22);
  assert.equal(engine.metrics(state).incorrect, 1);
});
test("race recovery pauses at checkpoint; time recovery uses wall time", () => {
  const race = running();
  engine.type(race, "ab", 5000);
  const restored = engine.recover(race, [passage], 50000);
  assert.equal(restored.phase, "paused");
  assert.equal(restored.elapsedMs, 1000);
  assert.equal(race.phase, "running");
  const time = running("time");
  const expired = engine.recover(time, [passage], 200000);
  assert.equal(expired.phase, "finished");
  assert.equal(expired.elapsedMs, 180000);
});
test("rotation avoids repeats until eligible passages are exhausted", () => {
  const choices = store.available(passages, [], "easy", "Technology");
  let rotation = [];
  for (const p of choices) {
    assert.ok(store.available(passages, rotation, "easy", "Technology").some((x) => x.id === p.id));
    rotation = store.consume(passages, rotation, p, "easy", "Technology");
  }
  assert.equal(store.available(passages, rotation, "easy", "Technology").length, choices.length);
  rotation = store.consume(passages, rotation, choices[0], "easy", "Technology");
  assert.ok(!rotation.includes(choices[1].id));
});
test("history, preferences and recovery survive saving and reopening", () => {
  const storage = memory(), data = store.defaults();
  data.history.push(match());
  data.profile.nickname = "Vio_123";
  data.settings.theme = "dark";
  const state = engine.create("race", passages[0], 1000, "recover");
  Object.assign(state, { initialPassageId: passages[0].id, difficulty: passages[0].difficulty, category: "All categories" });
  data.recovery = state;
  store.save(storage, data, passages);
  assert.deepEqual(store.open(storage, passages).data, data);
  assert.equal(store.open(storage, passages).writable, true);
});
test("legacy records migrate without modifying original storage", () => {
  const legacy = JSON.stringify([{ date: "2025-01-01", difficulty: "easy", elapsedMs: 15000,
    wpm: 30, accuracy: 90, correct: 38, incorrect: 4 }]);
  const storage = memory({ [store.LEGACY]: legacy });
  const result = store.open(storage, passages);
  assert.equal(result.data.history[0].mode, "legacy");
  assert.equal(storage.getItem(store.LEGACY), legacy);
  assert.equal(storage.getItem(store.KEY), null);
});
test("corrupt data remains intact and cannot be silently overwritten", () => {
  const storage = memory({ [store.KEY]: "{broken" });
  assert.equal(store.open(storage, passages).writable, false);
  assert.equal(storage.getItem(store.KEY), "{broken");
  assert.equal(store.open(memory({ [store.LEGACY]: '[{"bad":true}]' }), passages).writable, false);
  assert.throws(() => store.save(storage, { version: 1 }, passages));
  assert.equal(storage.getItem(store.KEY), "{broken");
});
test("imports validate before backup and retain a recovery copy", () => {
  const storage = memory(), original = store.defaults(), imported = store.defaults();
  original.history.push(match());
  imported.profile.nickname = "NewPlayer";
  store.save(storage, original, passages);
  assert.throws(() => store.importData(storage, '{"version":2}', passages));
  assert.equal(storage.getItem(store.BACKUP), null);
  store.importData(storage, JSON.stringify(imported), passages);
  assert.deepEqual(JSON.parse(storage.getItem(store.BACKUP)), original);
  assert.equal(store.open(storage, passages).data.profile.nickname, "NewPlayer");
});
test("nickname rules, filtered averages and personal best", () => {
  for (const name of ["abc", "Player_123", "A".repeat(16)]) assert.equal(store.nicknameValid(name), true);
  for (const name of ["ab", "A".repeat(17), "hi there", "éclair", "<abc>"]) assert.equal(store.nicknameValid(name), false);
  const history = [match(40, "a"), { ...match(60, "b"), mode: "time" }, match(50, "c")];
  assert.equal(store.summary(history).best, 60);
  assert.equal(store.summary(history).average, 50);
  assert.equal(store.summary(history, "race").average, 45);
  assert.equal(store.summary(history, "time", "hard").matches.length, 0);
});
