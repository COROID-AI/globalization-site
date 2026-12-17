// Server-side rendering of the localized page and error pages. Catalogs are
// read from ./locales once at startup and are never served to the browser:
// the page carries the few messages its script needs.
import { readFileSync } from "node:fs";
import {
  DEFAULT_LOCALE,
  LOCALES,
  SUPPORTED_LOCALES,
  formatDeparture,
  formatFare,
  formatMessage,
} from "./l10n.js";
import { sailings, service } from "./timetable.js";

export const catalogs = Object.freeze(
  Object.fromEntries(
    SUPPORTED_LOCALES.map((locale) => [locale, loadCatalog(locale)]),
  ),
);

function loadCatalog(locale) {
  const file = new URL(`./locales/${locale}.json`, import.meta.url);
  return Object.freeze(JSON.parse(readFileSync(file, "utf8")));
}

// A key missing from a translation falls back to the en-US source message.
function message(locale, key) {
  for (const catalog of [catalogs[locale], catalogs[DEFAULT_LOCALE]]) {
    if (Object.hasOwn(catalog, key)) return catalog[key];
  }
  throw new Error(`No message for "${key}"`);
}

// Placeholder values for the static messages in index.html.
const messageValues = {
  "timetable.duration": { minutes: service.crossingMinutes },
  "timetable.bikes": { limit: service.bicyclesPerSailing },
  "faq.bring.answer": {
    pier: service.boardingPier,
    minutes: service.gateClosesMinutes,
  },
  "faq.change.answer": { hours: service.changeDeadlineHours },
};

const ESCAPES = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};
const escapeHtml = (text) =>
  String(text).replace(/[&<>"']/g, (char) => ESCAPES[char]);

// JSON inside <script> must not be able to close the element.
const scriptJson = (value) =>
  JSON.stringify(value).replace(
    /[<>&\u2028\u2029]/g,
    (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`,
  );

const localeHref = (locale) => `/?locale=${locale}`;

// {{key}} inserts escaped text: a computed value or a catalog message.
// {{{key}}} inserts markup built here.
const TOKEN = /\{\{\{\s*([\w.]+)\s*\}\}\}|\{\{\s*([\w.]+)\s*\}\}/g;

export function renderPage(template, locale) {
  const t = (key, values = messageValues[key] ?? {}) =>
    formatMessage(locale, message(locale, key), values);
  const [first] = sailings;
  const text = {
    locale,
    dir: LOCALES[locale].dir,
    departureInstant: first.at,
    departure: formatDeparture(locale, first.at),
    fare: formatFare(locale),
    availability: t("timetable.seatsLeft", { seats: first.left }),
  };
  const markup = {
    alternateLinks: [
      ...SUPPORTED_LOCALES.map(
        (tag) =>
          `<link rel="alternate" hreflang="${tag}" href="${localeHref(tag)}" />`,
      ),
      `<link rel="alternate" hreflang="x-default" href="/" />`,
    ].join("\n    "),
    languageLinks: SUPPORTED_LOCALES.map(
      (tag) =>
        `<li><a href="${localeHref(tag)}" hreflang="${tag}" lang="${tag}"` +
        (tag === locale ? ' aria-current="true"' : "") +
        `>${escapeHtml(message(tag, "language.name"))}</a></li>`,
    ).join("\n            "),
    clientData: scriptJson({
      locale,
      sailings,
      messages: { seatsLeft: message(locale, "timetable.seatsLeft") },
    }),
  };
  return template.replace(TOKEN, (token, markupKey, textKey) => {
    if (markupKey) {
      if (!Object.hasOwn(markup, markupKey)) {
        throw new Error(`Unknown template token ${token}`);
      }
      return markup[markupKey];
    }
    return escapeHtml(Object.hasOwn(text, textKey) ? text[textKey] : t(textKey));
  });
}

// Built in code rather than read from disk so it still works when reading
// files is what failed.
export function renderErrorPage(locale, status) {
  const kind = status === 404 ? "notFound" : "serverError";
  const t = (key) => escapeHtml(formatMessage(locale, message(locale, key)));
  return `<!doctype html>
<html lang="${locale}" dir="${LOCALES[locale].dir}">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${t(`error.${kind}.title`)}</title>
    <link rel="stylesheet" href="/style.css" />
  </head>
  <body>
    <header><strong translate="no">≋ Northwake</strong></header>
    <main>
      <h1>${t(`error.${kind}.heading`)}</h1>
      <p>${t(`error.${kind}.message`)}</p>
      <a class="button" href="${localeHref(locale)}#timetable">${t("error.backToTimetable")}</a>
    </main>
  </body>
</html>
`;
}
