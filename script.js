// Each difficulty has its own passages. Keep the text plain so characters
// can be compared by position as the user types.
const passages = {
  easy: [
    "The sun is warm and the sky is blue. We walk to the park and sit under a tree.",
    "A small cat sleeps on the chair. A bird sings by the open window in the morning.",
    "We made tea and cut some bread. Then we sat at the table to plan our day."
  ],
  medium: [
    "The quiet rhythm of the morning gave way to the steady hum of a city waking up. Every small detail seemed to tell a story of its own.",
    "Beyond the garden gate, a narrow path wound through the trees. We followed it until the sound of running water filled the air.",
    "A good routine leaves room for change. Take a moment to review your progress, adjust your goals, and begin again with fresh energy."
  ],
  hard: [
    "At precisely 7:45, Dr. Ellis reviewed the quarterly figures: revenue rose 18.6%, yet operating costs climbed by 12%. What explains the discrepancy?",
    "The curator's notes raised 3 questions: Who authorized the transfer, when was it logged, and why did the inventory show a 27% shortfall?",
    "Despite the team's meticulous preparation, the prototype exhibited unexpected oscillations at 240 Hz; nevertheless, the revised design passed 9 of 10 checks."
  ]
};

// Compare the current input with the passage. Backspacing removes characters
// from both the correct and incorrect totals.
function countCharacters(input, passage) {
  let correct = 0;
  for (let index = 0; index < input.length; index++) {
    if (input[index] === passage[index]) correct++;
  }
  return { correct, incorrect: input.length - correct };
}

function calculateMetrics(input, passage, elapsedMs) {
  const { correct, incorrect } = countCharacters(input, passage);
  const minutes = elapsedMs / 60000;
  return {
    correct,
    incorrect,
    wpm: minutes > 0 ? Math.round((correct / 5) / minutes) : 0,
    accuracy: input.length > 0 ? Math.round((correct / input.length) * 100) : 0,
    progress: passage.length > 0 ? Math.round((input.length / passage.length) * 100) : 0
  };
}

// The session holds timing rules independently of the page so they can be tested.
function createTypingSession(passage, durationSeconds, now) {
  const durationMs = durationSeconds * 1000;
  let input = "";
  let startedAt = null;
  let elapsedMs = 0;
  let status = "ready";
  let reason = "";

  function tick() {
    if (status !== "running") return;
    elapsedMs = Math.min(durationMs, Math.max(0, now() - startedAt));
    if (elapsedMs >= durationMs) {
      status = "finished";
      reason = "Time is up";
    }
  }

  function type(value) {
    // Check the deadline before accepting any more characters.
    tick();
    if (status === "finished") return;
    input = value.slice(0, passage.length);
    if (status === "ready" && input.length > 0) {
      // A whole passage inserted at once has no measurable typing interval.
      if (input.length === passage.length) {
        status = "finished";
        reason = "Passage entered all at once";
        return;
      }
      startedAt = now();
      status = "running";
    }
    if (status === "running" && input.length === passage.length) {
      tick();
      if (status !== "finished") {
        status = "finished";
        reason = "Passage completed";
      }
    }
  }

  function snapshot() {
    return {
      input, elapsedMs, status, reason,
      remainingMs: Math.max(0, durationMs - elapsedMs),
      ...calculateMetrics(input, passage, elapsedMs)
    };
  }
  return { type, tick, snapshot };
}

function choosePassage(difficulty, previous = "") {
  const choices = passages[difficulty] || passages.medium;
  const alternatives = choices.filter((passage) => passage !== previous);
  const pool = alternatives.length ? alternatives : choices;
  return pool[Math.floor(Math.random() * pool.length)];
}

function formatTime(milliseconds) {
  const seconds = Math.ceil(Math.max(0, milliseconds) / 1000);
  return String(Math.floor(seconds / 60)).padStart(2, "0") + ":" +
    String(seconds % 60).padStart(2, "0");
}

const RESULTS_KEY = "typingSpeedArena.results.v1";

