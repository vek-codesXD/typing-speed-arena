const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");

// A small DOM substitute exercises event wiring without a browser dependency.
function createDashboard(storage = {
  data: new Map(),
  getItem(key) { return this.data.get(key) ?? null; },
  setItem(key, value) { this.data.set(key, value); }
}) {
  class Element {
    constructor() {
      this.value = "";
      this.textContent = "";
      this.style = {};
      this.attributes = {};
      this.events = {};
      this.children = [];
      const classes = new Set();
      Object.defineProperty(this, "className", {
        get: () => [...classes].join(" "),
        set: (value) => {
          classes.clear();
          value.split(/\s+/).filter(Boolean).forEach((name) => classes.add(name));
        }
      });
      this.classList = {
        add: (name) => classes.add(name),
        remove: (name) => classes.delete(name),
        contains: (name) => classes.has(name),
        toggle: (name, force) => {
          const enabled = force === undefined ? !classes.has(name) : force;
          if (enabled) classes.add(name);
          else classes.delete(name);
          return enabled;
        }
      };
    }
    addEventListener(name, handler) { this.events[name] = handler; }
    dispatch(name, event = {}) { this.events[name]?.(event); }
    setAttribute(name, value) { this.attributes[name] = String(value); }
    getAttribute(name) { return this.attributes[name] ?? null; }
    removeAttribute(name) { delete this.attributes[name]; }
    replaceChildren(...children) { this.children = children; }
    focus() { this.focused = true; document.activeElement = this; }
    contains(target) { return target === this; }
    getBoundingClientRect() { return { top: this.top ?? 10000 }; }
    showModal() { this.open = true; }
    close() { this.open = false; }
  }
  const elements = new Map();
  function get(id) {
    if (!elements.has(id)) elements.set(id, new Element());
    return elements.get(id);
  }
  get("difficulty").value = "medium";
  get("duration").value = "15";
  get("test-progress").firstElementChild = new Element();
  const html = fs.readFileSync(path.join(__dirname, "../index.html"), "utf8");
  const links = [...html.matchAll(/class="nav-link(?: active)?" href="([^"]+)"/g)].map((match) => {
    const link = new Element();
    link.setAttribute("href", match[1]);
    return link;
  });
  const document = {
    getElementById: get,
    querySelectorAll: () => links,
    createElement: () => new Element(),
    addEventListener: () => {}
  };
  let time = 0;
  const intervals = new Map();
  let nextInterval = 0;
  const windowEvents = {};
  const frames = [];
  const window = {
    location: { hash: "" }, innerWidth: 1200,
    requestAnimationFrame: (callback) => { frames.push(callback); return frames.length; },
    addEventListener: (name, handler) => { windowEvents[name] = handler; }
  };
  const context = {
    document, window, localStorage: storage, performance: { now: () => time },
    setInterval: (callback) => { intervals.set(++nextInterval, callback); return nextInterval; },
    clearInterval: (id) => intervals.delete(id)
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../script.js"), "utf8"), context);
  return {
    get, intervals, storage, links, window, windowEvents,
    flushFrames: () => { frames.splice(0).forEach((callback) => callback()); },
    sleep: (ms) => { time += ms; },
    advance: (ms) => { time += ms; [...intervals.values()].forEach((callback) => callback()); }
  };
}

test("input updates highlights and metrics, timeout finishes, restart resets UI", () => {
  const { get, intervals, advance } = createDashboard();
  const input = get("typing-input");
  const passage = get("passage").children.map((character) => character.textContent).join("");
  assert.ok(passage.length > 3);
  assert.equal(intervals.size, 0);
  input.value = passage.slice(0, 2) + "!";
  input.dispatch("input");
  assert.equal(intervals.size, 1);
  assert.equal(get("passage").children[0].classList.contains("correct"), true);
  assert.equal(get("passage").children[2].classList.contains("incorrect"), true);
  assert.equal(get("live-accuracy").textContent, 67);
  advance(15000);
  assert.equal(input.disabled, true);
  assert.equal(get("completed-tests").textContent, 1);
  assert.equal(get("test-results").hidden, false);
  assert.equal(intervals.size, 0);
  get("restart-test").dispatch("click");
  assert.equal(input.disabled, false);
  assert.equal(input.value, "");
  assert.equal(input.focused, true);
  assert.equal(get("test-results").hidden, true);
  assert.equal(get("test-progress").attributes["aria-valuenow"], "0");
});

