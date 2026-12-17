import { mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const startMarker = '<script type="application/json" id="catalogues">\n';
const endMarker = "\n    </script><!-- End embedded catalogues -->";
const locales = ["en-US", "sv-SE", "ja-JP"];

export function embedCatalogues(page, catalogues) {
  const start = page.indexOf(startMarker);
  const end = page.indexOf(endMarker);
  if (start === -1 || end < start + startMarker.length ||
      start !== page.lastIndexOf(startMarker) || end !== page.lastIndexOf(endMarker)) {
    throw new Error("Expected one embedded catalogue block in index.html.");
  }

  for (const locale of locales) {
    const catalogue = catalogues[locale];
    if (!catalogue || typeof catalogue !== "object" || Array.isArray(catalogue) ||
        !Object.keys(catalogue).length ||
        Object.values(catalogue).some((message) => typeof message !== "string" || !message.trim())) {
      throw new Error(locale + " catalogue must be a non-empty object of messages.");
    }
  }

  const payload = JSON.stringify(catalogues, null, 2).replaceAll("<", "\\u003c");
  return page.slice(0, start + startMarker.length) + payload + page.slice(end);
}

async function main(args) {
  const check = args.length === 1 && args[0] === "--check";
  if (args.length && !check) throw new Error("Usage: node scripts/embed-catalogues.mjs [--check]");

  const pagePath = new URL("../index.html", import.meta.url);
  const page = await readFile(pagePath, "utf8");
  const entries = await Promise.all(locales.map(async (locale) => {
    const path = new URL("../locales/" + locale + ".json", import.meta.url);
    const raw = await readFile(path, "utf8");
    try {
      return [locale, JSON.parse(raw)];
    } catch (error) {
      throw new Error("Invalid JSON in " + locale + " catalogue.", { cause: error });
    }
  }));
  const packed = embedCatalogues(page, Object.fromEntries(entries));
  if (packed === page) return;
  if (check) throw new Error("Embedded catalogues are stale. Run node scripts/embed-catalogues.mjs.");

  const staging = await mkdtemp(new URL("../.embed-", import.meta.url));
  const temporary = join(staging, "index.html");
  try {
    await writeFile(temporary, packed);
    await rename(temporary, pagePath);
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main(process.argv.slice(2));
}
