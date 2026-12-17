import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { SUPPORTED_LOCALES } from "./l10n.js";
import { renderPage } from "./page.js";
import { mountTimetable } from "./sailings.js";

const template = await readFile(new URL("./index.html", import.meta.url), "utf8");
const plain = (text) => text.replace(/\s/g, " ");

// Records writes so tests can tell whether the live region was touched.
class FakeElement {
  #text;
  #listeners = new Map();
  writes = 0;
  constructor(text = "", properties = {}) {
    this.#text = text;
    Object.assign(this, properties);
  }
  get textContent() {
    return this.#text;
  }
  set textContent(value) {
    this.writes += 1;
    this.#text = String(value);
  }
  addEventListener(type, listener) {
    this.#listeners.set(type, [...(this.#listeners.get(type) ?? []), listener]);
  }
  dispatchEvent(event) {
    for (const listener of this.#listeners.get(event.type) ?? []) listener(event);
  }
}

// A stand-in for the browser DOM, seeded from the server-rendered page so the
// script runs against the same markup and embedded data a browser gets.
function documentFrom(html) {
  const find = (pattern) => {
    const match = pattern.exec(html);
    assert.ok(match, `page has no match for ${pattern}`);
    return match[1];
  };
  const text = (id) => find(new RegExp(`\\sid="${id}"[^>]*>([^<]*)<`));
  const elements = {
    "timetable-data": new FakeElement(
      find(/<script type="application\/json" id="timetable-data">([^<]*)<\/script>/),
    ),
    trip: new FakeElement("", { selectedIndex: 0 }),
    when: new FakeElement(text("when"), {
      dateTime: find(/<time id="when" datetime="([^"]*)"/),
    }),
    price: new FakeElement(text("price")),
    availability: new FakeElement(text("availability")),
    bikes: new FakeElement(text("bikes")),
    lock: new FakeElement(text("lock")),
  };
  return {
    elements,
    getElementById: (id) => elements[id] ?? null,
    querySelector: (selector) => elements[selector.replace(/^#/, "")] ?? null,
  };
}

const instants = ["2027-03-28T15:30:00Z", "2027-03-28T22:30:00Z"];
const expected = {
  "en-US": {
    fare: "$124.50",
    sailings: [
      ["Mar 28, 2027, 11:30 AM", "8 seats left"],
      ["Mar 28, 2027, 6:30 PM", "1 seat left"],
    ],
  },
  "sv-SE": {
    fare: "1 290,00 kr",
    sailings: [
      ["28 mars 2027 17:30", "8 platser kvar"],
      ["29 mars 2027 00:30", "1 plats kvar"],
    ],
  },
  "ja-JP": {
    fare: "￥18,900",
    sailings: [
      ["2027/03/29 0:30", "残り8席"],
      ["2027/03/29 7:30", "残り1席"],
    ],
  },
};

for (const locale of SUPPORTED_LOCALES) {
  test(`${locale}: switching sailings re-renders time, fare and seats`, () => {
    const doc = documentFrom(renderPage(template, locale));
    const { trip, when, price, availability, bikes, lock } = doc.elements;
    const bikePolicy = bikes.textContent;
    const lockNote = lock.textContent;
    mountTimetable(doc);

    // The server already rendered the first sailing, so nothing is rewritten
    // and the status region is not announced again on load.
    assert.deepEqual([when.writes, price.writes, availability.writes], [0, 0, 0]);
    assert.equal(plain(when.textContent), expected[locale].sailings[0][0]);

    for (const index of [1, 0, 1]) {
      trip.selectedIndex = index;
      trip.dispatchEvent({ type: "change" });
      const [time, seats] = expected[locale].sailings[index];
      assert.equal(when.dateTime, instants[index]);
      assert.equal(plain(when.textContent), time);
      assert.equal(plain(price.textContent), expected[locale].fare);
      assert.equal(availability.textContent, seats);
    }
    assert.equal(availability.writes, 3);
    assert.equal(price.writes, 0);
    // The bicycle policy and the lock note are the same for every sailing, so
    // they are never rewritten.
    assert.deepEqual([bikes.writes, lock.writes], [0, 0]);
    assert.equal(bikes.textContent, bikePolicy);
    assert.equal(lock.textContent, lockNote);
  });
}

test("a sailing restored by the browser is shown when the script starts", () => {
  const doc = documentFrom(renderPage(template, "sv-SE"));
  doc.elements.trip.selectedIndex = 1;
  mountTimetable(doc);
  assert.equal(doc.elements.when.dateTime, instants[1]);
  assert.equal(plain(doc.elements.when.textContent), "29 mars 2027 00:30");
  assert.equal(doc.elements.availability.textContent, "1 plats kvar");
});
