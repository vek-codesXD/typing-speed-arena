// Small local preview server. No dependencies required.
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const files = new Map([
  ["index.html", "text/html; charset=utf-8"],
  ["style.css", "text/css; charset=utf-8"], ["arena.css", "text/css; charset=utf-8"],
  ...["script.js", "passages.js", "game-engine.js", "arena-data.js", "arena.js", "sw.js"]
    .map((name) => [name, "text/javascript; charset=utf-8"]),
  ["favicon.ico", "image/x-icon"], ["favicon.svg", "image/svg+xml"],
  ["apple-touch-icon.png", "image/png"]
]);
const port = Number(process.argv[2] || process.env.PORT || 8765);
http.createServer((request, response) => {
  const pathname = new URL(request.url, "http://localhost").pathname;
  const name = pathname === "/" ? "index.html" : pathname.slice(1);
  if (!files.has(name)) { response.writeHead(404); response.end("Not found"); return; }
  fs.readFile(path.join(__dirname, name), (error, content) => {
    if (error) { response.writeHead(404); response.end("Not found"); return; }
    response.writeHead(200, { "Content-Type": files.get(name), "Cache-Control": "no-cache" });
    response.end(content);
  });
}).listen(port, "127.0.0.1", () => console.log("Preview at http://127.0.0.1:" + port));