test("changing settings resets an active test without recording it", () => {
  const { get, intervals } = createDashboard();
  get("typing-input").value = "T";
  get("typing-input").dispatch("input");
  get("duration").value = "30";
  get("duration").dispatch("change");
  assert.equal(intervals.size, 0);
  assert.equal(get("preview-time").textContent, "00:30");
  assert.equal(get("completed-tests").textContent, 0);
  get("difficulty").value = "hard";
  get("difficulty").dispatch("change");
  assert.equal(get("typing-input").value, "");
  assert.equal(get("test-status").textContent, "Ready");
});

test("completed results survive a fresh dashboard load", () => {
  const first = createDashboard();
  const passage = first.get("passage").children.map((character) => character.textContent).join("");
  const input = first.get("typing-input");
  input.value = passage.slice(0, 10);
  input.dispatch("input");
  first.advance(15000);
  assert.equal(first.get("completed-tests").textContent, 1);
  assert.equal(first.get("result-correct").textContent, 10);
  assert.equal(first.get("result-incorrect").textContent, 0);
  assert.equal(first.get("result-time").textContent, "15.0s");
  assert.equal(first.get("best-wpm").textContent, 8);
  const reloaded = createDashboard(first.storage);
  assert.equal(reloaded.get("completed-tests").textContent, 1);
  assert.equal(reloaded.get("average-wpm").textContent, 8);
  assert.equal(reloaded.get("history-rows").children.length, 1);
  assert.equal(reloaded.get("ranking-list").children.length, 1);
});

test("storage failure keeps results in memory and displays a warning", () => {
  const storage = { getItem: () => null, setItem: () => { throw new Error("Storage full"); } };
  const { get, advance } = createDashboard(storage);
  get("typing-input").value = "T";
  get("typing-input").dispatch("input");
  advance(15000);
  assert.equal(get("completed-tests").textContent, 1);
  assert.match(get("storage-note").textContent, /unavailable or unreadable/);
});

test("timeout near 80% explains the stop and restart accepts typing again", () => {
  const { get, advance } = createDashboard();
  const input = get("typing-input");
  const passage = get("passage").children.map((character) => character.textContent).join("");
  input.focus();
  input.value = passage.slice(0, Math.floor(passage.length * 0.8));
  input.dispatch("input");
  advance(15000);
  assert.equal(get("result-title").textContent, "Time is up");
  assert.match(get("result-help").textContent, /timer ended before/);
  assert.equal(get("restart-test").textContent, "Try again");
  assert.equal(get("restart-test").focused, true);
  assert.equal(input.disabled, true);
  get("restart-test").dispatch("click");
  assert.equal(input.disabled, false);
  input.value = "N";
  input.dispatch("input");
  assert.equal(get("test-status").textContent, "In progress");
});

test("navigation opens dialogs, selects destinations, and closes the mobile menu", () => {
  const { get, links, window, windowEvents } = createDashboard();
  const link = (href) => links.find((item) => item.getAttribute("href") === href);
  get("menu-button").dispatch("click");
  assert.equal(get("menu-button").getAttribute("aria-expanded"), "true");
  link("#history").dispatch("click");
  assert.equal(get("menu-button").getAttribute("aria-expanded"), "false");
  assert.equal(link("#history").getAttribute("aria-current"), "location");
  window.location.hash = "#difficulty";
  windowEvents.hashchange();
  assert.equal(link("#difficulty").getAttribute("aria-current"), "location");
  let prevented = false;
  link("#achievements").dispatch("click", { preventDefault: () => { prevented = true; } });
  assert.equal(prevented, true);
  assert.equal(get("preview-dialog").open, true);
  assert.match(get("dialog-description").textContent, /First test · Not yet/);
  get("close-dialog").dispatch("click");
  assert.equal(get("preview-dialog").open, false);
  link("#about").dispatch("click", { preventDefault: () => {} });
  assert.equal(get("dialog-title").textContent, "About Typing Speed Arena");
});

