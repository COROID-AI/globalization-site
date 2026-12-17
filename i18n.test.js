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
    const counted = ["timetable.availability", "timetable.bikes"].flatMap((key) =>
      forms.map((form) => key + "_" + form),
    );
    const expected = [...bindings, "timetable.error", ...counted];
    assert.deepEqual(Object.keys(catalogue).sort(), expected.sort(), locale);
    assert.deepEqual(
      ["en-US", "sv-SE", "ja-JP"].map((id) => catalogue["language." + id]),
      autonyms,
    );
    for (const key of expected) {
      assert.ok(catalogue[key].trim(), locale + " " + key);
      const baseline = source[key] ?? source[key.replace(/_[^_]+$/, "_other")];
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
  for (const id of ["intro", "timetable", "duration", "trip", "when", "price", "availability", "bikes", "boarding"]) {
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

test("the lock note has its own source message below the bicycle policy", () => {
  assert.match(page, /<p id="bikes"><\/p>\s*<p id="lock" data-message="timetable\.lock"><\/p>/);
  assert.equal(source["timetable.lock"], "Bring your own lock.");
  assert.doesNotMatch(Object.values(source).join("\n"), /no reservation is required/i);
});

test("the page falls back to English using the English plural rules", () => {
  const fixture = structuredClone(catalogues);
  delete fixture["ja-JP"]["hero.title"];
  delete fixture["ja-JP"]["timetable.availability_other"];
  delete fixture["ja-JP"]["timetable.bikes_other"];
  delete fixture["ja-JP"]["timetable.lock"];
  const heading = { dataset: { message: "hero.title" } };
  const lock = { dataset: { message: "timetable.lock" } };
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
  const bikes = {};
  const nodes = {
    "#catalogues": { textContent: JSON.stringify(fixture) },
    "#trip": trip,
    "#when": when,
    "#price": price,
    "#availability": status,
    "#bikes": bikes,
  };
  const document = {
    documentElement: {},
    querySelector: (selector) => nodes[selector],
    querySelectorAll: (selector) => selector === "[data-message]" ? [heading, lock] : [],
  };
  const location = new URL("https://example.test/?locale=ja-JP");
  const module = page.match(/<script type="module">([\s\S]*?)<\/script>/)[1];
  const context = { document, location, URLSearchParams, window: { addEventListener() {} } };
  runInNewContext(module, context);
  assert.equal(document.documentElement.lang, "ja-JP");
  assert.equal(heading.textContent, source["hero.title"]);
  assert.equal(when.dateTime, "2027-03-28T15:30:00Z");
  assert.equal(status.textContent, "8 seats left");
  const bicyclePolicy = "Each sailing allows up to 1 bicycle. Advance reservation is required.";
  assert.equal(bikes.textContent, bicyclePolicy);
  assert.equal(lock.textContent, "Bring your own lock.");
  assert.deepEqual(placeholders(source["timetable.bikes_one"]), ["limit"]);
  assert.deepEqual(placeholders(source["timetable.bikes_other"]), ["limit"]);
  assert.equal(
    runInNewContext('message("timetable.bikes", 1, "limit")', context),
    bicyclePolicy,
  );
  assert.equal(
    runInNewContext('message("timetable.bikes", 2, "limit")', context),
    "Each sailing allows up to 2 bicycles. Advance reservation is required.",
  );
  trip.value = "1";
  changeSailing();
  assert.equal(status.textContent, "1 seat left");
  assert.equal(bikes.textContent, bicyclePolicy);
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
