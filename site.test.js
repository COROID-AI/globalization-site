import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { connect } from "node:net";
import { createSiteServer } from "./http.js";
import { SUPPORTED_LOCALES } from "./l10n.js";
import { catalogs } from "./page.js";
import { sailings } from "./timetable.js";

const plain = (text) => text.replace(/\s/g, " ");
const ENTITIES = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'" };
const decode = (html) => html.replace(/&(?:amp|lt|gt|quot|#39);/g, (e) => ENTITIES[e]);

async function startSite(options) {
  const server = createSiteServer(options);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address();
  return {
    port,
    get: (path) => fetch(`http://127.0.0.1:${port}${path}`),
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

let site;
before(async () => {
  site = await startSite();
});
after(() => site.close());

async function page(path) {
  const response = await site.get(path);
  assert.equal(response.status, 200, path);
  return { response, html: await response.text() };
}

function capture(html, pattern) {
  const match = pattern.exec(html);
  assert.ok(match, `no match for ${pattern}`);
  return decode(match[1]);
}

const byId = (html, id) =>
  capture(html, new RegExp(`<(?:time|b|p)\\b[^>]*\\sid="${id}"[^>]*>([^<]*)<`));

const visibleText = (html) =>
  decode(html.replace(/<(script|style)\b[\s\S]*?<\/\1>/g, " ").replace(/<[^>]*>/g, " "))
    .replace(/\s+/g, " ")
    .trim();

// Everything a reader or assistive technology can get: visible text, image
// descriptions, accessible names and the meta description.
const userFacingText = (html) =>
  [
    visibleText(html),
    ...[...html.matchAll(/\s(?:alt|aria-label|title)="([^"]*)"/g)].map((m) => m[1]),
    capture(html, /<meta name="description" content="([^"]*)"/),
  ]
    .map(decode)
    .join("\n");

const expected = {
  "en-US": {
    when: "Mar 28, 2027, 11:30 AM",
    price: "$124.50",
    seats: "8 seats left",
    boarding: "Show your ticket and a photo ID at Pier 4. The gate closes 15 minutes before departure.",
    bikes: "Each sailing allows up to 1 bicycle. Advance reservation is required.",
    lock: "Bring your own lock.",
    facts: [
      "Crossing time is 45 minutes.",
      "You can move your ticket to another sailing up to 24 hours before departure. Tickets are nonrefundable.",
    ],
  },
  "sv-SE": {
    when: "28 mars 2027 17:30",
    price: "1 290,00 kr",
    seats: "8 platser kvar",
    boarding: "Visa din biljett och en fotolegitimation vid brygga 4. Grinden stängs 15 minuter före avgång.",
    bikes: "Upp till 1 cykel får tas med på varje avgång. Förhandsbokning krävs.",
    lock: "Ta med eget lås.",
    facts: [
      "Överfarten tar 45 minuter.",
      "Du kan flytta din biljett till en annan avgång senast 24 timmar före avresa. Biljetterna återbetalas inte.",
    ],
  },
  "ja-JP": {
    when: "2027/03/29 0:30",
    price: "￥18,900",
    seats: "残り8席",
    boarding: "4番桟橋で乗船券と写真付き身分証明書をご提示ください。乗船口は出発の15分前に閉まります。",
    bikes: "自転車は各便1台までお持ち込みいただけます。事前のご予約が必要です。",
    lock: "鍵はご自身でご用意ください。",
    facts: [
      "所要時間は45分です。",
      "出発の24時間前までであれば、乗船券を別の便に変更できます。乗船券の払い戻しはできません。",
    ],
  },
};

// User-facing text of the english-v1 tag, which en-US must keep word for word.
const ENGLISH_V1 = [
  "Northwake | Island ferries",
  "Find your crossing from Harbor Point to Gull Island and check boarding times.",
  "Boarding guide",
  "Take the slow way to Gull Island.",
  "Leave the car on shore. Our passenger ferry takes you past the lighthouse and straight to the village pier.",
  "Find a crossing",
  "A blue ferry passing the lighthouse at sunset",
  "Harbor Point to Gull Island",
  "Crossing time is 45 minutes.",
  "Choose a sailing",
  "Morning ferry",
  "Evening ferry",
  "Departure in your time zone",
  "Fare per passenger",
  "What should I bring?",
  "Show your ticket and a photo ID at Pier 4. The gate closes 15 minutes before departure.",
  "Can I change my sailing?",
  "You can move your ticket to another sailing up to 24 hours before departure. Tickets are nonrefundable.",
  "Mar 28, 2027, 11:30 AM",
  "$124.50",
  "8 seats left",
];

for (const locale of SUPPORTED_LOCALES) {
  const messages = catalogs[locale];

  test(`${locale}: document language, metadata and image description`, async () => {
    const { response, html } = await page(`/?locale=${locale}`);
    assert.equal(response.headers.get("content-type"), "text/html; charset=utf-8");
    assert.equal(response.headers.get("content-language"), locale);
    assert.match(html, new RegExp(`^<!doctype html>\\s*<html lang="${locale}" dir="ltr">`));
    assert.equal(capture(html, /<title>([^<]*)<\/title>/), messages["meta.title"]);
    assert.equal(
      capture(html, /<meta name="description" content="([^"]*)"/),
      messages["meta.description"],
    );
    assert.equal(capture(html, /<img src="crossing.svg" alt="([^"]*)"/), messages["hero.imageAlt"]);
    for (const tag of SUPPORTED_LOCALES) {
      assert.ok(html.includes(`<link rel="alternate" hreflang="${tag}" href="/?locale=${tag}" />`));
    }
    assert.ok(html.includes('<link rel="alternate" hreflang="x-default" href="/" />'));
  });

  test(`${locale}: first departure, fare and seats are rendered`, async () => {
    const { html } = await page(`/?locale=${locale}`);
    assert.equal(capture(html, /<time id="when" datetime="([^"]*)"/), "2027-03-28T15:30:00Z");
    assert.equal(plain(byId(html, "when")), expected[locale].when);
    assert.equal(plain(byId(html, "price")), expected[locale].price);
    assert.equal(byId(html, "availability"), expected[locale].seats);
    assert.match(html, /<p role="status" id="availability">/);
  });

  test(`${locale}: operational facts are intact`, async () => {
    const text = visibleText((await page(`/?locale=${locale}`)).html);
    const { facts, boarding, bikes, lock } = expected[locale];
    for (const fact of [...facts, boarding, bikes, lock]) assert.ok(text.includes(fact), fact);
  });

  test(`${locale}: the bicycle policy is under #bikes and the boarding message is intact`, async () => {
    const { html } = await page(`/?locale=${locale}`);
    assert.equal(byId(html, "bikes"), expected[locale].bikes);
    const timetable = capture(html, /<article id="timetable">([\s\S]*?)<\/article>/);
    assert.match(timetable, /<p id="bikes">/);
    const boarding = /<details id="boarding">\s*<summary>([^<]*)<\/summary>\s*<p>([^<]*)<\/p>\s*<\/details>/.exec(html);
    assert.ok(boarding, "#boarding keeps one question and one answer");
    assert.equal(decode(boarding[1]), messages["faq.bring.question"]);
    assert.equal(decode(boarding[2]), expected[locale].boarding);
  });

  test(`${locale}: the lock note is a separate paragraph under #lock after the bicycle policy`, async () => {
    const { html } = await page(`/?locale=${locale}`);
    assert.equal(byId(html, "lock"), expected[locale].lock);
    const timetable = capture(html, /<article id="timetable">([\s\S]*?)<\/article>/);
    assert.match(timetable, /<p id="bikes">[^<]*<\/p>\s*<p id="lock">[^<]*<\/p>/);
  });

  test(`${locale}: language switch`, async () => {
    const { html } = await page(`/?locale=${locale}`);
    assert.equal(
      capture(html, /<nav class="language-switch" aria-label="([^"]*)">/),
      messages["nav.languageSwitch"],
    );
    const links = [
      ...html.matchAll(
        /<a href="\/\?locale=([\w-]+)" hreflang="([\w-]+)" lang="([\w-]+)"( aria-current="true")?>([^<]*)<\/a>/g,
      ),
    ];
    assert.deepEqual(links.map(([, target]) => target), SUPPORTED_LOCALES);
    for (const [, target, hreflang, lang, current, name] of links) {
      assert.equal(hreflang, target);
      assert.equal(lang, target);
      assert.equal(Boolean(current), target === locale);
      assert.equal(decode(name), catalogs[target]["language.name"]);
    }
  });

  test(`${locale}: DOM ids and script hooks are preserved`, async () => {
    const { html } = await page(`/?locale=${locale}`);
    for (const id of ["intro", "timetable", "duration", "trip", "when", "price", "availability", "bikes", "lock", "boarding"]) {
      assert.equal(html.split(`id="${id}"`).length - 1, 1, `#${id}`);
    }
    for (const hook of [
      '<label for="trip">',
      '<option value="0">',
      '<option value="1">',
      'href="#boarding"',
      'href="#timetable"',
      '<link rel="stylesheet" href="style.css" />',
      '<script type="module" src="sailings.js"></script>',
    ]) {
      assert.ok(html.includes(hook), hook);
    }
  });

  test(`${locale}: no template tokens or message syntax leak into the page`, async () => {
    const { html } = await page(`/?locale=${locale}`);
    assert.doesNotMatch(html, /\{\{\{?\s*[\w.]+\s*\}\}/);
    assert.doesNotMatch(userFacingText(html), /[{}#]/);
  });

  test(`${locale}: the page embeds only what its script needs`, async () => {
    const { html } = await page(`/?locale=${locale}`);
    const data = JSON.parse(
      capture(html, /<script type="application\/json" id="timetable-data">([^<]*)<\/script>/),
    );
    assert.deepEqual(data, {
      locale,
      sailings: sailings.map(({ at, left }) => ({ at, left })),
      messages: { seatsLeft: messages["timetable.seatsLeft"] },
    });
  });
}

test("en-US keeps the english-v1 wording", async () => {
  const text = plain(userFacingText((await page("/")).html));
  for (const english of ENGLISH_V1) assert.ok(text.includes(english), english);
});

test("Swedish and Japanese pages show no English source text", async () => {
  for (const locale of ["sv-SE", "ja-JP"]) {
    const text = plain(userFacingText((await page(`/?locale=${locale}`)).html));
    for (const english of [...ENGLISH_V1, expected["en-US"].bikes, expected["en-US"].lock]) {
      assert.ok(!text.includes(english), `${locale} shows "${english}"`);
    }
  }
});

test("no page shows the old no-reservation bicycle policy", async () => {
  for (const locale of SUPPORTED_LOCALES) {
    const text = plain(userFacingText((await page(`/?locale=${locale}`)).html));
    for (const old of [/no reservation/i, /ingen bokning/i, /予約(?:は)?不要/]) {
      assert.doesNotMatch(text, old, locale);
    }
  }
});

test("the Japanese page has no Latin-script words except names", async () => {
  const text = userFacingText((await page("/?locale=ja-JP")).html);
  const words = new Set(text.match(/[A-Za-z]{2,}/g));
  assert.deepEqual([...words].sort(), ["English", "JavaScript", "Northwake", "Svenska"]);
});

test("missing or unsupported locales fall back to en-US", async () => {
  const queries = [
    "",
    "?locale=",
    "?locale=fr-FR",
    "?locale=sv",
    "?locale=en_US",
    "?lang=sv-SE",
    "?locale=%3Cscript%3Ealert(1)%3C%2Fscript%3E",
  ];
  for (const query of queries) {
    const { response, html } = await page(`/${query}`);
    assert.equal(response.headers.get("content-language"), "en-US", query);
    assert.match(html, /<html lang="en-US"/, query);
    assert.equal(capture(html, /<title>([^<]*)<\/title>/), "Northwake | Island ferries");
    assert.doesNotMatch(html, /<script>alert/);
  }
});

test("locale tags are case-insensitive and also apply to /index.html", async () => {
  for (const [path, locale] of [
    ["/?locale=SV-se", "sv-SE"],
    ["/?locale=ja-jp", "ja-JP"],
    ["/index.html?locale=ja-JP", "ja-JP"],
    ["/index.html", "en-US"],
  ]) {
    const { html } = await page(path);
    assert.match(html, new RegExp(`<html lang="${locale}"`), path);
  }
});

test("unknown paths get a localized 404 page", async () => {
  for (const [path, locale] of [
    ["/missing", "en-US"],
    ["/missing?locale=sv-SE", "sv-SE"],
    ["/nested/missing.css?locale=ja-JP", "ja-JP"],
  ]) {
    const response = await site.get(path);
    assert.equal(response.status, 404, path);
    assert.equal(response.headers.get("content-language"), locale);
    const html = await response.text();
    const messages = catalogs[locale];
    assert.match(html, new RegExp(`<html lang="${locale}" dir="ltr">`));
    assert.equal(capture(html, /<title>([^<]*)<\/title>/), messages["error.notFound.title"]);
    assert.equal(capture(html, /<h1>([^<]*)<\/h1>/), messages["error.notFound.heading"]);
    assert.equal(capture(html, /<p>([^<]*)<\/p>/), messages["error.notFound.message"]);
    assert.equal(
      capture(html, new RegExp(`<a class="button" href="/\\?locale=${locale}#timetable">([^<]*)</a>`)),
      messages["error.backToTimetable"],
    );
    assert.ok(html.includes('<link rel="stylesheet" href="/style.css" />'));
  }
});

test("catalogs and server modules are not served", async () => {
  for (const path of [
    "/locales/en-US.json",
    "/locales/sv-SE.json",
    "/locales/ja-JP.json",
    "/page.js",
    "/http.js",
    "/timetable.js",
    "/package.json",
  ]) {
    assert.equal((await site.get(path)).status, 404, path);
  }
});

test("browser scripts never fetch translations", async () => {
  for (const asset of ["/sailings.js", "/l10n.js"]) {
    const response = await site.get(asset);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("content-type"), "text/javascript; charset=utf-8");
    const code = await response.text();
    assert.doesNotMatch(code, /\bfetch\s*\(|XMLHttpRequest|\bimport\s*\(/, asset);
    const imports = [...code.matchAll(/\bfrom\s+"([^"]+)"/g)].map(([, from]) => from);
    assert.ok(imports.every((from) => from === "./l10n.js"), `${asset} imports ${imports}`);
  }
});

test("read and render failures get a localized 500 page", async () => {
  const cases = [
    [async () => Promise.reject(new Error("disk unavailable")), "/", "en-US"],
    [async () => Promise.reject(new Error("disk unavailable")), "/?locale=sv-SE", "sv-SE"],
    [async () => Promise.reject(new Error("disk unavailable")), "/style.css?locale=ja-JP", "ja-JP"],
    [async () => Buffer.from("<p>{{no.such.message}}</p>"), "/?locale=ja-JP", "ja-JP"],
  ];
  for (const [readAsset, path, locale] of cases) {
    const broken = await startSite({ readAsset });
    try {
      const response = await broken.get(path);
      assert.equal(response.status, 500, path);
      assert.equal(response.headers.get("content-language"), locale);
      const html = await response.text();
      assert.match(html, new RegExp(`<html lang="${locale}" dir="ltr">`));
      assert.equal(
        capture(html, /<h1>([^<]*)<\/h1>/),
        catalogs[locale]["error.serverError.heading"],
      );
      assert.equal(
        capture(html, /<p>([^<]*)<\/p>/),
        catalogs[locale]["error.serverError.message"],
      );
    } finally {
      await broken.close();
    }
  }
});

test("a malformed request target gets the 404 page instead of crashing", async () => {
  const socket = connect(site.port, "127.0.0.1");
  await once(socket, "connect");
  socket.end("GET http://[::1 HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n");
  let raw = "";
  socket.setEncoding("utf8").on("data", (chunk) => (raw += chunk));
  await once(socket, "end");
  assert.match(raw, /^HTTP\/1\.1 404 /);
  assert.match(raw, /<title>Northwake \| Page not found<\/title>/);
  assert.equal((await site.get("/")).status, 200);
});
