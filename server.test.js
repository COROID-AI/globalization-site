import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { request } from "node:http";
import { syncBuiltinESMExports } from "node:module";
import { Duplex, PassThrough } from "node:stream";
import { text } from "node:stream/consumers";
import { runInNewContext } from "node:vm";
import { server } from "./http.js";
import { renderTimetable } from "./timetable.js";

const editions = [
  {
    locale: "en-US",
    currency: "USD",
    fare: 124.5,
    zone: "America/New_York",
    title: "Northwake | Island ferries",
    language: "Language",
    description: "Find your crossing from Harbor Point to Gull Island and check boarding times.",
    alt: "A blue ferry passing the lighthouse at sunset",
    phrases: [
      "Boarding guide", "Take the slow way to Gull Island.", "Leave the car on shore.",
      "Find a crossing", "Harbor Point to Gull Island", "Crossing time is 45 minutes.",
      "Choose a sailing", "Departure in your time zone", "Fare per passenger",
      "What should I bring?", "Show your ticket and a photo ID at Pier 4.",
      "The gate closes 15 minutes before departure.", "Can I change my sailing?",
      "up to 24 hours before departure.", "Tickets are nonrefundable.",
    ],
    options: ["Morning ferry", "Evening ferry"],
    availability: ["8 seats left", "1 seat left"],
    bikes: "Each sailing allows up to 1 bicycle. Advance reservation is required.",
    multipleBikes: "Each sailing allows up to 2 bicycles. Advance reservation is required.",
    lock: "Bring your own lock.",
    invalidSailing: "Sailing details are unavailable. Choose a sailing to try again.",
    notFound: "We couldn’t find the requested page or file.",
    serverError: "We couldn’t load the requested page or file. Please try again.",
  },
  {
    locale: "sv-SE",
    currency: "SEK",
    fare: 1290,
    zone: "Europe/Stockholm",
    title: "Northwake | Skärgårdsfärjor",
    language: "Språk",
    description: "Hitta din avgång från Harbor Point till Gull Island och kontrollera tiderna för ombordstigning.",
    alt: "En blå färja passerar fyren i solnedgången",
    phrases: [
      "Inför ombordstigning", "Ta den lugna vägen till Gull Island.", "Låt bilen stå kvar på land.",
      "Hitta en avgång", "Harbor Point till Gull Island", "Överfarten tar 45 minuter.",
      "Välj en avgång", "Avgång i din tidszon", "Pris per passagerare",
      "Vad behöver jag ta med mig?", "Visa din biljett och fotolegitimation vid pir 4.",
      "Grinden stänger 15 minuter före avgång.", "Kan jag byta avgång?",
      "fram till 24 timmar före avgång.", "Biljetten återbetalas inte.",
    ],
    options: ["Morgonfärjan", "Kvällsfärjan"],
    availability: ["8 platser kvar", "1 plats kvar"],
    bikes: "Högst 1 cykel får tas med per avgång. Förbokning krävs.",
    multipleBikes: "Högst 2 cyklar får tas med per avgång. Förbokning krävs.",
    lock: "Ta med eget cykellås.",
    invalidSailing: "Det går inte att visa information om avgången. Välj en avgång för att försöka igen.",
    notFound: "Vi kunde inte hitta sidan eller filen du sökte.",
    serverError: "Det gick inte att läsa in sidan eller filen. Försök igen.",
  },
  {
    locale: "ja-JP",
    currency: "JPY",
    fare: 18900,
    zone: "Asia/Tokyo",
    title: "Northwake | 島へのフェリー",
    language: "言語",
    description: "Harbor PointからGull Islandへのフェリーを探し、乗船時刻をご確認ください。",
    alt: "夕暮れに灯台のそばを通る青いフェリー",
    phrases: [
      "乗船案内", "船でのんびり、Gull Islandへ。", "車は陸に置いて、旅客フェリーへ。",
      "フェリーを探す", "Harbor PointからGull Islandへ", "所要時間は45分です。",
      "乗船する便を選ぶ", "お住まいのタイムゾーンでの出航時刻", "1名あたりの運賃",
      "乗船には何が必要ですか？", "第4桟橋で、乗船券と顔写真付きの身分証明書をご提示ください。",
      "乗船口は出航の15分前に閉まります。", "乗船する便を変更できますか？",
      "出航の24時間前まで、別の便に変更できます。", "乗船券の払い戻しはできません。",
    ],
    options: ["朝の便", "夜の便"],
    availability: ["残り8席", "残り1席"],
    bikes: "各便に自転車を1台まで持ち込めます。事前予約が必要です。",
    multipleBikes: "各便に自転車を2台まで持ち込めます。事前予約が必要です。",
    lock: "自転車用の鍵はご持参ください。",
    invalidSailing: "運航情報を表示できません。便を選び直してください。",
    notFound: "お探しのページまたはファイルが見つかりませんでした。",
    serverError: "ページまたはファイルを読み込めませんでした。もう一度お試しください。",
  },
];

