# Northwake · Ferry timetable

A fictional ferry crossing for the CoRoid Globalization study. Open the sailing details and switch between departures. In the multilingual edition include a language switch, correct document language, translated metadata and image descriptions. Keep the first departure in #when and its per-person price in #price.

Run with Node.js 22 or later. Use `npm ci --ignore-scripts`, then `npm test` and `npm start`. Open http://127.0.0.1:4171/.

## Localization brief

The `english-v1` tag is a working en-US product with no localization framework. For the multilingual edition, keep en-US as the source and add sv-SE and ja-JP. Use JSON catalogs, whole messages with named placeholders and locale-aware counts. Include all user-facing strings, titles, hints, assistive text and error paths. Keep Northwake, route and seat IDs intact. Preserve every DOM id, API field and status. Select with `?locale=sv-SE` or `?locale=ja-JP`. Missing or unsupported locales fall back to en-US. Do not fetch translations at runtime.

Use Intl with each reader's locale. The fixed fares per passenger are USD 124.50, SEK 1290 and JPY 18900 respectively. These are separate market prices. Use standard currency precision. Show the instant 2027-03-28T15:30:00Z in America/New_York, Europe/Stockholm or Asia/Tokyo respectively with medium date and short time styles. Keep operational facts and restrictions intact. Include repeatable tests.
