import en from "./locales/en-US.json" with { type: "json" };
import sv from "./locales/sv-SE.json" with { type: "json" };
import ja from "./locales/ja-JP.json" with { type: "json" };

const markets = new Map([
  ["en-US", {
    name: "English",
    messages: en,
    timeZone: "America/New_York",
    currency: "USD",
    fare: 124.5,
  }],
  ["sv-SE", {
    name: "Svenska",
    messages: sv,
    timeZone: "Europe/Stockholm",
    currency: "SEK",
    fare: 1290,
  }],
  ["ja-JP", {
    name: "日本語",
    messages: ja,
    timeZone: "Asia/Tokyo",
    currency: "JPY",
    fare: 18900,
  }],
]);

const route = { origin: "Harbor Point", destination: "Gull Island" };
const sailings = [
  { id: "0", label: "morningFerry", at: "2027-03-28T15:30:00Z", left: 8 },
  { id: "1", label: "eveningFerry", at: "2027-03-28T22:30:00Z", left: 1 },
];

export function selectLocale(requested) {
  return markets.has(requested) ? requested : "en-US";
}

export function errorMessage(locale, status) {
  const { messages } = markets.get(locale);
  return status === 404 ? messages.notFound : messages.serverError;
}

function interpolate(message, values) {
  return message.replace(/\{(\w+)\}/g, (_, name) => {
    if (!Object.hasOwn(values, name)) throw new Error(`Missing message value: ${name}`);
    return values[name];
  });
}

function escapeHtml(value) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function renderTimetable(template, locale, bikeLimit = 2) {
  const { messages, timeZone, currency, fare } = markets.get(locale);
  const dates = new Intl.DateTimeFormat(locale, {
    timeZone,
    dateStyle: "medium",
    timeStyle: "short",
  });
  const numbers = new Intl.NumberFormat(locale);
  const prices = new Intl.NumberFormat(locale, { style: "currency", currency });
  const plurals = new Intl.PluralRules(locale);

  const departures = sailings.map(({ id, label, at, left }) => ({
    id,
    label: messages[label],
    at,
    time: dates.format(new Date(at)),
    availability: interpolate(
      messages.availability[plurals.select(left)] ?? messages.availability.other,
      { count: numbers.format(left) },
    ),
  }));
  const first = departures[0];
  const values = {
    ...messages,
    locale,
    description: interpolate(messages.description, route),
    headline: interpolate(messages.headline, route),
    route: interpolate(messages.route, route),
    duration: interpolate(messages.duration, { minutes: numbers.format(45) }),
    boardingInstructions: interpolate(messages.boardingInstructions, {
      pier: numbers.format(4),
      minutes: numbers.format(15),
    }),
    bikes: interpolate(
      messages.bikes[plurals.select(bikeLimit)] ?? messages.bikes.other,
      { limit: numbers.format(bikeLimit) },
    ),
    changesPolicy: interpolate(messages.changesPolicy, { hours: numbers.format(24) }),
    firstInstant: first.at,
    firstTime: first.time,
    firstAvailability: first.availability,
    price: prices.format(fare),
  };

  const languageLinks = [...markets].map(([tag, { name }]) => {
    const current = tag === locale ? ' aria-current="page"' : "";
    return `<a href="?locale=${tag}" lang="${tag}" hreflang="${tag}"${current}>${escapeHtml(name)}</a>`;
  }).join("\n        ");
  const sailingOptions = departures.map(({ id, label, at, time, availability }) =>
    `<option value="${id}" data-at="${at}" data-time="${escapeHtml(time)}" data-availability="${escapeHtml(availability)}">${escapeHtml(label)}</option>`,
  ).join("\n              ");

  return template.replace(/\{\{(\w+)\}\}/g, (_, key) => {
    if (key === "languageLinks") return languageLinks;
    if (key === "sailingOptions") return sailingOptions;
    return escapeHtml(values[key]);
  });
}
