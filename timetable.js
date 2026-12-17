// Operational facts shared by every locale. Catalog messages reach them only
// through placeholders, so no translation can change a time, a count or the
// pier. The sailing fields `at` and `left` are also what the page embeds for
// the browser.
export const sailings = Object.freeze([
  Object.freeze({ at: "2027-03-28T15:30:00Z", left: 8 }),
  Object.freeze({ at: "2027-03-28T22:30:00Z", left: 1 }),
]);

export const service = Object.freeze({
  crossingMinutes: 45,
  boardingPier: "4",
  gateClosesMinutes: 15,
  changeDeadlineHours: 24,
  bicyclesPerSailing: 1,
});
