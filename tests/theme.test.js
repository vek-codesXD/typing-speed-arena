const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const data = require("../arena-data.js");
const engine = require("../game-engine.js");
const passages = require("../passages.js");
const read = (file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8");

function settingsPage(storage) {
  const elements = new Map();
  function element(id) {
    if (!elements.has(id)) {
      elements.set(id, { value: "", dataset: {}, classList: { remove() {}, toggle() {} },
        setAttribute() {}, removeAttribute() {}, replaceChildren() {}, addEventListener() {} });
    }
    return elements.get(id);
  }
  const document = { documentElement: { dataset: {} }, body: element("body"),
    getElementById: element, querySelectorAll: () => [], addEventListener() {} };
  const location = { hash: "#settings", protocol: "https:" };
  const window = { localStorage: storage, scrollTo() {}, addEventListener() {} };
  const history = { replaceState() {}, pushState() {} };
  const Option = class { constructor(label, value) { this.label = label; this.value = value; } };
  vm.runInNewContext(read("arena.js"), { document, window, location, history, Option,
    navigator: { onLine: true }, ArenaData: data, ArenaEngine: engine,
    ARENA_PASSAGES: passages, setInterval() {} });
  return { root: document.documentElement, element };
}

test("theme changes immediately and survives reopening in both directions", () => {
  const values = new Map();
  const storage = { getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value) };
  let page = settingsPage(storage);
  assert.equal(page.root.dataset.theme, "light");
  page.element("theme").value = "dark";
  page.element("theme").onchange();
  assert.equal(page.root.dataset.theme, "dark");
  assert.equal(JSON.parse(storage.getItem(data.KEY)).settings.theme, "dark");
  page = settingsPage(storage);
  assert.equal(page.root.dataset.theme, "dark");
  assert.equal(page.element("theme").value, "dark");
  page.element("theme").value = "light";
  page.element("theme").onchange();
  assert.equal(page.root.dataset.theme, "light");
  assert.equal(settingsPage(storage).root.dataset.theme, "light");
});

test("dark colors are defined on the document root and light keeps its defaults", () => {
  const css = read("arena.css");
  const dark = css.match(/:root\[data-theme="dark"\]\s*\{([^}]+)\}/)?.[1];
  assert.ok(dark);
  for (const variable of ["background", "surface", "text", "muted", "border", "purple", "purple-dark", "lavender"]) {
    assert.match(dark, new RegExp("--" + variable + "\\s*:"));
  }
  assert.match(dark, /color-scheme:\s*dark/);
  assert.match(read("style.css"), /:root\s*\{[^}]*--background:\s*#f7f5ff/);
});
