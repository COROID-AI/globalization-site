(() => {
  const select = (selector) => document.querySelector(selector);
  const assert = (condition, message) => {
    if (!condition) throw new Error(message);
  };
  const equal = (actual, expected, label) => {
    assert(actual === expected, label + ": expected " + expected + ", got " + actual);
  };

  const markets = {
    "en-US": ["America/New_York", "USD", 124.5],
    "sv-SE": ["Europe/Stockholm", "SEK", 1290],
    "ja-JP": ["Asia/Tokyo", "JPY", 18900],
  };
  const url = new URL(location.href);
  const requested = url.searchParams.get("locale");
  const locale = Object.keys(markets).includes(requested) ? requested : "en-US";
  const [timeZone, currency, fare] = markets[locale];
  const catalogue = JSON.parse(select("#catalogues").textContent)[locale];
  const direction = getComputedStyle(document.documentElement).direction;

  equal(document.documentElement.lang, locale, "Document language");
  equal(document.title, catalogue["page.title"], "Document title");
  for (const [selector, attribute, key] of [
    ['meta[name="description"]', "content", "page.description"],
    ["main img", "alt", "hero.imageAlt"],
    ["header nav", "aria-label", "language.label"],
  ]) {
    equal(select(selector).getAttribute(attribute), catalogue[key], attribute);
  }
  for (const node of document.querySelectorAll("[data-message]")) {
    equal(node.textContent, catalogue[node.dataset.message], node.dataset.message);
  }
  for (const [language, autonym] of Object.entries({
    "en-US": "English",
    "sv-SE": "Svenska",
    "ja-JP": "日本語",
  })) {
    const link = select('header nav a[hreflang="' + language + '"]');
    const destination = new URL(link.href);
    equal(link.lang, language, "Language link pronunciation");
    equal(link.textContent, autonym, "Language link label");
    equal(link.getAttribute("aria-current"), language === locale ? "page" : null, "Current language");
    equal(destination.origin, url.origin, "Language link origin");
    equal(destination.pathname, url.pathname, "Language link path");
    equal(destination.searchParams.get("locale"), language, "Language link query");
    equal(destination.hash, url.hash, "Language link fragment");
  }

  const trip = select("#trip");
  const when = select("#when");
  const price = select("#price");
  const availability = select("#availability");
  const expectedFare = new Intl.NumberFormat(locale, { style: "currency", currency }).format(fare);
  const departures = [
    { instant: "2027-03-28T15:30:00Z", seats: 8 },
    { instant: "2027-03-28T22:30:00Z", seats: 1 },
  ];
  equal([...trip.options].map((option) => option.value).join(","), "0,1", "Sailing IDs");
  equal(trip.labels[0].textContent, catalogue["timetable.choose"], "Select label");
  equal(availability.getAttribute("role"), "status", "Live status");

  const changeTrip = (id) => {
    trip.value = id;
    trip.dispatchEvent(new Event("change", { bubbles: true }));
  };
  function checkTrip(id) {
    const { instant, seats } = departures[id];
    const expectedTime = new Intl.DateTimeFormat(locale, {
      timeZone, dateStyle: "medium", timeStyle: "short",
    }).format(new Date(instant));
    const form = new Intl.PluralRules(locale).select(seats);
    const count = new Intl.NumberFormat(locale).format(seats);
    const expectedStatus = catalogue["timetable.availability_" + form].replace(/\{\{\s*count\s*\}\}/g, count);
    equal(when.dateTime, instant, "Departure instant");
    equal(when.textContent, expectedTime, "Departure text");
    equal(price.textContent, expectedFare, "Market fare");
    equal(availability.textContent, expectedStatus, "Seat status");
    return { instant, time: when.textContent, seats, status: availability.textContent };
  }

  equal(trip.value, "0", "Initial sailing");
  checkTrip(0);
  const results = [];
  for (const id of ["0", "1"]) {
    changeTrip(id);
    results.push(checkTrip(Number(id)));
  }
  changeTrip("invalid");
  equal(when.getAttribute("datetime"), null, "Invalid departure instant");
  equal(when.textContent, "", "Invalid departure text");
  equal(price.textContent, "", "Invalid fare");
  equal(availability.textContent, catalogue["timetable.error"], "Localized error");
  changeTrip("0");
  checkTrip(0);

  const details = [...document.querySelectorAll("details")];
  equal(details.length, 2, "FAQ count");
  for (const disclosure of details) {
    const summary = disclosure.querySelector("summary");
    if (!disclosure.open) summary.click();
    assert(disclosure.open, "FAQ disclosure didn't open");
    assert(disclosure.querySelector("p").getBoundingClientRect().height > 0, "FAQ answer is hidden");
  }

  const viewport = document.documentElement.clientWidth;
  assert(document.documentElement.scrollWidth <= viewport, "Horizontal page overflow");
  const inViewport = (rect) => rect.left >= -1 && rect.right <= viewport + 1;
  for (const node of document.querySelectorAll("header a, #trip, #when, #price, [data-message]:not(title, option)")) {
    assert(inViewport(node.getBoundingClientRect()), "Element overflows: " + (node.dataset.message ?? node.id));
    const range = document.createRange();
    range.selectNodeContents(node);
    for (const rect of range.getClientRects()) {
      if (node !== trip) assert(inViewport(rect), "Text overflows: " + (node.dataset.message ?? node.id));
    }
  }
  for (const group of ["header nav a", ".times > div"]) {
    const bounds = [...document.querySelectorAll(group)].map((node) => node.getBoundingClientRect());
    for (const [i, a] of bounds.entries()) {
      assert(bounds.slice(i + 1).every((b) =>
        a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top),
      "Overlapping controls: " + group);
    }
  }
  assert(trip.scrollWidth <= trip.clientWidth, "Clipped sailing selector");
  const resources = performance.getEntriesByType("resource").map((entry) => new URL(entry.name));
  const unexpected = resources.filter((asset) =>
    asset.origin !== url.origin || !["/style.css", "/crossing.svg", "/favicon.ico"].includes(asset.pathname));
  assert(!unexpected.length, "Unexpected browser resource request: " + unexpected.join(", "));

  return { locale, browserLocale: navigator.language, direction, viewport, fare: price.textContent, departures: results };
})()
