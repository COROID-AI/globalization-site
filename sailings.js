// Re-renders the chosen sailing in the reader's locale. The server embeds the
// locale, the sailings and the one message this needs in #timetable-data, and
// the formatting is shared with the server through l10n.js.
import { formatDeparture, formatFare, formatMessage } from "./l10n.js";

export function mountTimetable(doc) {
  const { locale, sailings, messages } = JSON.parse(
    doc.getElementById("timetable-data").textContent,
  );
  const trip = doc.querySelector("#trip");
  function display() {
    const sailing = sailings[trip.selectedIndex];
    if (!sailing) return;
    const { at, left } = sailing;
    const time = doc.querySelector("#when");
    time.dateTime = at;
    setText(time, formatDeparture(locale, at));
    setText(doc.querySelector("#price"), formatFare(locale));
    setText(
      doc.querySelector("#availability"),
      formatMessage(locale, messages.seatsLeft, { seats: left }),
    );
  }
  trip.addEventListener("change", display);
  display();
}

// #availability is a live region: rewriting identical text could make a
// screen reader announce it again, so only changed text is written.
function setText(element, text) {
  if (element.textContent !== text) element.textContent = text;
}

if (typeof document !== "undefined") mountTimetable(document);
