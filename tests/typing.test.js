const test = require("node:test");
const assert = require("node:assert/strict");
const {
  countCharacters, calculateMetrics, createTypingSession,
  choosePassage, formatTime, passages
} = require("../script.js");

test("counts characters by position, including spaces and mistakes", () => {
  assert.deepEqual(countCharacters("ab X", "ab c"), { correct: 3, incorrect: 1 });
  assert.deepEqual(countCharacters("ab ", "ab c"), { correct: 3, incorrect: 0 });
});

test("calculates WPM, accuracy and passage progress", () => {
  const result = calculateMetrics("abcdefghijX", "abcdefghijklmnopqrst", 30000);
  assert.equal(result.wpm, 4);
  assert.equal(result.accuracy, 91);
  assert.equal(result.progress, 55);
  assert.equal(calculateMetrics("a".repeat(25), "a".repeat(50), 30000).wpm, 10);
});

test("empty input and zero elapsed time produce finite metrics", () => {
  assert.deepEqual(calculateMetrics("", "", 0), {
    correct: 0, incorrect: 0, wpm: 0, accuracy: 0, progress: 0
  });
  assert.equal(calculateMetrics("a", "abc", 0).wpm, 0);
});

test("timer starts on first input and continues after deleting it", () => {
  let time = 1000;
  const session = createTypingSession("hello world", 15, () => time);
  time = 5000;
  session.tick();
  assert.equal(session.snapshot().status, "ready");
  assert.equal(session.snapshot().remainingMs, 15000);
  session.type("h");
  time = 6000;
  session.type("");
  assert.equal(session.snapshot().status, "running");
  assert.equal(session.snapshot().elapsedMs, 1000);
  assert.equal(session.snapshot().correct, 0);
});

test("deadline stops the test and rejects late input", () => {
  let time = 0;
  const session = createTypingSession("hello", 15, () => time);
  session.type("he");
  time = 16000;
  session.type("hello");
  const result = session.snapshot();
  assert.equal(result.status, "finished");
  assert.equal(result.reason, "Time is up");
  assert.equal(result.input, "he");
  assert.equal(result.elapsedMs, 15000);
  assert.equal(result.remainingMs, 0);
});

test("completing the passage ends early and caps input", () => {
  let time = 0;
  const session = createTypingSession("hello", 60, () => time);
  session.type("he");
  time = 2000;
  session.type("helXo extra");
  const result = session.snapshot();
  assert.equal(result.status, "finished");
  assert.equal(result.reason, "Passage completed");
  assert.equal(result.input, "helXo");
  assert.equal(result.correct, 4);
  assert.equal(result.incorrect, 1);
  assert.equal(result.accuracy, 80);
  assert.equal(result.progress, 100);
  assert.equal(result.wpm, 24);
  time = 10000;
  session.type("other");
  assert.deepEqual(session.snapshot(), result);
});

test("tick finishes without further typing and a new session resets state", () => {
  let time = 0;
  const session = createTypingSession("abc", 30, () => time);
  session.type("a");
  time = 30000;
  session.tick();
  assert.equal(session.snapshot().status, "finished");
  const restarted = createTypingSession("xyz", 30, () => time);
  assert.equal(restarted.snapshot().status, "ready");
  assert.equal(restarted.snapshot().input, "");
  assert.equal(restarted.snapshot().remainingMs, 30000);
});

test("passages match difficulty and avoid immediate repeats", () => {
  for (const difficulty of ["easy", "medium", "hard"]) {
    const first = choosePassage(difficulty);
    const next = choosePassage(difficulty, first);
    assert.ok(passages[difficulty].includes(first));
    assert.ok(passages[difficulty].includes(next));
    assert.notEqual(first, next);
  }
});

test("time display rounds up remaining seconds and never goes negative", () => {
  assert.equal(formatTime(60000), "01:00");
  assert.equal(formatTime(14999), "00:15");
  assert.equal(formatTime(1), "00:01");
  assert.equal(formatTime(-1), "00:00");
});

test("all supported durations use elapsed time even with delayed timer callbacks", () => {
  for (const duration of [15, 30, 60]) {
    let time = 100;
    const session = createTypingSession("hello world", duration, () => time);
    session.type("hello");
    time += 1234;
    session.tick();
    assert.equal(session.snapshot().elapsedMs, 1234);
    time += duration * 1000;
    session.tick();
    assert.equal(session.snapshot().elapsedMs, duration * 1000);
    assert.equal(session.snapshot().wpm, Math.round(60 / duration));
    assert.equal(session.snapshot().status, "finished");
  }
});

test("saved summaries and achievements use only actual results", () => {
  const { summarizeResults, achievementSummary, loadResults, saveResults } = require("../script.js");
  const records = [
    { date: "2026-01-01T12:00:00.000Z", difficulty: "easy", durationSeconds: 15,
      elapsedMs: 15000, wpm: 40, accuracy: 90, correct: 50, incorrect: 6 },
    { date: "2026-01-02T12:00:00.000Z", difficulty: "medium", durationSeconds: 30,
      elapsedMs: 30000, wpm: 60, accuracy: 100, correct: 150, incorrect: 0 }
  ];
  assert.deepEqual(summarizeResults([]), { best: 0, average: 0 });
  assert.deepEqual(summarizeResults(records), { best: 60, average: 50 });
  assert.match(achievementSummary(records), /50 WPM · Earned/);
  assert.match(achievementSummary(records), /Perfect accuracy · Earned/);
  let saved;
  const storage = { setItem: (key, value) => { saved = value; }, getItem: () => saved };
  assert.equal(saveResults(storage, records), true);
  assert.deepEqual(loadResults(storage), records);
  assert.throws(() => loadResults({ getItem: () => "{broken" }));
});

test("a whole passage inserted in one event has no measurable typing interval", () => {
  let time = 0;
  const session = createTypingSession("hello world", 15, () => time++);
  session.type("hello world");
  assert.equal(session.snapshot().status, "finished");
  assert.equal(session.snapshot().reason, "Passage entered all at once");
  assert.equal(session.snapshot().elapsedMs, 0);
});
