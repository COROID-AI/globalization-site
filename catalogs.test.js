import test from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { DEFAULT_LOCALE, SUPPORTED_LOCALES, parseMessage } from "./l10n.js";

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
