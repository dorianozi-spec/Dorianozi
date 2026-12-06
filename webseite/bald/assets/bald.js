// Zählt die Tage bis zum Start am 01.04.2027. Ab dem Starttag verschwindet die Anzeige.
(function () {
  var feld = document.getElementById("tage");
  if (!feld) return;
  var start = new Date(2027, 3, 1);
  var heute = new Date();
  heute.setHours(0, 0, 0, 0);
  var tage = Math.round((start - heute) / 86400000);
  if (tage > 0) {
    feld.querySelector("strong").textContent = tage;
    feld.querySelector("span").textContent = tage === 1 ? "Tag bis zum Start" : "Tage bis zum Start";
    feld.hidden = false;
  }
})();