const instants = ["2027-03-28T15:30:00Z", "2027-03-28T22:30:00Z"];
const ids = ["intro", "timetable", "duration", "trip", "when", "price", "availability", "bikes", "lock", "boarding"];

async function get(path, { headers } = {}) {
  // Carry actual HTTP requests and responses without opening a listening port.
  const outgoing = new PassThrough();
  const incoming = new PassThrough();
  const client = Duplex.from({ writable: outgoing, readable: incoming });
  const connection = Duplex.from({ writable: incoming, readable: outgoing });
  server.emit("connection", connection);

  const response = await new Promise((resolve, reject) => {
    const req = request("http://localhost" + path, {
      headers: { ...headers, Connection: "close" },
      createConnection: () => client,
    }, resolve);
    req.on("error", reject);
    req.end();
  });
  return new Response(await text(response), {
    status: response.statusCode,
    headers: response.headers,
  });
}

test("existing static asset URLs and media types", async () => {
  for (const [file, type] of [
    ["style.css", "text/css"],
    ["sailings.js", "text/javascript"],
    ["crossing.svg", "image/svg+xml"],
  ]) {
    const response = await get(`/${file}?locale=ja-JP`);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("content-type"), `${type}; charset=utf-8`);
    assert.ok((await response.text()).length > 100);
  }
});

