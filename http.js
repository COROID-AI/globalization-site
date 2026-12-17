import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
const assets = new Map([
  ["/index.html", "text/html"],
  ["/style.css", "text/css"],
  ["/sailings.js", "text/javascript"],
  ["/crossing.svg", "image/svg+xml"],
]);
export const server = createServer(async (req, res) => {
  const { pathname } = new URL(req.url, "http://localhost");
  const file = pathname === "/" ? "/index.html" : pathname;
  if (!assets.has(file)) return res.writeHead(404).end();
  try {
    const body = await readFile(new URL("." + file, import.meta.url));
    res
      .writeHead(200, { "Content-Type": assets.get(file) + "; charset=utf-8" })
      .end(body);
  } catch {
    res.writeHead(500).end();
  }
});
