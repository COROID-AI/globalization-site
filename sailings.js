const sailings = [
  { at: "2027-03-28T15:30:00Z", left: 8 },
  { at: "2027-03-28T22:30:00Z", left: 1 },
];
const trip = document.querySelector("#trip");
function display() {
  const { at, left } = sailings[trip.selectedIndex];
  const time = document.querySelector("#when");
  time.dateTime = at;
  time.textContent = new Date(at).toLocaleString("en-US", {
    timeZone: "America/New_York",
    dateStyle: "medium",
    timeStyle: "short",
  });
  document.querySelector("#price").textContent = "$" + (124.5).toFixed(2);
  document.querySelector("#availability").textContent =
    left + (left === 1 ? " seat left" : " seats left");
}
trip.addEventListener("change", display);
display();