for (const edition of editions) {
  test(`${edition.locale} renders page copy, metadata, controls and first departure over HTTP`, async () => {
    const { locale, currency, fare, zone, title, language, description, alt, phrases } = edition;
    const response = await get(`/?locale=${locale}`);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("content-type"), "text/html; charset=utf-8");
    assert.equal(response.headers.get("content-language"), locale);
    const html = await response.text();
    assert.ok(html.includes(`<html lang="${locale}">`));
    assert.ok(html.includes(`<title>${title}</title>`));
    assert.ok(html.includes(`name="description" content="${description}"`));
    assert.ok(html.includes(`alt="${alt}"`));
    assert.ok(html.includes(`<nav class="language-switch" aria-label="${language}">`));
    assert.doesNotMatch(html, /\{\{?\w+\}\}?/);
    for (const phrase of phrases) assert.ok(html.includes(phrase), phrase);
    assert.deepEqual([...html.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]), ids);
    assert.match(html, /<label for="trip">/);
    assert.match(html, /href="#boarding"/);
    assert.match(html, /href="#timetable"/);

    for (const [tag, name] of [["en-US", "English"], ["sv-SE", "Svenska"], ["ja-JP", "日本語"]]) {
      const current = tag === locale ? ' aria-current="page"' : "";
      assert.ok(html.includes(`<a href="?locale=${tag}" lang="${tag}" hreflang="${tag}"${current}>${name}</a>`));
    }

    const dates = new Intl.DateTimeFormat(locale, { timeZone: zone, dateStyle: "medium", timeStyle: "short" });
    const times = instants.map((instant) => dates.format(new Date(instant)));
    const price = new Intl.NumberFormat(locale, { style: "currency", currency }).format(fare);
    assert.ok(html.includes(`<time id="when" datetime="${instants[0]}">${times[0]}</time>`));
    assert.ok(html.includes(`<b id="price">${price}</b>`));
    assert.ok(html.includes(`<p role="status" id="availability">${edition.availability[0]}</p>`));
    assert.ok(html.includes(`<p id="bikes">${edition.bikes}</p>`));
    assert.ok(html.includes(`<p id="lock">${edition.lock}</p>`));
  });

  test(`${edition.locale} retains the reservation requirement in the plural bicycle policy`, () => {
    assert.equal(renderTimetable("{{bikes}}", edition.locale, 2), edition.multipleBikes);
  });

  test(`${edition.locale} switches departures and recovers from missing selection`, async () => {
    const { locale, zone, options, invalidSailing } = edition;
    const html = await (await get(`/index.html?locale=${locale}`)).text();
    const script = await (await get("/sailings.js")).text();
    // Exercise the shipped listener against the option data actually sent by the server.
    const selectedOptions = [...html.matchAll(
      /<option value="([^"]+)" data-at="([^"]+)" data-time="([^"]+)" data-availability="([^"]+)">([^<]+)<\/option>/g,
    )].map(([, value, at, time, availability, label]) => ({ value, dataset: { at, time, availability }, label }));
    assert.deepEqual(selectedOptions.map(({ value, label }) => [value, label]), [
      ["0", options[0]], ["1", options[1]],
    ]);
    const unavailable = html.match(/<select id="trip" data-unavailable="([^"]+)">/)[1];
    assert.equal(unavailable, invalidSailing);

    const trip = Object.assign(new EventTarget(), {
      selectedOptions: [selectedOptions[0]],
      dataset: { unavailable },
    });
    const time = { removeAttribute: () => delete time.dateTime };
    const availability = {};
    const elements = { "#trip": trip, "#when": time, "#availability": availability };
    runInNewContext(script, { document: { querySelector: (selector) => elements[selector] } });

    const dates = new Intl.DateTimeFormat(locale, { timeZone: zone, dateStyle: "medium", timeStyle: "short" });
    for (const index of [1, -1, 0]) {
      trip.selectedOptions = index < 0 ? [] : [selectedOptions[index]];
      trip.dispatchEvent(new Event("change"));
      assert.equal(time.dateTime, instants[index]);
      assert.equal(time.textContent, index < 0 ? "" : dates.format(new Date(instants[index])));
      assert.equal(availability.textContent, index < 0 ? invalidSailing : edition.availability[index]);
    }
  });
}

test("production catalogs omit the retired bicycle reservation copy", async () => {
  for (const { locale } of editions) {
    const catalog = await fs.readFile(new URL(`./locales/${locale}.json`, import.meta.url), "utf8");
    assert.doesNotMatch(catalog, /No reservation is required\.|Ingen bokning krävs\.|予約は不要です。/u);
  }
});

test("missing and unsupported locale parameters fall back to the same English page", async () => {
  const expected = await (await get("/?locale=en-US")).text();
  for (const query of ["", "?locale=", "?locale=fr-FR", "?locale=sv", "?locale=constructor"]) {
    const response = await get("/" + query, { headers: { "Accept-Language": "ja-JP" } });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("content-language"), "en-US");
    assert.equal(await response.text(), expected);
  }
});

test("localized errors preserve 404 and 500 statuses", async (t) => {
  const readFile = fs.readFile;
  const replacement = t.mock.method(fs, "readFile", (url, ...args) => {
    if (url.pathname.endsWith("/index.html")) throw new Error("Simulated read failure");
    return readFile(url, ...args);
  });
  syncBuiltinESMExports();
  try {
    for (const edition of editions) {
      for (const [path, status, message] of [
        ["/missing", 404, edition.notFound],
        ["/", 500, edition.serverError],
      ]) {
        const response = await get(`${path}?locale=${edition.locale}`);
        assert.equal(response.status, status);
        assert.equal(response.headers.get("content-type"), "text/plain; charset=utf-8");
        assert.equal(response.headers.get("content-language"), edition.locale);
        assert.equal(await response.text(), message);
      }
    }
  } finally {
    replacement.mock.restore();
    syncBuiltinESMExports();
  }
});