test("saving preserves results created in another tab", () => {
  const first = createDashboard();
  const second = createDashboard(first.storage);
  first.get("typing-input").value = "T";
  first.get("typing-input").dispatch("input");
  first.advance(15000);
  second.get("typing-input").value = "T";
  second.get("typing-input").dispatch("input");
  second.advance(15000);
  const reloaded = createDashboard(first.storage);
  assert.equal(reloaded.get("completed-tests").textContent, 2);
  first.windowEvents.storage({ key: "typingSpeedArena.results.v1" });
  assert.equal(first.get("completed-tests").textContent, 2);
});

test("changing settings after a suspended timer records the original test", () => {
  const { get, sleep, storage } = createDashboard();
  get("typing-input").value = "T";
  get("typing-input").dispatch("input");
  sleep(16000);
  get("duration").value = "60";
  get("difficulty").value = "hard";
  get("duration").dispatch("change");
  const records = JSON.parse(storage.getItem("typingSpeedArena.results.v1"));
  assert.equal(records.length, 1);
  assert.equal(records[0].durationSeconds, 15);
  assert.equal(records[0].difficulty, "medium");
  assert.equal(records[0].elapsedMs, 15000);
  assert.equal(get("preview-time").textContent, "01:00");
});

test("HTML has unique IDs and every script element reference exists", () => {
  const html = fs.readFileSync(path.join(__dirname, "../index.html"), "utf8");
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]);
  assert.equal(new Set(ids).size, ids.length);
  const script = fs.readFileSync(path.join(__dirname, "../script.js"), "utf8");
  for (const match of script.matchAll(/byId\("([^"]+)"\)/g)) {
    assert.ok(ids.includes(match[1]), "Missing element: " + match[1]);
  }
  for (const match of html.matchAll(/class="nav-link(?: active)?" href="#([^"]+)"/g)) {
    if (!["achievements", "about"].includes(match[1])) {
      assert.ok(ids.includes(match[1]), "Missing navigation target: " + match[1]);
    }
  }
});

test("accuracy placeholder returns after restart", () => {
  const { get } = createDashboard();
  assert.equal(get("live-accuracy").textContent, "--");
  assert.equal(get("accuracy-unit").hidden, true);
  get("typing-input").value = "T";
  get("typing-input").dispatch("input");
  assert.equal(get("accuracy-unit").hidden, false);
  assert.equal(typeof get("live-accuracy").textContent, "number");
  get("restart-test").dispatch("click");
  assert.equal(get("live-accuracy").textContent, "--");
  assert.equal(get("accuracy-unit").hidden, true);
});

test("navigation follows scrolling and brand returns to dashboard", () => {
  const { get, links, windowEvents, flushFrames } = createDashboard();
  const link = (href) => links.find((item) => item.getAttribute("href") === href);
  get("dashboard").top = -700;
  get("difficulty").top = -300;
  get("progress").top = 12;
  get("leaderboard").top = 12;
  get("history").top = 350;
  windowEvents.scroll();
  flushFrames();
  assert.equal(link("#progress").getAttribute("aria-current"), "location");
  link("#leaderboard").dispatch("click");
  windowEvents.scroll();
  flushFrames();
  assert.equal(link("#leaderboard").getAttribute("aria-current"), "location");
  get("brand-home").dispatch("click");
  assert.equal(link("#dashboard").getAttribute("aria-current"), "location");
  assert.equal(link("#leaderboard").getAttribute("aria-current"), null);
});

test("completed results populate the polished summary", () => {
  const { get, advance } = createDashboard();
  const passage = get("passage").children.map((character) => character.textContent).join("");
  get("typing-input").value = passage.slice(0, 4) + "!";
  get("typing-input").dispatch("input");
  advance(15000);
  assert.equal(get("result-wpm").textContent, 3);
  assert.equal(get("result-accuracy").textContent, "80%");
  assert.equal(get("result-correct").textContent, 4);
  assert.equal(get("result-incorrect").textContent, 1);
  assert.equal(get("result-best").textContent, "3 WPM");
});

