import test from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { DEFAULT_LOCALE, SUPPORTED_LOCALES, formatMessage, parseMessage } from "./l10n.js";

const directory = new URL("./locales/", import.meta.url);
const catalogs = Object.fromEntries(
  await Promise.all(
    SUPPORTED_LOCALES.map(async (locale) => [
      locale,
      JSON.parse(await readFile(new URL(`${locale}.json`, directory), "utf8")),
    ]),
  ),
);
const source = catalogs[DEFAULT_LOCALE];
const translations = SUPPORTED_LOCALES.filter((locale) => locale !== DEFAULT_LOCALE);

function* walk(nodes) {
  for (const node of nodes) {
    yield node;
    if (node?.type === "plural") {
      for (const branch of node.options.values()) yield* walk(branch);
    }
  }
}

// Placeholder names and kinds, e.g. { pier: "text", minutes: "plural" }.
const placeholders = (message) =>
  Object.fromEntries(
    [...walk(parseMessage(message))]
      .filter((node) => node?.type)
      .map((node) => [node.name, node.type])
      .sort(),
  );

const literalText = (message) =>
  [...walk(parseMessage(message))].filter((node) => typeof node === "string").join("");

test("there is one JSON catalog per supported locale", async () => {
  const files = (await readdir(directory)).filter((file) => file.endsWith(".json"));
  assert.deepEqual(files.sort(), SUPPORTED_LOCALES.map((locale) => `${locale}.json`).sort());
});

test("every catalog has exactly the source keys", () => {
  for (const locale of translations) {
    assert.deepEqual(Object.keys(catalogs[locale]).sort(), Object.keys(source).sort(), locale);
  }
});

test("every message is a non-empty, valid ICU message", () => {
  for (const [locale, catalog] of Object.entries(catalogs)) {
    for (const [key, message] of Object.entries(catalog)) {
      assert.equal(typeof message, "string", `${locale} ${key}`);
      assert.notEqual(message.trim(), "", `${locale} ${key}`);
      assert.doesNotThrow(() => parseMessage(message), `${locale} ${key}`);
    }
  }
});

test("translations keep the source placeholders", () => {
  for (const locale of translations) {
    for (const [key, message] of Object.entries(source)) {
      assert.deepEqual(
        placeholders(catalogs[locale][key]),
        placeholders(message),
        `${locale} ${key}`,
      );
    }
  }
});

test("plural messages cover exactly the plural categories of their locale", () => {
  for (const [locale, catalog] of Object.entries(catalogs)) {
    const categories = new Intl.PluralRules(locale).resolvedOptions().pluralCategories;
    for (const [key, message] of Object.entries(catalog)) {
      for (const node of walk(parseMessage(message))) {
        if (node?.type !== "plural") continue;
        const selectors = [...node.options.keys()].filter((s) => !s.startsWith("="));
        assert.deepEqual(selectors.sort(), [...categories].sort(), `${locale} ${key}`);
      }
    }
  }
});

test("operational numbers come from data, never from catalog text", () => {
  for (const [locale, catalog] of Object.entries(catalogs)) {
    for (const [key, message] of Object.entries(catalog)) {
      assert.doesNotMatch(message, /\p{Nd}/u, `${locale} ${key}`);
    }
  }
});

test("the Northwake name is kept in every locale", () => {
  const branded = Object.keys(source).filter((key) => source[key].includes("Northwake"));
  assert.ok(branded.length > 0);
  for (const locale of translations) {
    for (const key of branded) {
      assert.match(catalogs[locale][key], /Northwake/, `${locale} ${key}`);
    }
  }
});

test("Swedish and Japanese messages are translated", () => {
  for (const locale of translations) {
    for (const [key, message] of Object.entries(source)) {
      assert.notEqual(catalogs[locale][key], message, `${locale} ${key} is untranslated`);
    }
  }
  for (const [key, message] of Object.entries(catalogs["ja-JP"])) {
    assert.match(message, /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u, key);
    assert.doesNotMatch(literalText(message), /[?!,]/, `${key} uses ASCII punctuation`);
  }
});

test("the bicycle policy is one message with a plural limit placeholder", () => {
  for (const [locale, catalog] of Object.entries(catalogs)) {
    assert.deepEqual(placeholders(catalog["timetable.bikes"]), { limit: "plural" }, locale);
  }
});

test("bicycle limits use each locale's singular and plural forms", () => {
  const expected = {
    "en-US": [
      [1, "Each sailing allows up to 1 bicycle. Advance reservation is required."],
      [2, "Each sailing allows up to 2 bicycles. Advance reservation is required."],
      [10, "Each sailing allows up to 10 bicycles. Advance reservation is required."],
    ],
    "sv-SE": [
      [1, "Upp till 1 cykel får tas med på varje avgång. Förhandsbokning krävs."],
      [2, "Upp till 2 cyklar får tas med på varje avgång. Förhandsbokning krävs."],
      [10, "Upp till 10 cyklar får tas med på varje avgång. Förhandsbokning krävs."],
    ],
    "ja-JP": [
      [1, "自転車は各便1台までお持ち込みいただけます。事前のご予約が必要です。"],
      [2, "自転車は各便2台までお持ち込みいただけます。事前のご予約が必要です。"],
      [10, "自転車は各便10台までお持ち込みいただけます。事前のご予約が必要です。"],
    ],
  };
  assert.deepEqual(Object.keys(expected), SUPPORTED_LOCALES);
  for (const [locale, cases] of Object.entries(expected)) {
    for (const [limit, text] of cases) {
      assert.equal(formatMessage(locale, catalogs[locale]["timetable.bikes"], { limit }), text);
    }
  }
});

// Copy from the earlier bicycle policy, before advance reservation was required.
const NO_RESERVATION = [/no reservation/i, /ingen bokning/i, /予約(?:は)?不要/];

test("no catalog keeps the old no-reservation copy", () => {
  for (const [locale, catalog] of Object.entries(catalogs)) {
    for (const [key, message] of Object.entries(catalog)) {
      for (const old of NO_RESERVATION) assert.doesNotMatch(message, old, `${locale} ${key}`);
    }
  }
});

test("the lock note is its own message, separate from the bicycle policy", () => {
  const expected = {
    "en-US": "Bring your own lock.",
    "sv-SE": "Ta med eget lås.",
    "ja-JP": "鍵はご自身でご用意ください。",
  };
  assert.deepEqual(Object.keys(expected), SUPPORTED_LOCALES);
  for (const [locale, text] of Object.entries(expected)) {
    const catalog = catalogs[locale];
    assert.deepEqual(placeholders(catalog["timetable.lock"]), {}, locale);
    assert.equal(formatMessage(locale, catalog["timetable.lock"]), text);
    assert.ok(!catalog["timetable.bikes"].includes(text), `${locale} bicycle policy repeats the lock note`);
  }
});
