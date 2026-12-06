/* OZ Kälte & Klimatechnik: kleines Skript für die ganze Webseite.
   1. Start-Hinweis ab dem 1. April 2027 automatisch ausblenden
   2. Sanftes Einblenden beim Scrollen
   3. Anfrage- und Bewerbungsformular (Schritt für Schritt, Versand an das CRM)
   4. Selbsttest Dichtheitsprüfung
   Ohne JavaScript funktioniert die Seite trotzdem: Formulare werden dann ganz normal abgeschickt. */

(function () {
  "use strict";

  var START = new Date("2027-04-01T00:00:00");

  /* 1. Start-Hinweis ------------------------------------------------------ */
  if (new Date() >= START) {
    document.querySelectorAll("[data-bis-start]").forEach(function (el) { el.hidden = true; });
    document.querySelectorAll("[data-ab-start]").forEach(function (el) { el.hidden = false; });
  }

  /* 2. Einblenden beim Scrollen ------------------------------------------- */
  var ruhig = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if ("IntersectionObserver" in window && !ruhig) {
    document.documentElement.classList.add("bewegung");
    var beobachter = new IntersectionObserver(function (eintraege) {
      eintraege.forEach(function (e) {
        if (e.isIntersecting) { e.target.classList.add("sichtbar"); beobachter.unobserve(e.target); }
      });
    }, { rootMargin: "0px 0px -8% 0px" });
    document.querySelectorAll(".einblenden").forEach(function (el) { beobachter.observe(el); });
  }

  /* 3. Formulare ----------------------------------------------------------- */
  var MELDUNG_NETZ = "Das hat leider nicht geklappt. Bitte prüfen Sie Ihre Internetverbindung und versuchen Sie es noch einmal.";

  function pruefen(bereich) {
    var felder = bereich.querySelectorAll("input, select, textarea");
    for (var i = 0; i < felder.length; i++) {
      var f = felder[i];
      var versteckt = f.closest("[hidden]");
      if (versteckt && versteckt !== bereich) continue;
      if (!f.checkValidity()) { f.reportValidity(); return false; }
    }
    var gruppe = bereich.querySelector("[data-eins-von]");
    if (gruppe) {
      var namen = gruppe.getAttribute("data-eins-von").split(",");
      var vorhanden = namen.some(function (n) {
        var feld = bereich.querySelector('[name="' + n + '"]');
        return feld && feld.value.trim() !== "";
      });
      if (!vorhanden) {
        var erstes = bereich.querySelector('[name="' + namen[0] + '"]');
        erstes.setCustomValidity("Bitte Telefon oder E-Mail angeben, damit wir Sie erreichen.");
        erstes.reportValidity();
        erstes.addEventListener("input", function () { erstes.setCustomValidity(""); }, { once: true });
        return false;
      }
    }
    return true;
  }

  function schritte(form) {
    var liste = Array.prototype.slice.call(form.querySelectorAll(".schritt"));
    if (liste.length < 2) return;
    var balken = form.querySelectorAll(".fortschritt span");
    var jetzt = 0;
    function zeigen(i, fokus) {
      jetzt = Math.max(0, Math.min(liste.length - 1, i));
      liste.forEach(function (s, n) { s.hidden = n !== jetzt; });
      balken.forEach(function (b, n) { b.classList.toggle("an", n <= jetzt); });
      if (fokus) {
        var erstes = liste[jetzt].querySelector("input:not([type=hidden]), select, textarea");
        if (erstes) erstes.focus({ preventScroll: true });
      }
    }
    form.addEventListener("click", function (e) {
      if (e.target.closest("[data-weiter]")) { e.preventDefault(); if (pruefen(liste[jetzt])) zeigen(jetzt + 1, true); }
      if (e.target.closest("[data-zurueck]")) { e.preventDefault(); zeigen(jetzt - 1, true); }
    });
    // Schritt mit Kacheln, der schon beantwortet ist (z. B. Leistung vorausgewählt), wird übersprungen
    function beantwortet(s) { return s.hasAttribute("data-auto-weiter") && s.querySelector("input:checked"); }
    function naechster(i) { while (i < liste.length - 1 && beantwortet(liste[i])) i++; return i; }
    // Kachel antippen: automatisch weiter (spart einen Klick)
    liste.forEach(function (s, n) {
      if (!s.hasAttribute("data-auto-weiter")) return;
      s.addEventListener("change", function (e) {
        if (e.target.type === "radio" && n === jetzt) setTimeout(function () { zeigen(naechster(n + 1), true); }, 180);
      });
    });
    zeigen(naechster(0), false);
  }

  function meldung(form, text) {
    var box = form.querySelector(".form-meldung");
    if (!text) { if (box) box.remove(); return; }
    if (!box) {
      box = document.createElement("div");
      box.className = "form-meldung";
      box.setAttribute("role", "alert");
      var ziel = form.querySelector(".absenden-bereich");
      ziel.parentNode.insertBefore(box, ziel);
    }
    box.textContent = text;
  }

  function anfrageDaten(form) {
    var obj = {};
    new FormData(form).forEach(function (v, k) { if (typeof v === "string" && v.trim()) obj[k] = v.trim(); });
    // Zusatzangaben in die Nachricht übernehmen, damit im CRM alles beisammen steht
    var extra = [];
    if (obj.kundenart) extra.push("Kundenart: " + obj.kundenart);
    if (obj.ortplz) extra.push("Ort/PLZ: " + obj.ortplz);
    if (extra.length) obj.nachricht = [obj.nachricht, extra.join("\n")].filter(Boolean).join("\n\n");
    var plz = String(obj.ortplz || "").match(/\b\d{5}\b/);
    if (plz) obj.plz = plz[0];
    var ort = String(obj.ortplz || "").replace(/\b\d{5}\b/, "").trim();
    if (ort) obj.ort = ort;
    if (obj.datenschutz) obj.datenschutz = true;
    return JSON.stringify(obj);
  }

  function absenden(form, e) {
    e.preventDefault();
    if (!pruefen(form)) return;
    var knopf = form.querySelector("button[type=submit]");
    var vorher = knopf ? knopf.innerHTML : "";
    if (knopf) { knopf.disabled = true; knopf.textContent = "Wird gesendet …"; }
    meldung(form, null);
    var bewerbung = form.getAttribute("data-ziel") === "bewerbung";
    var optionen = bewerbung
      ? { method: "POST", body: new FormData(form), headers: { Accept: "application/json" } }
      : { method: "POST", body: anfrageDaten(form), headers: { "Content-Type": "application/json", Accept: "application/json" } };
    fetch(form.action, optionen)
      .then(function (antwort) {
        return antwort.json().catch(function () { return {}; }).then(function (json) {
          if (!antwort.ok || json.fehler) throw new Error(json.fehler || MELDUNG_NETZ);
          window.location.href = form.getAttribute("data-danke") || "/danke";
        });
      })
      .catch(function (err) {
        var text = err && err.message && err.message !== "Failed to fetch" && err.message !== "Load failed" ? err.message : MELDUNG_NETZ;
        meldung(form, text);
        if (knopf) { knopf.disabled = false; knopf.innerHTML = vorher; }
      });
  }

  document.querySelectorAll("form[data-ziel]").forEach(function (form) {
    form.noValidate = true; // geprüft wird Schritt für Schritt
    var t = form.querySelector('input[name="_t"]');
    if (t) t.value = String(Date.now());
    var seite = form.querySelector('input[name="_seite"]');
    if (seite) seite.value = location.pathname;
    schritte(form);
    form.addEventListener("submit", function (e) { absenden(form, e); });
    // Gewerbe gewählt: Feld "Name der Firma" einblenden und zur Pflicht machen
    form.querySelectorAll('input[name="kundenart"]').forEach(function (r) {
      r.addEventListener("change", function () {
        var feld = form.querySelector("[data-nur-gewerbe]");
        if (!feld) return;
        var gewerbe = r.value === "Gewerbe" && r.checked;
        feld.hidden = !gewerbe;
        var eingabe = feld.querySelector("input");
        if (eingabe) eingabe.required = gewerbe;
      });
    });
  });

  /* 4. Selbsttest Dichtheitsprüfung ------------------------------------------
     CO2-Äquivalent = Füllmenge in kg × Treibhauspotenzial (GWP) ÷ 1000.
     Prüffristen nach Verordnung (EU) 2024/573. Nur eine Orientierung. */
  var test = document.getElementById("selbsttest");
  if (test) {
    var ergebnis = test.querySelector(".test-ergebnis");
    var rechnen = function () {
      var art = test.elements.kaeltemittel.value;
      var kg = parseFloat(String(test.elements.menge.value).replace(",", "."));
      var hermetisch = test.elements.hermetisch.checked;
      var titel, text, frei = false;
      if (!kg || kg <= 0) {
        titel = "Füllmenge eintragen";
        text = "Die Füllmenge steht auf dem Typenschild des Außengeräts, meist in kg.";
      } else if (art === "natur") {
        frei = true;
        titel = "Keine Dichtheitsprüfung nach F-Gase-Verordnung";
        text = "Natürliche Kältemittel wie Propan oder CO₂ fallen nicht darunter. Eine regelmäßige Wartung ist trotzdem sinnvoll.";
      } else if (art === "hfo") {
        var monateHfo = kg >= 100 ? 3 : kg >= 10 ? 6 : kg >= 1 ? 12 : 0;
        frei = monateHfo === 0;
        titel = frei ? "Keine Prüfpflicht" : "Prüfung alle " + monateHfo + " Monate";
        text = "Bei diesen Kältemitteln zählt die Füllmenge in kg: ab 1 kg jährlich, ab 10 kg halbjährlich, ab 100 kg vierteljährlich.";
      } else {
        var tonnen = kg * parseFloat(art) / 1000;
        var zahl = tonnen.toLocaleString("de-DE", { maximumFractionDigits: 1 });
        var monate = tonnen >= 500 ? [3, 6] : tonnen >= 50 ? [6, 12] : tonnen >= 5 ? [12, 24] : null;
        if (!monate || (hermetisch && tonnen < 10)) {
          frei = true;
          titel = "Keine Prüfpflicht (" + zahl + " t CO₂-Äquivalent)";
          text = monate ? "Hermetisch geschlossene Geräte unter 10 t sind ausgenommen." : "Unter 5 t CO₂-Äquivalent ist keine regelmäßige Dichtheitsprüfung vorgeschrieben.";
        } else {
          titel = "Prüfung alle " + monate[0] + " Monate (" + zahl + " t CO₂-Äquivalent)";
          text = "Mit fest eingebautem Leckage-Erkennungssystem alle " + monate[1] + " Monate." + (tonnen >= 500 ? " Ab 500 t ist so ein System Pflicht." : "");
        }
      }
      ergebnis.classList.toggle("frei", frei);
      ergebnis.innerHTML = "";
      var s = document.createElement("strong"); s.textContent = titel;
      var p = document.createElement("p"); p.textContent = text;
      ergebnis.appendChild(s); ergebnis.appendChild(p);
    };
    test.addEventListener("input", rechnen);
    test.addEventListener("change", rechnen);
    test.addEventListener("submit", function (e) { e.preventDefault(); rechnen(); });
    rechnen();
  }
})();
