const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const read = (name) => fs.readFileSync(path.join(__dirname, "..", name), "utf8");
const html = read("index.html");

test("controller element references exist and IDs are unique", () => {
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(new Set(ids).size, ids.length);
  for (const [, id] of read("arena.js").matchAll(/\$\("([^"]+)"\)/g)) {
    assert.ok(ids.includes(id), "Missing element " + id);
  }
  for (const page of ["home", "play", "game", "result", "replay", "library", "profile", "settings", "whats-new"]) {
    assert.ok(html.includes('data-page="' + page + '"'));
  }
});
test("responsive navigation, reduced motion and accessible controls are present", () => {
  const css = read("arena.css");
  assert.match(css, /max-width: 850px/);
  assert.match(css, /\.menu-open \.sidebar/);
  assert.match(css, /prefers-reduced-motion/);
  assert.match(html, /aria-controls="sidebar"/);
  assert.match(html, /aria-labelledby="modal-title"/);
});

function worker() {
  const listeners = {}, entries = new Map(), removed = [];
  const cache = {
    addAll: async (assets) => { for (const asset of assets) entries.set(asset, "cached " + asset); },
    match: async (request) => entries.get(typeof request === "string" ? request : "./" + new URL(request.url).pathname.slice(1))
  };
  const self = {
    location: { origin: "https://example.test" },
    registration: { scope: "https://example.test/" },
    clients: { claim: async () => {} },
    skipWaiting: () => { self.skipped = true; },
    addEventListener: (name, callback) => { listeners[name] = callback; }
  };
  const caches = { open: async () => cache, keys: async () => ["typing-arena-old", "typing-arena-v1.0.0", "other-app"],
    delete: async (key) => removed.push(key) };
  vm.runInNewContext(read("sw.js"), { self, caches, URL, Response, fetch: async () => { throw new Error("offline"); } });
  return { listeners, entries, removed, self };
}
test("offline installation caches every application asset and only removes old Arena caches", async () => {
  const { listeners, entries, removed, self } = worker();
  let pending;
  const event = { waitUntil: (promise) => { pending = promise; } };
  listeners.install(event); await pending;
  for (const asset of entries.keys()) {
    if (asset !== "./") assert.ok(fs.existsSync(path.join(__dirname, "..", asset)), asset);
  }
  for (const [, asset] of html.matchAll(/(?:src|href)="([^"]+\.(?:js|css|ico|svg|png))"/g)) {
    assert.ok(entries.has("./" + asset), "Not cached: " + asset);
  }
  listeners.activate(event); await pending;
  assert.deepEqual(removed, ["typing-arena-old"]);
  assert.equal(self.skipped, undefined);
  listeners.message({ data: { type: "SKIP_WAITING" } });
  assert.equal(self.skipped, true);
});
test("cached assets work offline and navigation falls back to the shell", async () => {
  const { listeners } = worker();
  let pending;
  listeners.install({ waitUntil: (p) => { pending = p; } }); await pending;
  const request = { method: "GET", url: "https://example.test/arena.js", mode: "cors" };
  listeners.fetch({ request, respondWith: (p) => { pending = p; } });
  assert.equal(await pending, "cached ./arena.js");
  listeners.fetch({ request: { ...request, url: "https://example.test/missing", mode: "navigate" },
    respondWith: (p) => { pending = p; } });
  assert.equal(await pending, "cached ./index.html");
  let handled = false;
  listeners.fetch({ request: { ...request, url: "https://other.test/file" }, respondWith: () => { handled = true; } });
  assert.equal(handled, false);
});
