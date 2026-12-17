import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { errorMessage, renderTimetable, selectLocale } from "./timetable.js";

const assets = new Map([
  ["/index.html", "text/html"],
  ["/style.css", "text/css"],
  ["/sailings.js", "text/javascript"],
  ["/crossing.svg", "image/svg+xml"],
]);

function sendError(res, locale, status) {
  res.writeHead(status, {
    "Content-Type": "text/plain; charset=utf-8",
    "Content-Language": locale,
  }).end(errorMessage(locale, status));
}

export const server = createServer(async (req, res) => {
  const { pathname, searchParams } = new URL(req.url, "http://localhost");
  const locale = selectLocale(searchParams.get("locale"));
  const file = pathname === "/" ? "/index.html" : pathname;
  if (!assets.has(file)) return sendError(res, locale, 404);

  try {
    const body = await readFile(new URL("." + file, import.meta.url), "utf8");
    const headers = { "Content-Type": assets.get(file) + "; charset=utf-8" };
    if (file === "/index.html") {
      const html = renderTimetable(body, locale);
      headers["Content-Language"] = locale;
      return res.writeHead(200, headers).end(html);
    }
    res.writeHead(200, headers).end(body);
  } catch {
    sendError(res, locale, 500);
  }
});
