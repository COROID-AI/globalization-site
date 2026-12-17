import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_LOCALE,
  LOCALES,
  SUPPORTED_LOCALES,
  formatDeparture,
  formatFare,
  formatMessage,
  parseMessage,
  resolveLocale,
} from "./l10n.js";

// ICU versions differ in which space they put inside dates and amounts
// (U+0020, U+00A0 or U+202F), so compare the visible characters.
const plain = (text) => text.replace(/[\u00a0\u202f\u2009]/g, " ");

test("en-US is the source locale, with sv-SE and ja-JP added", () => {
  assert.equal(DEFAULT_LOCALE, "en-US");
  assert.deepEqual(SUPPORTED_LOCALES, ["en-US", "sv-SE", "ja-JP"]);
});

test("supported locale tags are matched in any letter case", () => {
  for (const locale of SUPPORTED_LOCALES) {
    assert.equal(resolveLocale(locale), locale);
    assert.equal(resolveLocale(locale.toLowerCase()), locale);
    assert.equal(resolveLocale(locale.toUpperCase()), locale);
  }
});

test("missing, malformed or unsupported locales fall back to en-US", () => {
  const requests = [
    undefined,
    null,
    42,
    "",
    " ",
    "fr-FR",
    "en-GB",
    "sv",
    "ja",
    "sv-FI",
    "ja-JP-u-ca-japanese",
    "en_US",
    "sv_SE",
    "toString",
    "__proto__",
    "../../etc/passwd",
    "<script>alert(1)</script>",
  ];
  for (const requested of requests) {
    assert.equal(resolveLocale(requested), "en-US", String(requested));
  }
});

test("each market has its own fixed fare and time zone", () => {
  assert.deepEqual(
    Object.fromEntries(
      Object.entries(LOCALES).map(([locale, settings]) => [locale, { ...settings }]),
    ),
    {
      "en-US": { dir: "ltr", timeZone: "America/New_York", currency: "USD", fare: 124.5 },
      "sv-SE": { dir: "ltr", timeZone: "Europe/Stockholm", currency: "SEK", fare: 1290 },
      "ja-JP": { dir: "ltr", timeZone: "Asia/Tokyo", currency: "JPY", fare: 18900 },
    },
  );
});

test("fares use standard currency precision for each market", () => {
  assert.equal(plain(formatFare("en-US")), "$124.50");
  assert.equal(plain(formatFare("sv-SE")), "1 290,00 kr");
  assert.equal(plain(formatFare("ja-JP")), "￥18,900");
});

// On 2027-03-28 New York is already on daylight time (UTC-4), Stockholm
// switches to summer time (UTC+2) at 01:00 UTC that day, and Tokyo (UTC+9)
// has already reached 29 March.
test("departures use the market time zone with medium date and short time", () => {
  const expected = {
    "en-US": ["Mar 28, 2027, 11:30 AM", "Mar 28, 2027, 6:30 PM"],
    "sv-SE": ["28 mars 2027 17:30", "29 mars 2027 00:30"],
    "ja-JP": ["2027/03/29 0:30", "2027/03/29 7:30"],
  };
  for (const [locale, [first, second]] of Object.entries(expected)) {
    assert.equal(plain(formatDeparture(locale, "2027-03-28T15:30:00Z")), first);
    assert.equal(plain(formatDeparture(locale, "2027-03-28T22:30:00Z")), second);
  }
});

test("formatting refuses locales without market settings", () => {
  assert.throws(() => formatFare("fr-FR"), RangeError);
  assert.throws(() => formatDeparture("de-DE", "2027-03-28T15:30:00Z"), RangeError);
  assert.throws(() => formatMessage("toString", "Hi"), RangeError);
});

test("seat counts follow each locale's plural rules", () => {
  const messages = {
    "en-US": "{seats, plural, one {# seat left} other {# seats left}}",
    "sv-SE": "{seats, plural, one {# plats kvar} other {# platser kvar}}",
    "ja-JP": "{seats, plural, other {残り#席}}",
  };
  const expected = {
    "en-US": [[0, "0 seats left"], [1, "1 seat left"], [2, "2 seats left"], [8, "8 seats left"], [1200, "1,200 seats left"]],
    "sv-SE": [[0, "0 platser kvar"], [1, "1 plats kvar"], [2, "2 platser kvar"], [8, "8 platser kvar"], [1200, "1 200 platser kvar"]],
    "ja-JP": [[0, "残り0席"], [1, "残り1席"], [8, "残り8席"], [1200, "残り1,200席"]],
  };
  for (const [locale, cases] of Object.entries(expected)) {
    for (const [seats, text] of cases) {
      assert.equal(plain(formatMessage(locale, messages[locale], { seats })), text);
    }
  }
});

test("messages support named, nested and exact-match placeholders", () => {
  assert.equal(
    formatMessage("en-US", "Show your ticket at Pier {pier}.", { pier: "4" }),
    "Show your ticket at Pier 4.",
  );
  assert.equal(
    formatMessage("en-US", "{n, plural, =0 {Sold out} one {# seat} other {# seats}}", { n: 0 }),
    "Sold out",
  );
  assert.equal(
    formatMessage("en-US", "{n, plural, other {# of {total}}}", { n: 3, total: 9 }),
    "3 of 9",
  );
});

test("apostrophes follow ICU quoting rules", () => {
  assert.equal(formatMessage("en-US", "We couldn't find it"), "We couldn't find it");
  assert.equal(
    formatMessage("en-US", "Use '{braces}', ''quotes'' and '#'"),
    "Use {braces}, 'quotes' and '#'",
  );
  assert.equal(formatMessage("en-US", "{n, plural, other {'#' is #}}", { n: 5 }), "# is 5");
});

test("malformed messages and missing values fail loudly", () => {
  const malformed = [
    "{seats, plural, one {# seat}}",
    "Unclosed {name",
    "Stray } brace",
    "{ }",
    "{n, select, a {x} other {y}}",
    "{n, plural, one {x} one {y} other {z}}",
    "{n, plural, sometimes {x} other {y}}",
    "{n, plural, few {x}",
  ];
  for (const message of malformed) {
    assert.throws(() => parseMessage(message), SyntaxError, message);
  }
  assert.throws(() => formatMessage("en-US", "Pier {pier}"), /"pier"/);
  assert.throws(
    () => formatMessage("en-US", "{n, plural, other {#}}", { n: "8" }),
    TypeError,
  );
});
