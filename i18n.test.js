import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import { server } from "./http.js";
import { embedCatalogues } from "./scripts/embed-catalogues.mjs";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");
const config = JSON.parse(await read("./.coroid/i18n.json"));
const locales = [config.sourceLocale, ...config.targetLocales];
const autonyms = ["English", "Svenska", "日本語"];
const catalogues = Object.fromEntries(await Promise.all(locales.map(async (locale) => [
  locale,
  JSON.parse(await read("./locales/" + locale + ".json")),
])));
const page = await read("./index.html");
const source = catalogues["en-US"];
const bindings = [...page.matchAll(/data-(?:message|description|alt|label)="([^"]+)"/g)]
  .map(([, key]) => key);
const placeholders = (message) => [...message.matchAll(/\{\{\s*(\w+)\s*\}\}/g)]
  .map(([, name]) => name).sort();

test("catalogues contain all page, metadata, accessibility and status messages", () => {
  assert.deepEqual(locales, ["en-US", "sv-SE", "ja-JP"]);
  assert.equal(config.catalogs[0].format, "i18next-json");
  assert.deepEqual(config.protectedTerms, ["globalization-site", "Northwake", ...autonyms]);
  for (const locale of locales) {
    const catalogue = catalogues[locale];
    const forms = new Intl.PluralRules(locale).resolvedOptions().pluralCategories;
    const availability = forms.map((form) => "timetable.availability_" + form);
    const expected = [...bindings, "timetable.error", ...availability];
    assert.deepEqual(Object.keys(catalogue).sort(), expected.sort(), locale);
    assert.deepEqual(
      ["en-US", "sv-SE", "ja-JP"].map((id) => catalogue["language." + id]),
      autonyms,
    );
    for (const key of expected) {
      assert.ok(catalogue[key].trim(), locale + " " + key);
      const baseline = source[key] ?? source["timetable.availability_other"];
      assert.deepEqual(placeholders(catalogue[key]), placeholders(baseline), locale + " " + key);
      for (const term of config.protectedTerms) {
        if (baseline.includes(term)) assert.ok(catalogue[key].includes(term), locale + " " + key);
      }
    }
  }
  for (const binding of [
    'data-message="page.title"', 'data-description="page.description"',
    'data-alt="hero.imageAlt"', 'data-label="language.label"',
  ]) {
    assert.ok(page.includes(binding), binding);
  }
  assert.deepEqual([...page.matchAll(/<option value="([^"]+)"/g)].map(([, value]) => value), ["0", "1"]);
  for (const id of ["intro", "timetable", "duration", "trip", "when", "price", "availability", "boarding"]) {
    assert.equal([...page.matchAll(new RegExp(' id="' + id + '"', "g"))].length, 1, id);
  }
  assert.match(page, /<label for="trip"/);
  assert.match(page, /<p role="status" id="availability"/);
});

test("packaged messages are current, idempotent and safe inside a script block", () => {
  assert.equal(embedCatalogues(page, catalogues), page);
  const hostile = structuredClone(catalogues);
  hostile["en-US"]["hero.title"] = '</ScRiPt><script>alert("$&")</script>';
  const updated = embedCatalogues(page, hostile);
  const payload = updated.match(/<script type="application\/json" id="catalogues">([\s\S]*?)<\/script>/)[1];
  assert.ok(!payload.includes("<"));
  assert.deepEqual(JSON.parse(payload), hostile);
  assert.equal(embedCatalogues(updated, hostile), updated);
  assert.throws(() => embedCatalogues("", hostile), /one embedded catalogue block/);
  assert.throws(() => embedCatalogues(page + page, hostile), /one embedded catalogue block/);
  assert.throws(() => embedCatalogues(page, { ...hostile, "ja-JP": [] }), /non-empty object/);
});

test("the page falls back to English using the English plural rules", () => {
  const fixture = structuredClone(catalogues);
  delete fixture["ja-JP"]["hero.title"];
  delete fixture["ja-JP"]["timetable.availability_other"];
  const heading = { dataset: { message: "hero.title" } };
  let changeSailing;
  const trip = {
    value: "0",
    addEventListener(type, handler) {
      assert.equal(type, "change");
      changeSailing = handler;
    },
  };
  const when = {};
  const price = {};
  const status = {};
  const nodes = {
    "#catalogues": { textContent: JSON.stringify(fixture) },
    "#trip": trip,
    "#when": when,
    "#price": price,
    "#availability": status,
  };
  const document = {
    documentElement: {},
    querySelector: (selector) => nodes[selector],
    querySelectorAll: (selector) => selector === "[data-message]" ? [heading] : [],
  };
  const location = new URL("https://example.test/?locale=ja-JP");
  const module = page.match(/<script type="module">([\s\S]*?)<\/script>/)[1];
  runInNewContext(module, { document, location, URLSearchParams, window: { addEventListener() {} } });
  assert.equal(document.documentElement.lang, "ja-JP");
  assert.equal(heading.textContent, source["hero.title"]);
  assert.equal(when.dateTime, "2027-03-28T15:30:00Z");
  assert.equal(status.textContent, "8 seats left");
  trip.value = "1";
  changeSailing();
  assert.equal(status.textContent, "1 seat left");
  assert.equal(when.dateTime, "2027-03-28T22:30:00Z");
  assert.equal(price.textContent, new Intl.NumberFormat("ja-JP", { style: "currency", currency: "JPY" }).format(18900));
});

test("locale query URLs keep the HTTP contract and catalogues aren't served separately", async (t) => {
  server.listen(0, "127.0.0.1");
  t.after(() => server.close());
  await once(server, "listening");
  const get = (path) => fetch("http://127.0.0.1:" + server.address().port + path);
  for (const locale of locales) {
    const response = await get("/?locale=" + locale);
    assert.equal(response.status, 200);
    assert.equal(await response.text(), page);
  }
  for (const path of ["/missing", "/locales/sv-SE.json", "/.coroid/i18n.json"]) {
    const response = await get(path);
    assert.equal(response.status, 404);
    assert.equal(await response.text(), "");
  }
  const image = await get("/crossing.svg");
  assert.equal(image.status, 200);
  assert.match(image.headers.get("content-type"), /^image\/svg\+xml/);
});
