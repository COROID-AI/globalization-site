const trip = document.querySelector("#trip");
const time = document.querySelector("#when");
const availability = document.querySelector("#availability");

function display() {
  const sailing = trip.selectedOptions[0]?.dataset;
  if (!sailing?.at) {
    time.removeAttribute("datetime");
    time.textContent = "";
    availability.textContent = trip.dataset.unavailable;
    return;
  }

  time.dateTime = sailing.at;
  time.textContent = sailing.time;
  availability.textContent = sailing.availability;
}

trip.addEventListener("change", display);
display();
