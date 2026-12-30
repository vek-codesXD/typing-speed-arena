// The engine uses a supplied clock so timing and recovery can be tested.
const ArenaEngine = (() => {
  const TIME_MS = 180000;

  function create(mode, passage, now, id) {
    if (!["race", "time"].includes(mode)) throw new Error("Unknown mode");
    return {
      id, mode, passage, phase: "countdown", countdownUntil: now + 3000,
      startedAt: null, elapsedMs: 0, input: "", mistakes: 0, attempts: 0,
      completedCorrect: 0, completedPassages: 0, events: [], outcome: ""
    };
  }

  function correctCount(input, text) {
    let count = 0;
    for (let i = 0; i < input.length; i++) if (input[i] === text[i]) count++;
    return count;
  }

  function metrics(state) {
    const correct = state.completedCorrect + correctCount(state.input, state.passage.text);
    const accuracy = state.attempts ? Math.round((state.attempts - state.mistakes) / state.attempts * 100) : 0;
    return {
      correct, incorrect: state.mistakes, accuracy,
      wpm: state.elapsedMs > 0 ? Math.round(correct / 5 / (state.elapsedMs / 60000)) : 0,
      hearts: Math.max(0, 5 - Math.floor(state.mistakes / 3)),
      untilHeart: state.mistakes % 3
    };
  }

  function finish(state, outcome) {
    state.phase = "finished";
    state.outcome = outcome;
    state.startedAt = null;
  }

  function tick(state, now) {
    if (state.phase === "countdown" && now >= state.countdownUntil) {
      state.phase = "running";
      state.startedAt = state.countdownUntil;
    }
    if (state.phase !== "running") return state;
    state.elapsedMs = Math.max(state.elapsedMs, state.elapsedMs + Math.max(0, now - state.startedAt));
    state.startedAt = now;
    if (state.mode === "time" && state.elapsedMs >= TIME_MS) {
      state.elapsedMs = TIME_MS;
      finish(state, "Time is up");
    }
    return state;
  }

  function type(state, value, now) {
    tick(state, now);
    if (state.phase !== "running") return state;
    const next = value.slice(0, state.passage.text.length);
    // Count new insertions. Deleting text never removes a recorded mistake.
    let prefix = 0;
    while (prefix < state.input.length && prefix < next.length && state.input[prefix] === next[prefix]) prefix++;
    let suffix = 0;
    while (suffix < state.input.length - prefix && suffix < next.length - prefix &&
      state.input[state.input.length - 1 - suffix] === next[next.length - 1 - suffix]) suffix++;
    const end = next.length - suffix;
    for (let i = prefix; i < end; i++) {
      state.attempts++;
      if (next[i] !== state.passage.text[i]) state.mistakes++;
      if (state.mode === "race" && state.mistakes >= 15) {
        state.input = next.slice(0, i + 1);
        state.events.push({ at: state.elapsedMs, passageId: state.passage.id, input: state.input });
        finish(state, "Game over");
        return state;
      }
    }
    state.input = next;
    state.events.push({ at: state.elapsedMs, passageId: state.passage.id, input: next });
    if (next.length === state.passage.text.length) {
      if (state.mode === "race") finish(state, "Victory");
      else {
        state.completedCorrect += correctCount(next, state.passage.text);
        state.completedPassages++;
        state.input = "";
        state.needsPassage = true;
      }
    }
    return state;
  }

  function pause(state, now) {
    tick(state, now);
    if (state.mode === "race" && state.phase === "countdown") {
      state.countdownRemaining = Math.max(0, state.countdownUntil - now);
      state.phase = "paused";
    } else if (state.mode === "race" && state.phase === "running") {
      state.phase = "paused";
      state.startedAt = null;
    }
    return state;
  }

  function resume(state, now) {
    if (state.phase === "paused") {
      if (state.countdownRemaining !== undefined) {
        state.phase = "countdown";
        state.countdownUntil = now + state.countdownRemaining;
        delete state.countdownRemaining;
      } else {
        state.phase = "running";
        state.startedAt = now;
      }
    }
    return state;
  }

  function nextPassage(state, passage) {
    state.passage = passage;
    state.needsPassage = false;
    return state;
  }

  function recover(saved, passages, now) {
    const state = JSON.parse(JSON.stringify(saved));
    state.passage = passages.find((passage) => passage.id === saved.passage.id);
    if (!state.passage) throw new Error("Unknown passage");
    if (state.mode === "race") {
      if (state.phase === "running") {
        // An interruption pauses races at their last saved checkpoint.
        state.phase = "paused";
        state.startedAt = null;
      } else if (state.phase === "countdown") {
        state.countdownUntil = now + 3000;
      }
    } else {
      tick(state, now);
    }
    return state;
  }

  return { TIME_MS, create, correctCount, metrics, tick, type, pause, resume, nextPassage, recover };
})();

if (typeof module !== "undefined" && module.exports) module.exports = ArenaEngine;