test("an unmeasurable one-event passage is not saved and can be retried", () => {
  const { get, storage } = createDashboard();
  const passage = get("passage").children.map((character) => character.textContent).join("");
  const input = get("typing-input");
  input.value = passage;
  input.dispatch("input");
  assert.equal(get("result-title").textContent, "Test not scored");
  assert.equal(get("result-metrics").hidden, true);
  assert.equal(get("completed-tests").textContent, 0);
  assert.equal(storage.getItem("typingSpeedArena.results.v1"), null);
  get("restart-test").dispatch("click");
  assert.equal(input.disabled, false);
  assert.equal(input.value, "");
});

test("all difficulty and duration controls reset the selected session", () => {
  const { get, intervals } = createDashboard();
  const input = get("typing-input");
  for (const difficulty of ["easy", "medium", "hard"]) {
    for (const duration of [15, 30, 60]) {
      input.value = "T";
      input.dispatch("input");
      get("difficulty").value = difficulty;
      get("duration").value = String(duration);
      get("duration").dispatch("change");
      get("difficulty").dispatch("change");
      const passage = get("passage").children.map((character) => character.textContent).join("");
      const { passages } = require("../script.js");
      assert.ok(passages[difficulty].includes(passage));
      assert.equal(get("preview-time").textContent, duration === 60 ? "01:00" : "00:" + duration);
      assert.equal(input.value, "");
      assert.equal(intervals.size, 0);
    }
  }
});

test("multiple completed tests update history, average and best", () => {
  const { get, advance, storage } = createDashboard();
  const input = get("typing-input");
  const passage = get("passage").children.map((character) => character.textContent).join("");
  input.value = passage.slice(0, 10);
  input.dispatch("input");
  advance(15000);
  get("restart-test").dispatch("click");
  const next = get("passage").children.map((character) => character.textContent).join("");
  input.value = next.slice(0, 20);
  input.dispatch("input");
  advance(15000);
  assert.equal(get("completed-tests").textContent, 2);
  assert.equal(get("best-wpm").textContent, 16);
  assert.equal(get("average-wpm").textContent, 12);
  assert.equal(get("history-rows").children.length, 2);
  assert.equal(JSON.parse(storage.getItem("typingSpeedArena.results.v1")).length, 2);
});

test("finishing a passage early displays and saves exactly one result", () => {
  const { get, advance, intervals, storage } = createDashboard();
  const input = get("typing-input");
  const passage = get("passage").children.map((character) => character.textContent).join("");
  input.value = passage[0];
  input.dispatch("input");
  advance(5000);
  input.value = passage;
  input.dispatch("input");
  assert.equal(get("result-title").textContent, "Passage completed");
  assert.equal(get("result-time").textContent, "5.0s");
  assert.equal(get("result-correct").textContent, passage.length);
  assert.equal(get("result-accuracy").textContent, "100%");
  assert.equal(get("result-metrics").hidden, false);
  assert.equal(intervals.size, 0);
  advance(60000);
  assert.equal(JSON.parse(storage.getItem("typingSpeedArena.results.v1")).length, 1);
});

test("backspace updates live accuracy and character highlights", () => {
  const { get } = createDashboard();
  const input = get("typing-input");
  const passage = get("passage").children.map((character) => character.textContent).join("");
  input.value = passage.slice(0, 2) + "!";
  input.dispatch("input");
  assert.equal(get("live-accuracy").textContent, 67);
  input.value = passage.slice(0, 2);
  input.dispatch("input");
  assert.equal(get("live-accuracy").textContent, 100);
  assert.equal(get("passage").children[2].classList.contains("current"), true);
});

test("responsive styles define mobile and tablet layouts", () => {
  const css = fs.readFileSync(path.join(__dirname, "../style.css"), "utf8");
  assert.match(css, /@media \(max-width: 850px\)[\s\S]*?\.sidebar\s*\{\s*display: none/);
  assert.match(css, /\.sidebar\.open\s*\{\s*display: flex/);
  assert.match(css, /@media \(max-width: 600px\)[\s\S]*?\.stats-grid\s*\{\s*grid-template-columns: repeat\(2/);
  assert.match(css, /\.table-scroll\s*\{\s*overflow-x: auto/);
});