// Store only finished tests. The selected limit and actual elapsed time can
// differ when the passage is completed early.
function makeResult(state, difficulty, durationSeconds, date) {
  return {
    date: date.toISOString(), difficulty, durationSeconds,
    elapsedMs: state.elapsedMs, wpm: state.wpm, accuracy: state.accuracy,
    correct: state.correct, incorrect: state.incorrect
  };
}

function loadResults(storage) {
  const data = JSON.parse(storage.getItem(RESULTS_KEY) || "[]");
  if (!Array.isArray(data)) throw new Error("Invalid saved results");
  return data.filter((result) => result && Number.isFinite(Date.parse(result.date)) &&
    Object.keys(passages).includes(result.difficulty) && [15, 30, 60].includes(result.durationSeconds) &&
    ["elapsedMs", "wpm", "accuracy", "correct", "incorrect"].every(
      (key) => Number.isFinite(result[key]) && result[key] >= 0
    ) && result.accuracy <= 100);
}

function saveResults(storage, results) {
  try {
    storage.setItem(RESULTS_KEY, JSON.stringify(results));
    return true;
  } catch {
    return false;
  }
}

function summarizeResults(results) {
  if (!results.length) return { best: 0, average: 0 };
  const total = results.reduce((sum, result) => sum + result.wpm, 0);
  const best = results.reduce((highest, result) => Math.max(highest, result.wpm), 0);
  return { best, average: Math.round(total / results.length) };
}

function achievementSummary(results) {
  const best = summarizeResults(results).best;
  const achievements = [
    ["First test", results.length >= 1],
    ["Practice regular", results.length >= 10],
    ["50 WPM", best >= 50],
    ["Perfect accuracy", results.some((result) => result.accuracy === 100)]
  ];
  return achievements.map(([name, earned]) => name + " · " + (earned ? "Earned" : "Not yet")).join("\n");
}

function formatResultTime(milliseconds) {
  return (milliseconds / 1000).toFixed(1) + "s";
}

