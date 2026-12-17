import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { DEFAULT_LOCALE, resolveLocale } from "./l10n.js";
import { renderErrorPage, renderPage } from "./page.js";

const page = "/index.html";
const assets = new Map([
  ["/index.html", "text/html"],
  ["/style.css", "text/css"],
  ["/sailings.js", "text/javascript"],
  ["/l10n.js", "text/javascript"],
  ["/crossing.svg", "image/svg+xml"],
]);

const readAsset = (file) => readFile(new URL("." + file, import.meta.url));

// The locale comes from ?locale= on every request, including error responses.
// `readAsset` can be replaced in tests to exercise the server error path.
export function createSiteServer({ readAsset: read = readAsset } = {}) {
  return createServer(async (req, res) => {
    let url;
    try {
      url = new URL(req.url, "http://localhost");
    } catch {
      return sendError(res, 404, DEFAULT_LOCALE);
    }
    const locale = resolveLocale(url.searchParams.get("locale"));
    const file = url.pathname === "/" ? page : url.pathname;
    if (!assets.has(file)) return sendError(res, 404, locale);
    try {
      const body = await read(file);
      if (file === page) {
        const html = renderPage(body.toString("utf8"), locale);
        return res
          .writeHead(200, {
            "Content-Type": "text/html; charset=utf-8",
            "Content-Language": locale,
          })
          .end(html);
      }
      res
        .writeHead(200, { "Content-Type": assets.get(file) + "; charset=utf-8" })
        .end(body);
    } catch {
      sendError(res, 500, locale);
    }
  });
}

function sendError(res, status, locale) {
  let html;
  try {
    html = renderErrorPage(locale, status);
  } catch {
    return res.writeHead(status).end();
  }
  res
    .writeHead(status, {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Language": locale,
    })
    .end(html);
}

export const server = createSiteServer();
