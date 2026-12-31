/* Browser controller for Solo Practice. Game rules live in game-engine.js. */
(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const all = (selector) => [...document.querySelectorAll(selector)];
  const engine = ArenaEngine;
  const store = ArenaData;
  const passages = ARENA_PASSAGES;
  let storage, opened;
  try {
    storage = window.localStorage;
    opened = store.open(storage, passages);
  } catch {
    opened = { data: store.defaults(), writable: false, warning: "Browser storage is unavailable. You can play without saving." };
  }
  let data = opened.data, writable = opened.writable;
  let active = null, lastMatch = null, replay = null, page = "home";
  let selectedPassage = null, pinnedPassage = null, lastCheckpoint = 0, drawnPassage = "", drawnInput = "";
  let lastPhase = "", lastHearts = 5, lastCount = "", audio = null, waitingWorker = null;
  let dialogPending = false, updateRequested = false;
  const pageNames = { home: "Home", play: "Play", library: "Passage library", profile: "Player profile",
    settings: "Settings", "whats-new": "What's new", game: "Match", result: "Results", replay: "Replay" };
  const now = () => Date.now();
  const title = (value) => value.charAt(0).toUpperCase() + value.slice(1);
  const id = () => globalThis.crypto?.randomUUID?.() || now() + "-" + Math.random().toString(36).slice(2);
  const text = (key, value) => { $(key).textContent = value; };
  function notice(message) {
    text("notice", message);
    $("notice").hidden = !message;
  }
  function save() {
    if (!writable) return false;
    try { store.save(storage, data, passages); return true; }
    catch {
      writable = false;
      notice("Saving failed. Your current session remains available until you close this page. Export a backup in Settings.");
      return false;
    }
  }
  function ask(heading, message, confirm = "Confirm", cancel = "Cancel") {
    if (dialogPending) return Promise.resolve(false);
    dialogPending = true;
    const dialog = $("arena-dialog");
    text("modal-title", heading);
    text("modal-body", message);
    document.querySelector(".tutorial-vio").hidden = heading !== "How to play";
    text("modal-confirm", confirm);
    text("modal-cancel", cancel);
    $("modal-cancel").hidden = !cancel;
    return new Promise((resolve) => {
      let answer = false;
      $("modal-confirm").onclick = () => { answer = true; dialog.close(); };
      $("modal-cancel").onclick = () => dialog.close();
      dialog.onclose = () => { dialogPending = false; resolve(answer); };
      dialog.showModal();
    });
  }
  function tone(kind) {
    if (!data.settings.sound) return;
    try {
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!Audio) return;
      audio ||= new Audio();
      if (audio.state === "suspended") audio.resume().catch(() => {});
      const notes = kind === "win" ? [523, 659, 784] : kind === "lose" ? [392, 262] : [kind === "go" ? 660 : 440];
      notes.forEach((frequency, index) => {
        const oscillator = audio.createOscillator(), gain = audio.createGain();
        const start = audio.currentTime + index * 0.11;
        oscillator.frequency.value = frequency;
        gain.gain.setValueAtTime(0.035, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.1);
        oscillator.connect(gain); gain.connect(audio.destination);
        oscillator.start(start); oscillator.stop(start + 0.11);
      });
    } catch { /* Sound is optional. */ }
  }
  function clock(ms, remaining = false) {
    const seconds = Math.max(0, remaining ? Math.ceil(ms / 1000) : Math.floor(ms / 1000));
    return String(Math.floor(seconds / 60)).padStart(2, "0") + ":" + String(seconds % 60).padStart(2, "0");
  }
  function option(value, label) { return new Option(label, value); }
  function populateCategories() {
    for (const key of ["play-category", "library-category"]) {
      $(key).replaceChildren(option("All categories", "All categories"), ...store.categories.map((c) => option(c, c)));
    }
  }
  function selectedMode() { return document.querySelector('input[name="mode"]:checked').value; }
  function chooseMode(mode) {
    const radio = document.querySelector('input[name="mode"][value="' + mode + '"]');
    if (radio) radio.checked = true;
    updateReminder();
  }
  function updateReminder() {
    text("mode-reminder", selectedMode() === "time"
      ? "Time Challenge lasts 3 minutes. The timer continues when you switch tabs."
      : "Race starts after a countdown. Every 3 mistakes costs one heart. You can pause a race.");
  }
  function eligible() {
    return store.available(passages, data.rotation, $("play-difficulty").value, $("play-category").value);
  }
  function updatePassages(prefer) {
    const choices = eligible();
    const pinned = passages.find((p) => p.id === pinnedPassage &&
      p.difficulty === $("play-difficulty").value &&
      ($("play-category").value === "All categories" || p.category === $("play-category").value));
    if (pinned && !choices.some((p) => p.id === pinned.id)) choices.push(pinned);
    $("play-passage").replaceChildren(...choices.map((p) => option(p.id, p.id.replace("passage-", "Passage ") + " · " + p.category)));
    selectedPassage = pinned || choices.find((p) => p.id === prefer) || choices[Math.floor(Math.random() * choices.length)] || null;
    if (selectedPassage) $("play-passage").value = selectedPassage.id;
    text("passage-preview", selectedPassage?.text || "No passages available.");
    $("start-match").disabled = !selectedPassage;
  }
  function setPage(target) {
    if (!Object.hasOwn(pageNames, target)) target = "home";
    if (target === "game" && !active) target = "play";
    if (target === "result" && !lastMatch) target = "profile";
    if (target === "replay" && !replay) target = "profile";
    page = target;
    all("[data-page]").forEach((section) => { section.hidden = section.dataset.page !== target; });
    const nav = ["game", "result"].includes(target) ? "play" : target === "replay" ? "profile" : target;
    all("[data-nav]").forEach((link) => {
      link.classList.toggle("active", link.dataset.nav === nav);
      if (link.dataset.nav === nav) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });
    text("page-name", pageNames[target]);
    closeMenu();
    $("recovery-banner").hidden = !data.recovery || target === "game";
    if (target === "home") renderHome();
    if (target === "play") { updatePassages(selectedPassage?.id); updateReminder(); }
    if (target === "profile") renderProfile();
    if (target === "library") renderLibrary();
    if (target === "settings") renderSettings();
    if (target === "result") renderResult();
    if (location.hash !== "#" + target) history.replaceState(null, "", "#" + target);
    window.scrollTo(0, 0);
  }
  function closeMenu() {
    document.body.classList.remove("menu-open");
    $("menu-button").setAttribute("aria-expanded", "false");
  }
  function checkpoint(force = false) {
    if (!active || (!force && now() - lastCheckpoint < 1000)) return;
    data.recovery = active;
    lastCheckpoint = now();
    save();
  }
  function discardActive() {
    active = null;
    data.recovery = null;
    save();
  }
  async function navigate(target) {
    if (!Object.hasOwn(pageNames, target)) target = "home";
    if (active && target !== "game") {
      const match = active, wasRunning = ["running", "countdown"].includes(match.phase) && match.mode === "race";
      if (wasRunning) engine.pause(match, now());
      if (!await ask("Exit match?", "This unfinished match will be discarded.", "Exit match")) {
        if (active === match && wasRunning) engine.resume(match, now());
        return;
      }
      if (active !== match) return;
      discardActive();
    }
    if (page === "replay" && target !== "replay") stopReplay();
    if (location.hash !== "#" + target) history.pushState(null, "", "#" + target);
    setPage(target);
  }
  function startMatch(mode = selectedMode(), passage = selectedPassage, difficulty = $("play-difficulty").value, category = $("play-category").value) {
    if (!passage) return;
    active = engine.create(mode, passage, now(), id());
    active.initialPassageId = passage.id;
    active.difficulty = difficulty;
    active.category = category;
    data.rotation = store.consume(passages, data.rotation, passage, difficulty, active.category);
    drawnPassage = ""; drawnInput = ""; lastPhase = ""; lastHearts = 5; lastCount = "";
    checkpoint(true);
    setPage("game");
    renderGame();
  }
  async function requestStart(mode, passage, difficulty) {
    if (active) return;
    if (data.recovery && !await ask("Replace unfinished match?", "Starting a new match discards the saved checkpoint.", "Start new")) return;
    if (!writable && !await ask("Play without saving?", "Browser storage is unavailable or unreadable. This match will not be saved.", "Play anyway")) return;
    startMatch(mode, passage, difficulty);
  }
  function paintPassage(element, passage, input) {
    const fragment = document.createDocumentFragment();
    [...passage.text].forEach((char, index) => {
      const span = document.createElement("span");
      span.textContent = char; span.className = "character";
      if (index < input.length) span.classList.add(input[index] === char ? "correct" : "incorrect");
      else if (index === input.length) span.classList.add("current");
      fragment.append(span);
    });
    element.replaceChildren(fragment);
  }
  function mood(value, message) {
    document.querySelector(".vio-widget [data-vio]").dataset.vio = value;
    text("game-vio-message", message);
    $("game-vio-message").hidden = !data.settings.vioMessages;
  }
  function renderGame() {
    if (!active) return;
    const s = active, m = engine.metrics(s);
    text("game-title", title(s.mode) + " Challenge");
    text("game-mode", title(s.difficulty).toUpperCase() + " · SOLO PRACTICE");
    text("game-phase", title(s.phase));
    text("game-time", clock(s.mode === "time" ? engine.TIME_MS - s.elapsedMs : s.elapsedMs, s.mode === "time"));
    text("game-wpm", m.wpm);
    text("game-accuracy", s.attempts ? m.accuracy + "%" : "—");
    $("heart-hud").hidden = s.mode !== "race";
    text("game-hearts", "♥ ".repeat(m.hearts) + "♡ ".repeat(5 - m.hearts));
    const progress = Math.min(100, Math.floor(s.input.length / s.passage.text.length * 100));
    text("game-progress-label", progress + "%");
    $("game-progress-bar").style.width = progress + "%";
    if (drawnPassage !== s.passage.id || drawnInput !== s.input) {
      paintPassage($("game-passage"), s.passage, s.input);
      drawnPassage = s.passage.id; drawnInput = s.input;
    }
    const input = $("game-input");
    if (input.value !== s.input) input.value = s.input;
    input.disabled = s.phase !== "running";
    $("pause-match").hidden = s.mode !== "race";
    $("pause-match").disabled = !["running", "paused"].includes(s.phase);
    text("pause-match", s.phase === "paused" ? "Resume" : "Pause");
    text("game-hint", s.phase === "paused" ? "Race paused." : "Type the passage below. Backspace is allowed.");
    const showingGo = s.phase === "running" && s.elapsedMs < 650;
    $("countdown").hidden = s.phase !== "countdown" && !showingGo;
    if (showingGo) text("countdown", "GO!");
    if (s.phase === "countdown") {
      const count = Math.max(1, Math.ceil((s.countdownUntil - now()) / 1000));
      text("countdown", count);
      if (count !== lastCount) { tone("count"); lastCount = count; }
    }
    if (s.phase !== lastPhase) {
      if (s.phase === "running") { tone("go"); input.focus(); mood("excited", "Ready, steady, type!"); }
      if (s.phase === "paused") mood("happy", "Take a breath. Your race is paused.");
      if (s.phase === "countdown") mood("happy", "Get ready for the countdown!");
      lastPhase = s.phase;
    }
    if (m.hearts < lastHearts && s.mode === "race") mood("surprised", "Slow down a little and aim for accuracy.");
    lastHearts = m.hearts;
  }
  function finishMatch() {
    if (!active || active.phase !== "finished") return;
    const s = active, m = engine.metrics(s);
    lastMatch = { id: s.id, date: new Date().toISOString(), mode: s.mode, difficulty: s.difficulty,
      passageId: s.initialPassageId, elapsedMs: s.elapsedMs, wpm: m.wpm, accuracy: m.accuracy,
      correct: m.correct, incorrect: m.incorrect, outcome: s.outcome, events: s.events };
    data.history.push(lastMatch);
    data.recovery = null;
    active = null;
    save();
    tone(s.outcome === "Game over" ? "lose" : "win");
    setPage("result");
  }
  function advance() {
    if (!active) return;
    engine.tick(active, now());
    if (active.phase === "finished") { finishMatch(); return; }
    renderGame();
    checkpoint();
  }
  $("game-input").addEventListener("input", (event) => {
    if (!active) return;
    engine.type(active, event.target.value, now());
    if (active.phase === "finished") { finishMatch(); return; }
    if (active.needsPassage) {
      const choices = store.available(passages, data.rotation, active.difficulty, active.category);
      const next = choices[Math.floor(Math.random() * choices.length)];
      if (next) {
        data.rotation = store.consume(passages, data.rotation, next, active.difficulty, active.category);
        engine.nextPassage(active, next);
      }
    }
    renderGame(); checkpoint();
  });
  for (const event of ["paste", "drop"]) $("game-input").addEventListener(event, (e) => e.preventDefault());
  $("pause-match").onclick = () => {
    if (!active) return;
    if (active.phase === "paused") engine.resume(active, now());
    else engine.pause(active, now());
    renderGame(); checkpoint(true);
  };
  $("restart-match").onclick = async () => {
    if (!active) return;
    const match = active, running = ["running", "countdown"].includes(match.phase) && match.mode === "race";
    if (running) engine.pause(match, now());
    const confirmed = await ask("Restart match?", "Your current attempt will be discarded.", "Restart");
    if (active !== match) return;
    if (confirmed) {
      const passage = passages.find((p) => p.id === match.initialPassageId);
      startMatch(match.mode, passage, match.difficulty, match.category);
    } else if (running) { engine.resume(match, now()); renderGame(); checkpoint(true); }
  };
  $("exit-match").onclick = () => navigate("play");
  $("start-match").onclick = () => requestStart(selectedMode(), selectedPassage, $("play-difficulty").value);
  $("play-difficulty").onchange = () => { pinnedPassage = null; updatePassages(); };
  $("play-category").onchange = () => { pinnedPassage = null; updatePassages(); };
  $("play-passage").onchange = () => {
    selectedPassage = passages.find((p) => p.id === $("play-passage").value);
    text("passage-preview", selectedPassage?.text || "");
  };
  all('input[name="mode"]').forEach((radio) => radio.addEventListener("change", updateReminder));

  function dateLabel(match) { return new Date(match.date).toLocaleString(); }
  function empty(container, message) {
    const p = document.createElement("p"); p.className = "muted"; p.textContent = message;
    container.replaceChildren(p);
  }
  function action(label, handler) {
    const button = document.createElement("button");
    button.type = "button"; button.className = "secondary-button"; button.textContent = label;
    button.onclick = handler;
    return button;
  }
  function recordRow(container, heading, detail, buttons = []) {
    const row = document.createElement("div"), info = document.createElement("div");
    const strong = document.createElement("strong"), small = document.createElement("small");
    row.className = "record-item"; strong.textContent = heading; small.textContent = detail;
    info.append(strong, small); row.append(info, ...buttons); container.append(row);
  }
  function records(container, matches, actions = false) {
    container.replaceChildren();
    if (!matches.length) { empty(container, "No completed matches yet."); return; }
    matches.forEach((match) => {
      const buttons = [];
      if (actions && match.passageId) buttons.push(action("Practice", () => practice(match)));
      if (actions && match.events.length) buttons.push(action("Replay", () => startReplay(match)));
      recordRow(container, match.wpm + " WPM · " + match.accuracy + "%",
        title(match.mode) + " · " + title(match.difficulty) + " · " + dateLabel(match), buttons);
    });
  }
  function renderHome() {
    const summary = store.summary(data.history), recent = [...data.history].reverse();
    text("sidebar-name", data.profile.nickname);
    text("home-best", summary.matches.length ? summary.best : "—");
    text("home-count", summary.matches.length);
    text("home-average", summary.matches.length ? summary.average : "—");
    text("home-accuracy", recent.length ? recent[0].accuracy + "%" : "—");
    records($("home-recent"), recent.slice(0, 5));
  }
  function metricCards(container, values) {
    container.replaceChildren();
    values.forEach(([label, value]) => {
      const card = document.createElement("div"), name = document.createElement("small"), number = document.createElement("strong");
      name.textContent = label; number.textContent = value; card.append(name, number); container.append(card);
    });
  }
  function renderResult() {
    if (!lastMatch) return;
    const m = lastMatch, best = store.summary(data.history).best;
    document.querySelector(".result-hero [data-vio]").dataset.vio = m.outcome === "Game over" ? "sad" : "excited";
    text("match-outcome", m.outcome);
    const resultMessage = m.outcome === "Game over" ? "Take a breath and try again." :
      m.wpm >= best && best > 0 ? "Personal best! Your speed leads your local history." : "Match complete. Your results are ready.";
    text("result-message", resultMessage + (m.accuracy < 95
      ? " Tip: slow down slightly and focus on accuracy." : " Tip: keep a steady rhythm as you build speed."));
    metricCards($("match-metrics"), [["WPM", m.wpm], ["Accuracy", m.accuracy + "%"],
      ["Correct characters", m.correct], ["Incorrect characters", m.incorrect],
      ["Duration", clock(m.elapsedMs)], ["Personal best", best + " WPM"]]);
    $("practice-replay").disabled = !m.passageId;
    $("record-replay").disabled = !m.events.length;
  }
  function renderLibrary() {
    const difficulty = $("library-difficulty").value, category = $("library-category").value;
    const list = $("library-list"); list.replaceChildren();
    passages.filter((p) => (difficulty === "all" || p.difficulty === difficulty) &&
      (category === "All categories" || p.category === category)).forEach((p) => {
      const use = action("Preview", () => {
        $("play-difficulty").value = p.difficulty; $("play-category").value = p.category;
        pinnedPassage = p.id;
        updatePassages(p.id);
        if (selectedPassage?.id !== p.id) {
          // A deliberate practice selection can bypass the random rotation.
          $("play-passage").append(option(p.id, p.id + " · " + p.category));
          $("play-passage").value = p.id; selectedPassage = p; text("passage-preview", p.text);
        }
        navigate("play");
      });
      recordRow(list, title(p.difficulty) + " · " + p.category, p.text, [use]);
    });
  }
  function renderChart() {
    const summary = store.summary(data.history, $("filter-mode").value, $("filter-difficulty").value);
    const chart = $("profile-chart"); chart.replaceChildren();
    if (summary.matches.length < 10) {
      empty(chart, "Complete 10 matching tests to unlock your performance chart (" + summary.matches.length + "/10).");
      return;
    }
    const bars = document.createElement("div"); bars.className = "mini-bars";
    bars.setAttribute("role", "img"); bars.setAttribute("aria-label", "WPM for the latest 20 matching tests");
    const matches = summary.matches.slice(-20), max = Math.max(1, ...matches.map((m) => m.wpm));
    matches.forEach((m) => {
      const bar = document.createElement("span"); bar.style.height = Math.max(2, m.wpm / max * 100) + "%";
      bar.title = m.wpm + " WPM · " + dateLabel(m); bars.append(bar);
    });
    chart.append(bars);
  }
  function compare() {
    const a = data.history.find((m) => m.id === $("compare-a").value);
    const b = data.history.find((m) => m.id === $("compare-b").value);
    if (!a || !b || a.id === b.id) { text("comparison", "Select two different matches to compare them."); return; }
    const signed = (n) => (n > 0 ? "+" : "") + n;
    text("comparison", "Second vs first · " + signed(b.wpm - a.wpm) + " WPM · " +
      signed(b.accuracy - a.accuracy) + " percentage points accuracy");
  }
  function renderProfile() {
    const summary = store.summary(data.history);
    text("profile-title", data.profile.nickname + "'s profile");
    metricCards($("profile-stats"), [["Matches", data.history.length], ["Personal best", summary.best + " WPM"],
      ["Average speed", summary.average + " WPM"]]);
    renderChart();
    const matches = [...data.history].reverse();
    for (const key of ["compare-a", "compare-b"]) {
      $(key).replaceChildren(...matches.map((m) => option(m.id, m.wpm + " WPM · " + dateLabel(m))));
    }
    if (matches.length > 1) $("compare-b").selectedIndex = 1;
    compare();
    records($("top-five"), [...data.history].sort((a, b) => b.wpm - a.wpm || b.accuracy - a.accuracy).slice(0, 5));
    records($("profile-history"), matches, true);
    const achievements = [
      ["First match", data.history.length >= 1, "Complete a match"],
      ["Steady practice", data.history.length >= 10, "Complete 10 matches"],
      ["Speed 50", summary.best >= 50, "Reach 50 WPM"],
      ["Perfect accuracy", data.history.some((m) => m.accuracy === 100 && m.correct > 0), "Finish with 100% accuracy"],
      ["Race winner", data.history.some((m) => m.mode === "race" && m.outcome === "Victory"), "Win a race"]
    ];
    $("achievements-list").replaceChildren();
    achievements.forEach(([name, earned, description]) =>
      recordRow($("achievements-list"), name + (earned ? " · Earned" : " · Locked"), description));
  }
  function practice(match) {
    const passage = passages.find((p) => p.id === match.passageId);
    if (!passage) return;
    chooseMode(match.mode); $("play-difficulty").value = passage.difficulty;
    $("play-category").value = passage.category; pinnedPassage = passage.id; updatePassages(passage.id);
    requestStart(match.mode, passage, passage.difficulty);
  }
  function stopReplay() {
    if (replay) clearInterval(replay.timer);
    replay = null;
  }
  function showReplay() {
    if (!replay) return;
    const elapsed = replay.elapsed + (replay.playing ? now() - replay.started : 0);
    const events = replay.match.events;
    let index = -1;
    while (index + 1 < events.length && events[index + 1].at <= elapsed) index++;
    const event = events[Math.max(0, index)];
    const passage = passages.find((p) => p.id === event?.passageId);
    if (passage) {
      paintPassage($("replay-passage"), passage, index < 0 ? "" : event.input);
      text("replay-input", index < 0 ? "" : event.input);
    }
    if (elapsed >= replay.match.elapsedMs) {
      replay.elapsed = replay.match.elapsedMs; replay.playing = false;
      text("replay-toggle", "Replay again");
    }
  }
  function startReplay(match) {
    stopReplay();
    replay = { match, elapsed: 0, started: now(), playing: true, timer: null };
    replay.timer = setInterval(showReplay, 100);
    setPage("replay"); text("replay-toggle", "Pause replay"); showReplay();
  }
  $("replay-toggle").onclick = () => {
    if (!replay) return;
    if (replay.playing) {
      replay.elapsed += now() - replay.started; replay.playing = false; text("replay-toggle", "Resume replay");
    } else {
      if (replay.elapsed >= replay.match.elapsedMs) replay.elapsed = 0;
      replay.started = now(); replay.playing = true; text("replay-toggle", "Pause replay");
    }
    showReplay();
  };
  $("replay-close").onclick = () => navigate("profile");
  $("play-again").onclick = () => navigate("play");
  $("practice-replay").onclick = () => { if (lastMatch) practice(lastMatch); };
  $("record-replay").onclick = () => { if (lastMatch?.events.length) startReplay(lastMatch); };
  $("share-match").onclick = async () => {
    if (!lastMatch) return;
    const m = lastMatch;
    const message = "Typing Speed Arena · " + title(m.mode) + " Challenge\n" + m.wpm +
      " WPM · " + m.accuracy + "% accuracy · " + clock(m.elapsedMs) + "\n" +
      m.correct + " correct · " + m.incorrect + " mistakes";
    try { await navigator.clipboard.writeText(message); notice("Match summary copied."); }
    catch { await ask("Copy match summary", message, "Close", ""); }
  };
  for (const key of ["library-difficulty", "library-category"]) $(key).onchange = renderLibrary;
  for (const key of ["filter-mode", "filter-difficulty"]) $(key).onchange = renderChart;
  for (const key of ["compare-a", "compare-b"]) $(key).onchange = compare;

  function applyTheme() { document.documentElement.dataset.theme = data.settings.theme; }
  $("theme").onchange = () => {
    const theme = $("theme").value;
    if (!["light", "dark"].includes(theme)) return;
    data.settings.theme = theme;
    applyTheme();
    if (!save()) notice("Theme applied for this session only. Browser storage is unavailable.");
  };
  function renderSettings() {
    $("nickname").value = data.profile.nickname;
    $("theme").value = data.settings.theme;
    $("default-difficulty").value = data.settings.difficulty;
    $("sound").checked = data.settings.sound;
    $("vio-messages").checked = data.settings.vioMessages;
    let bytes = 0;
    try {
      for (const key of [store.KEY, store.LEGACY, store.BACKUP]) bytes += (storage.getItem(key) || "").length * 2;
      text("storage-usage", "Arena data uses approximately " + (bytes / 1024).toFixed(1) + " KB in this browser.");
    } catch { text("storage-usage", "Browser storage is unavailable."); }
    $("export-backup").disabled = !storage;
  }
  $("save-settings").onclick = () => {
    const nickname = $("nickname").value.trim();
    if (!store.nicknameValid(nickname)) { notice("Use 3–16 letters, numbers or underscores for your nickname."); return; }
    data.profile.nickname = nickname;
    data.settings = { theme: $("theme").value, difficulty: $("default-difficulty").value,
      sound: $("sound").checked, vioMessages: $("vio-messages").checked };
    $("play-difficulty").value = data.settings.difficulty; pinnedPassage = null; selectedPassage = null;
    applyTheme(); text("sidebar-name", nickname);
    notice(save() ? "Preferences saved." : "Preferences applied for this session only.");
  };
  function download(raw, filename) {
    const url = URL.createObjectURL(new Blob([raw], { type: "application/json" }));
    const link = document.createElement("a"); link.href = url; link.download = filename;
    document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  $("export-data").onclick = () => {
    try {
      const raw = !writable && storage ? storage.getItem(store.KEY) ?? storage.getItem(store.LEGACY) : null;
      download(raw ?? JSON.stringify(data, null, 2), "typing-arena-data.json");
    } catch { notice("Could not read browser storage for export."); }
  };
  $("export-backup").onclick = () => {
    try {
      const raw = storage.getItem(store.BACKUP);
      if (!raw) { notice("No safety backup exists yet."); return; }
      download(raw, "typing-arena-backup.json");
    } catch { notice("Could not read the safety backup."); }
  };
  $("import-data").onchange = async (event) => {
    const file = event.target.files[0]; event.target.value = "";
    if (!file) return;
    try {
      const raw = await file.text(), parsed = JSON.parse(raw);
      if (!store.validate(parsed, passages)) throw new Error("This file is not a valid Arena backup.");
      if (!await ask("Import player data?", "Your current browser data will be backed up before replacement.", "Import")) return;
      data = store.importData(storage, raw, passages); writable = true;
      applyTheme(); text("sidebar-name", data.profile.nickname); renderSettings(); setPage("settings");
      notice("Player data imported.");
    } catch (error) { notice("Import failed. " + error.message); }
  };
  async function clearData(reset) {
    if (!await ask(reset ? "Reset all game data?" : "Clear all history?",
      "This removes " + (reset ? "your profile, settings and match history" : "your completed match history") +
      ". A safety backup will be created first.", reset ? "Reset data" : "Clear history")) return;
    try {
      if (!storage) throw new Error("Storage unavailable");
      store.backup(storage);
      const next = reset ? store.defaults() : { ...data, history: [], recovery: null };
      store.save(storage, next, passages);
      data = next; writable = true;
      applyTheme(); text("sidebar-name", data.profile.nickname); renderSettings();
      notice(reset ? "Game data reset." : "Match history cleared.");
    } catch { notice("Could not back up and save your data. Nothing was reset."); }
  }
  $("clear-history").onclick = () => clearData(false);
  $("reset-data").onclick = () => clearData(true);
  $("resume-recovery").onclick = () => {
    if (!data.recovery || active) return;
    try {
      active = engine.recover(data.recovery, passages, now());
      drawnPassage = ""; drawnInput = ""; lastPhase = ""; lastCount = ""; lastHearts = 5;
      if (active.phase === "finished") { finishMatch(); return; }
      setPage("game"); checkpoint(true); renderGame();
    } catch { notice("This checkpoint could not be recovered. It remains stored until you discard it."); }
  };
  $("discard-recovery").onclick = async () => {
    if (!await ask("Discard checkpoint?", "The unfinished match will be removed.", "Discard")) return;
    data.recovery = null; save(); $("recovery-banner").hidden = true;
  };
  $("tutorial").onclick = () => ask("How to play",
    "Race: finish the passage with five hearts. Every three mistakes costs one heart.\nTime: keep typing for three minutes, even when you switch tabs.\nBackspace is allowed, but mistakes remain in your accuracy score. Preview a passage before starting.",
    "Got it", "");
  $("menu-button").onclick = () => {
    const open = document.body.classList.toggle("menu-open");
    $("menu-button").setAttribute("aria-expanded", String(open));
  };
  document.addEventListener("click", (event) => {
    const link = event.target.closest("a[href^='#']");
    if (link) {
      const target = link.getAttribute("href").slice(1);
      if (!Object.hasOwn(pageNames, target)) return;
      event.preventDefault();
      if (link.dataset.mode) chooseMode(link.dataset.mode);
      navigate(target);
    } else if (!event.target.closest("#sidebar, #menu-button")) closeMenu();
  });
  document.addEventListener("keydown", (event) => { if (event.key === "Escape") closeMenu(); });
  window.addEventListener("hashchange", () => {
    const target = location.hash.slice(1) || "home";
    if (active && target !== "game") history.replaceState(null, "", "#game");
    navigate(target);
  });
  window.addEventListener("pagehide", () => checkpoint(true));
  document.addEventListener("visibilitychange", () => { if (!document.hidden) advance(); else checkpoint(true); });
  window.addEventListener("online", connection);
  window.addEventListener("offline", connection);
  function connection() { text("connection-status", navigator.onLine ? "Local play" : "Offline play"); }
  function offerUpdate(worker) {
    waitingWorker = worker;
    $("update-banner").hidden = !worker;
  }
  $("apply-update").onclick = () => {
    if (active) { notice("Finish or exit your match before updating."); return; }
    if (waitingWorker) { updateRequested = true; waitingWorker.postMessage({ type: "SKIP_WAITING" }); }
  };
  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    navigator.serviceWorker.register("./sw.js").then((registration) => {
      if (registration.waiting) offerUpdate(registration.waiting);
      registration.addEventListener("updatefound", () => {
        const worker = registration.installing;
        if (!worker) return;
        worker.addEventListener("statechange", () => {
          if (worker.state === "installed" && navigator.serviceWorker.controller) offerUpdate(worker);
        });
      });
    }).catch(() => { /* Online play remains available if offline installation fails. */ });
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (updateRequested) location.reload();
    });
  }
  all("[data-vio]").forEach((slot) => slot.append($("vio-art").content.cloneNode(true)));
  populateCategories();
  $("play-difficulty").value = data.settings.difficulty;
  applyTheme(); connection(); text("sidebar-name", data.profile.nickname);
  if (opened.warning) notice(opened.warning);
  const initial = location.hash.slice(1);
  setPage(Object.hasOwn(pageNames, initial) && !["game", "result", "replay"].includes(initial) ? initial : "home");
  setInterval(advance, 100);
})();