function initializeDashboard() {
  const byId = (id) => document.getElementById(id);
  const menuButton = byId("menu-button");
  const sidebar = byId("sidebar");
  const navigationLinks = document.querySelectorAll(".nav-link");
  const dialog = byId("preview-dialog");
  const durationSelect = byId("duration");
  const difficultySelect = byId("difficulty");
  const inputField = byId("typing-input");
  const passageElement = byId("passage");
  let passage = "";
  let characters = [];
  let session;
  let sessionDifficulty;
  let sessionDuration;
  let timer = null;
  let results = [];
  let storage;
  let storageAvailable = true;
  let resultRecorded = false;
  let activeNavigation = "#dashboard";
  let navigationLockUntil = 0;

  // Some browsers restrict storage for local files or private windows.
  // Keep practice usable in memory if saving is unavailable.
  try {
    storage = localStorage;
    results = loadResults(storage);
  } catch {
    storageAvailable = false;
  }

  function updateStorageNote() {
    byId("storage-note").textContent = storageAvailable
      ? "Results are saved in this browser on this device."
      : "Browser storage is unavailable or unreadable. New results will last only until this page is refreshed.";
  }

  // Read the latest records before saving so another open tab's results
  // are not overwritten by this tab's older copy.
  function recordResult(result) {
    if (storageAvailable) {
      try {
        results = loadResults(storage);
      } catch {
        storageAvailable = false;
      }
    }
    results.push(result);
    if (storageAvailable) storageAvailable = saveResults(storage, results);
    renderHistory();
  }

  function renderHistory() {
    const summary = summarizeResults(results);
    byId("completed-tests").textContent = results.length;
    byId("best-wpm").textContent = summary.best;
    byId("average-wpm").textContent = summary.average;
    byId("chart-empty").hidden = results.length > 0;
    byId("speed-chart").hidden = results.length === 0;
    byId("ranking-empty").hidden = results.length > 0;
    byId("history-empty").hidden = results.length > 0;
    byId("history-table-wrap").hidden = results.length === 0;

    const recent = results.slice(-10).reverse();
    const rows = recent.map((result) => {
      const row = document.createElement("tr");
      const values = [
        new Date(result.date).toLocaleString(), result.difficulty,
        result.wpm, result.accuracy + "%", result.correct, result.incorrect,
        formatResultTime(result.elapsedMs)
      ];
      row.replaceChildren(...values.map((value) => {
        const cell = document.createElement("td");
        cell.textContent = value;
        return cell;
      }));
      return row;
    });
    byId("history-rows").replaceChildren(...rows);

    const ranked = [...results].sort((a, b) => b.wpm - a.wpm).slice(0, 3);
    const rankingRows = ranked.map((result, index) => {
      const row = document.createElement("div");
      row.className = "rank-row";
      const rank = document.createElement("span");
      rank.className = "rank" + (index === 0 ? " first" : "");
      rank.textContent = index + 1;
      const name = document.createElement("span");
      name.className = "rank-name";
      name.textContent = new Date(result.date).toLocaleDateString();
      const speed = document.createElement("strong");
      speed.textContent = result.wpm + " WPM";
      row.replaceChildren(rank, name, speed);
      return row;
    });
    byId("ranking-list").replaceChildren(...rankingRows);

    // Scale the last seven real results against their highest speed.
    const trend = results.slice(-7);
    const scale = Math.max(1, ...trend.map((result) => result.wpm));
    const bars = trend.map((result, index) => {
      const bar = document.createElement("div");
      bar.className = "chart-bar";
      const space = document.createElement("div");
      space.className = "bar-space";
      const fill = document.createElement("i");
      fill.style.height = (result.wpm / scale * 100) + "%";
      space.replaceChildren(fill);
      const label = document.createElement("span");
      label.textContent = "#" + (results.length - trend.length + index + 1);
      bar.title = result.wpm + " WPM";
      bar.replaceChildren(space, label);
      return bar;
    });
    byId("chart-bars").replaceChildren(...bars);
    byId("speed-chart").setAttribute("role", "img");
    byId("speed-chart").setAttribute("aria-label", "Recent speeds: " +
      trend.map((result) => result.wpm + " WPM").join(", "));
    updateStorageNote();
  }

  function closeMenu() {
    sidebar.classList.remove("open");
    menuButton.setAttribute("aria-expanded", "false");
  }

  menuButton.addEventListener("click", () => {
    const isOpen = sidebar.classList.toggle("open");
    menuButton.setAttribute("aria-expanded", String(isOpen));
  });

  function setActiveNavigation(hash) {
    const activeHash = hash && hash !== "#achievements" && hash !== "#about" ? hash : "#dashboard";
    const hasMatch = Array.from(navigationLinks).some((link) => link.getAttribute("href") === activeHash);
    activeNavigation = hasMatch ? activeHash : "#dashboard";
    navigationLinks.forEach((link) => {
      const active = link.getAttribute("href") === activeNavigation;
      link.classList.toggle("active", active);
      if (active) link.setAttribute("aria-current", "location");
      else link.removeAttribute("aria-current");
    });
  }

  // Keep the clicked link selected during smooth scrolling. Manual scrolling
  // then follows the section nearest the top of the viewport.
  function selectNavigation(hash) {
    setActiveNavigation(hash);
    navigationLockUntil = performance.now() + 900;
  }

  function updateNavigationFromScroll() {
    if (performance.now() < navigationLockUntil) return;
    const page = document.documentElement;
    if (page && page.scrollHeight > window.innerHeight + 10 &&
        window.scrollY + window.innerHeight >= page.scrollHeight - 2) {
      setActiveNavigation("#history");
      return;
    }
    const offset = window.innerWidth <= 850 ? 90 : 32;
    const destinations = ["#dashboard", "#difficulty", "#progress", "#leaderboard", "#history"];
    const visible = destinations.map((hash) => ({
      hash, top: byId(hash.slice(1)).getBoundingClientRect().top
    })).filter((section) => section.top <= offset &&
      (section.hash !== "#difficulty" || section.top >= -100));
    if (!visible.length) return;
    const nearest = Math.max(...visible.map((section) => section.top));
    const nearby = visible.filter((section) => Math.abs(section.top - nearest) < 8);
    const current = nearby.find((section) => section.hash === activeNavigation) || nearby[0];
    setActiveNavigation(current.hash);
  }

  navigationLinks.forEach((link) => {
    link.addEventListener("click", (event) => {
      const destination = link.getAttribute("href");
      closeMenu();
      if (destination === "#achievements" || destination === "#about") {
        event.preventDefault();
        byId("dialog-title").textContent = destination === "#achievements" ? "Achievements" : "About Typing Speed Arena";
        byId("dialog-description").textContent = destination === "#achievements"
          ? achievementSummary(results)
          : "Practice typing and measure your speed and accuracy. Results are stored in this browser.";
        dialog.showModal();
        return;
      }
      selectNavigation(destination);
    });
  });
  byId("brand-home").addEventListener("click", () => {
    closeMenu();
    selectNavigation("#dashboard");
  });
  if (typeof window !== "undefined") {
    setActiveNavigation(window.location.hash);
    window.addEventListener("hashchange", () => selectNavigation(window.location.hash));
    let scrollFrame = null;
    window.addEventListener("scroll", () => {
      if (scrollFrame !== null) return;
      scrollFrame = window.requestAnimationFrame(() => {
        scrollFrame = null;
        updateNavigationFromScroll();
      });
    }, { passive: true });
    const releaseNavigation = () => { navigationLockUntil = 0; };
    window.addEventListener("wheel", releaseNavigation, { passive: true });
    window.addEventListener("touchstart", releaseNavigation, { passive: true });
    window.addEventListener("storage", (event) => {
      if ((event.key === RESULTS_KEY || event.key === null) && storageAvailable) {
        try {
          results = loadResults(storage);
        } catch {
          storageAvailable = false;
        }
        renderHistory();
      }
    });
    window.addEventListener("resize", () => {
      if (window.innerWidth > 850) closeMenu();
    });
  }
  document.addEventListener("click", (event) => {
    if (sidebar.classList.contains("open") && !sidebar.contains(event.target) && !menuButton.contains(event.target)) {
      closeMenu();
    }
  });
  byId("close-dialog").addEventListener("click", () => dialog.close());
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeMenu();
  });

  function stopTimer() {
    if (timer !== null) clearInterval(timer);
    timer = null;
  }

  function renderPassage() {
    // textContent keeps passage text safe and creates one span per character.
    characters = Array.from(passage, (character) => {
      const span = document.createElement("span");
      span.className = "character";
      span.textContent = character;
      return span;
    });
    passageElement.replaceChildren(...characters);
  }

  function render() {
    const state = session.snapshot();
    byId("live-wpm").textContent = state.wpm;
    byId("live-accuracy").textContent = state.status === "ready" ? "--" : state.accuracy;
    byId("accuracy-unit").hidden = state.status === "ready";
    byId("preview-time").textContent = formatTime(state.remainingMs);
    byId("progress-value").textContent = state.progress + "%";
    byId("test-progress").setAttribute("aria-valuenow", state.progress);
    byId("test-progress").firstElementChild.style.width = state.progress + "%";
    byId("test-status").textContent = { ready: "Ready", running: "In progress", finished: "Complete" }[state.status];
    characters.forEach((span, index) => {
      let appearance = "";
      if (index < state.input.length) {
        appearance = state.input[index] === passage[index] ? "correct" : "incorrect";
      } else if (index === state.input.length && state.status !== "finished") {
        appearance = "current";
      }
      const className = "character" + (appearance ? " " + appearance : "");
      if (span.className !== className) span.className = className;
    });
    // Move focus to the restart control when typing ends, so the next action
    // is available immediately from the keyboard.
    const moveFocus = state.status === "finished" && document.activeElement === inputField;
    inputField.disabled = state.status === "finished";
    if (state.status === "finished" && !resultRecorded) {
      stopTimer();
      resultRecorded = true;
      const scored = state.reason !== "Passage entered all at once" && state.elapsedMs > 0;
      if (scored) recordResult(makeResult(state, sessionDifficulty, sessionDuration, new Date()));
      byId("test-results").hidden = false;
      byId("result-metrics").hidden = !scored;
      byId("result-title").textContent = !scored ? "Test not scored"
        : state.reason === "Time is up" ? "Time is up" : "Passage completed";
      byId("result-summary").textContent = scored ? state.reason + ". Result recorded."
        : "The passage was entered without a measurable typing interval. No result was saved.";
      byId("result-wpm").textContent = state.wpm;
      byId("result-accuracy").textContent = state.accuracy + "%";
      byId("result-correct").textContent = state.correct;
      byId("result-incorrect").textContent = state.incorrect;
      byId("result-time").textContent = formatResultTime(state.elapsedMs);
      byId("result-best").textContent = summarizeResults(results).best + " WPM";
      byId("result-help").textContent = !scored ? "Select Try again and type the passage to begin."
        : state.reason === "Time is up"
          ? "The timer ended before the full passage was typed. Select Try again for a new test."
          : "You reached the end of the passage. Select Try again for a new test.";
      byId("test-hint").textContent = "Test ended. Select Try again to resume practice.";
      byId("restart-test").textContent = "Try again";
      byId("restart-test").classList.add("primary-button");
      if (moveFocus) byId("restart-test").focus({ preventScroll: true });
    }
  }

  function resetTest(focusInput = false) {
    // A suspended tab can receive a settings change before its next timer
    // callback. Record an already expired test before replacing the session.
    if (session) {
      session.tick();
      if (session.snapshot().status === "finished" && !resultRecorded) render();
    }
    stopTimer();
    passage = choosePassage(difficultySelect.value, passage);
    sessionDifficulty = difficultySelect.value;
    sessionDuration = Number(durationSelect.value);
    session = createTypingSession(passage, sessionDuration, () => performance.now());
    resultRecorded = false;
    inputField.value = "";
    inputField.maxLength = passage.length;
    byId("test-results").hidden = true;
    byId("restart-test").textContent = "Restart test";
    byId("restart-test").classList.remove("primary-button");
    byId("test-hint").textContent = "The timer starts with your first character.";
    renderPassage();
    render();
    if (focusInput) inputField.focus();
  }

  inputField.addEventListener("input", () => {
    session.type(inputField.value);
    const state = session.snapshot();
    // Restore the accepted text if input arrived after the deadline.
    if (inputField.value !== state.input) inputField.value = state.input;
    if (state.status === "running" && timer === null) {
      byId("test-hint").textContent = "Keep typing to update your score.";
      timer = setInterval(() => {
        session.tick();
        render();
      }, 100);
    }
    render();
  });
  // Keep the test based on typing rather than pasted or dropped passages.
  inputField.addEventListener("paste", (event) => event.preventDefault());
  inputField.addEventListener("drop", (event) => event.preventDefault());
  byId("restart-test").addEventListener("click", () => resetTest(true));
  difficultySelect.addEventListener("change", () => resetTest());
  durationSelect.addEventListener("change", () => resetTest());
  byId("focus-test").addEventListener("click", () => {
    if (session.snapshot().status === "finished") resetTest();
    inputField.focus({ preventScroll: true });
  });
  renderHistory();
  resetTest();
}

// The same calculation functions can also be tested with Node.js.
if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    countCharacters, calculateMetrics, createTypingSession, choosePassage, formatTime, passages,
    RESULTS_KEY, makeResult, loadResults, saveResults, summarizeResults, achievementSummary, formatResultTime
  };
}
// The V1 game uses its own interface. Keep the original dashboard available
// to older pages that still use this script.
if (typeof document !== "undefined" && !document.documentElement?.hasAttribute("data-arena-v1")) {
  initializeDashboard();
}
