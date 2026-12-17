// Locale settings and Intl formatting shared by the server and the browser.
// No translations live here: the server reads ./locales/*.json and embeds the
// messages a page needs, so nothing is fetched at runtime.

export const DEFAULT_LOCALE = "en-US";

// Each supported locale is its own market with a fixed fare (not a currency
// conversion) and the time zone its departure times are shown in.
export const LOCALES = Object.freeze({
  "en-US": market("ltr", "America/New_York", "USD", 124.5),
  "sv-SE": market("ltr", "Europe/Stockholm", "SEK", 1290),
  "ja-JP": market("ltr", "Asia/Tokyo", "JPY", 18900),
});

export const SUPPORTED_LOCALES = Object.freeze(Object.keys(LOCALES));

function market(dir, timeZone, currency, fare) {
  return Object.freeze({ dir, timeZone, currency, fare });
}

// Language tags are case-insensitive, so "SV-se" selects sv-SE. Anything that
// is missing, malformed or unsupported falls back to the default locale.
export function resolveLocale(requested) {
  if (typeof requested !== "string" || requested === "") return DEFAULT_LOCALE;
  try {
    const [canonical] = Intl.getCanonicalLocales(requested);
    if (SUPPORTED_LOCALES.includes(canonical)) return canonical;
  } catch {
    // Not a well-formed BCP 47 language tag.
  }
  return DEFAULT_LOCALE;
}

function settingsFor(locale) {
  if (!Object.hasOwn(LOCALES, locale)) {
    throw new RangeError(`Unsupported locale "${locale}"`);
  }
  return LOCALES[locale];
}

const formatters = new Map();
function cached(key, create) {
  let formatter = formatters.get(key);
  if (!formatter) formatters.set(key, (formatter = create()));
  return formatter;
}

const numberFormat = (locale) =>
  cached(`number|${locale}`, () => new Intl.NumberFormat(locale));
const pluralRules = (locale) =>
  cached(`plural|${locale}`, () => new Intl.PluralRules(locale));

export function formatDeparture(locale, instant) {
  const { timeZone } = settingsFor(locale);
  const format = cached(
    `departure|${locale}`,
    () =>
      new Intl.DateTimeFormat(locale, {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone,
      }),
  );
  return format.format(new Date(instant));
}

// Standard currency precision comes from Intl: two decimals for USD and SEK,
// none for JPY.
export function formatFare(locale) {
  const { currency, fare } = settingsFor(locale);
  const format = cached(
    `fare|${locale}`,
    () => new Intl.NumberFormat(locale, { style: "currency", currency }),
  );
  return format.format(fare);
}

// Messages use a subset of ICU MessageFormat: named placeholders such as
// {pier} and plural arguments such as
// {seats, plural, one {# seat left} other {# seats left}}. Plural branches are
// picked with Intl.PluralRules for the reader's locale; "=N" branches match
// exact values first and "#" prints the count with Intl.NumberFormat.
// Apostrophes follow ICU rules: '' is a literal apostrophe and '{' quotes
// syntax characters, so "couldn't" needs no escaping.
const POUND = Symbol("#");
const PLURAL_SELECTOR = /^(?:=\d+|zero|one|two|few|many|other)(?![\w=])/;
const NAME = /^[A-Za-z_]\w*/;
const parsed = new Map();

export function parseMessage(source) {
  let pos = 0;
  const fail = (reason) => {
    throw new SyntaxError(`${reason} at offset ${pos} in message "${source}"`);
  };
  const skipSpace = () => {
    while (pos < source.length && /\s/.test(source[pos])) pos++;
  };
  const expect = (char) => {
    if (source[pos] !== char) fail(`Expected "${char}"`);
    pos++;
  };
  const read = (pattern, what) => {
    const match = pattern.exec(source.slice(pos));
    if (!match) fail(`Expected ${what}`);
    pos += match[0].length;
    return match[0];
  };

  function quoted(inPlural) {
    const next = source[pos + 1];
    if (next === "'") {
      pos += 2;
      return "'";
    }
    if (next !== "{" && next !== "}" && !(inPlural && next === "#")) {
      pos++;
      return "'";
    }
    pos++;
    let literal = "";
    while (pos < source.length) {
      if (source[pos] === "'") {
        if (source[pos + 1] !== "'") {
          pos++;
          return literal;
        }
        pos++;
      }
      literal += source[pos++];
    }
    return literal;
  }

  function parseNodes(inPlural) {
    const nodes = [];
    let text = "";
    const flush = () => {
      if (text) nodes.push(text);
      text = "";
    };
    while (pos < source.length && source[pos] !== "}") {
      const char = source[pos];
      if (char === "{") {
        flush();
        nodes.push(parseArgument());
      } else if (char === "#" && inPlural) {
        flush();
        nodes.push(POUND);
        pos++;
      } else if (char === "'") {
        text += quoted(inPlural);
      } else {
        text += char;
        pos++;
      }
    }
    flush();
    return nodes;
  }

  function parseArgument() {
    expect("{");
    skipSpace();
    const name = read(NAME, "a placeholder name");
    skipSpace();
    if (source[pos] === "}") {
      pos++;
      return { type: "argument", name };
    }
    expect(",");
    skipSpace();
    const kind = read(NAME, "an argument type");
    if (kind !== "plural") fail(`Unsupported argument type "${kind}"`);
    skipSpace();
    expect(",");
    skipSpace();
    const options = new Map();
    while (source[pos] !== "}") {
      if (pos >= source.length) fail(`Unclosed plural "${name}"`);
      const selector = read(PLURAL_SELECTOR, "a plural selector");
      if (options.has(selector)) fail(`Duplicate selector "${selector}"`);
      skipSpace();
      expect("{");
      options.set(selector, parseNodes(true));
      expect("}");
      skipSpace();
    }
    pos++;
    if (!options.has("other")) fail(`Plural "${name}" needs an "other" branch`);
    return { type: "plural", name, options };
  }

  const nodes = parseNodes(false);
  if (pos < source.length) fail('Unmatched "}"');
  return nodes;
}

function compile(message) {
  let nodes = parsed.get(message);
  if (!nodes) parsed.set(message, (nodes = parseMessage(message)));
  return nodes;
}

function valueOf(values, name) {
  if (!Object.hasOwn(values, name)) {
    throw new RangeError(`Missing value for placeholder "${name}"`);
  }
  return values[name];
}

function render(nodes, locale, values, count) {
  let out = "";
  for (const node of nodes) {
    if (typeof node === "string") {
      out += node;
    } else if (node === POUND) {
      out += numberFormat(locale).format(count);
    } else if (node.type === "argument") {
      const value = valueOf(values, node.name);
      out +=
        typeof value === "number"
          ? numberFormat(locale).format(value)
          : String(value);
    } else {
      const value = valueOf(values, node.name);
      if (typeof value !== "number" || !Number.isFinite(value)) {
        throw new TypeError(`Plural value "${node.name}" must be a number`);
      }
      const branch =
        node.options.get(`=${value}`) ??
        node.options.get(pluralRules(locale).select(value)) ??
        node.options.get("other");
      out += render(branch, locale, values, value);
    }
  }
  return out;
}

export function formatMessage(locale, message, values = {}) {
  settingsFor(locale);
  return render(compile(message), locale, values, undefined);
}
