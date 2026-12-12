/* OZ Kälte & Klimatechnik: kleines Skript für die ganze Webseite.
   1. Start-Hinweis ab dem 1. April 2027 automatisch ausblenden
   2. Sanftes Einblenden beim Scrollen
   3. Anfrage- und Bewerbungsformular (Schritt für Schritt, Versand an das CRM)
   Ohne JavaScript funktioniert die Seite trotzdem: Formulare werden dann ganz normal abgeschickt. */

(function () {
  "use strict";

  var START = new Date("2027-04-01T00:00:00");

  /* 1. Start-Hinweis ------------------------------------------------------ */
  if (new Date() >= START) {
    document.querySelectorAll("[data-bis-start]").forEach(function (el) { el.hidden = true; });
    document.querySelectorAll("[data-ab-start]").forEach(function (el) { el.hidden = false; });
  }

  // Zeitlich begrenzte Hinweise (z. B. Förderfrist) nach ihrem Datum ausblenden
  document.querySelectorAll("[data-bis]").forEach(function (el) {
    var bis = new Date(el.getAttribute("data-bis") + "T23:59:59");
    if (new Date() > bis) el.hidden = true;
  });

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
    // Startbild und große Überschrift weich einfahren lassen
    requestAnimationFrame(function () { requestAnimationFrame(function () { document.documentElement.classList.add("geladen"); }); });

    // Zahlen hochzählen, sobald sie zu sehen sind
    var zaehler = new IntersectionObserver(function (eintraege) {
      eintraege.forEach(function (e) {
        if (!e.isIntersecting) return;
        zaehler.unobserve(e.target);
        var el = e.target, ziel = +el.getAttribute("data-zahl"), t0 = null;
        (function schritt(t) {
          if (!t0) t0 = t;
          var p = Math.min(1, (t - t0) / 1500);
          el.textContent = Math.round(ziel * (1 - Math.pow(1 - p, 3)));
          if (p < 1) requestAnimationFrame(schritt);
        })(performance.now());
      });
    }, { threshold: 0.6 });
    document.querySelectorAll("[data-zahl]").forEach(function (el) { el.textContent = "0"; zaehler.observe(el); });

    // Bild im Bildband bewegt sich beim Scrollen etwas langsamer (Tiefenwirkung)
    var tiefe = [].slice.call(document.querySelectorAll("[data-par]"));
    if (tiefe.length) {
      var rollen = function () {
        var h = window.innerHeight;
        tiefe.forEach(function (el) {
          var r = el.parentElement.getBoundingClientRect();
          if (r.bottom < 0 || r.top > h) return;
          el.style.transform = "translate3d(0," + ((r.top + r.height / 2 - h / 2) * -parseFloat(el.getAttribute("data-par"))).toFixed(1) + "px,0)";
        });
      };
      window.addEventListener("scroll", rollen, { passive: true });
      rollen();
    }
  }

  // Handy-Leiste unten ausblenden, solange das Formular selbst zu sehen ist (verdeckt es sonst)
  var leiste = document.querySelector(".handyleiste");
  var leistenLink = leiste && leiste.querySelector('a[href^="#"]');
  var leistenZiel = leistenLink && document.querySelector(leistenLink.getAttribute("href"));
  if (leistenZiel && "IntersectionObserver" in window) {
    new IntersectionObserver(function (eintraege) {
      leiste.classList.toggle("weg", eintraege[0].isIntersecting);
    }, { threshold: 0.15 }).observe(leistenZiel);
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
    // Kundenart zusätzlich in die Nachricht übernehmen, damit im CRM alles beisammen steht
    if (obj.kundenart) obj.nachricht = [obj.nachricht, "Kundenart: " + obj.kundenart].filter(Boolean).join("\n\n");
    if (obj.zeitraum) obj.nachricht = [obj.nachricht, "Zeitraum: " + obj.zeitraum].filter(Boolean).join("\n\n");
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
    // Kundenart gewählt: passende Anliegen zeigen, bei Gewerbe "Name der Firma" einblenden und zur Pflicht machen
    form.querySelectorAll('input[name="kundenart"]').forEach(function (r) {
      r.addEventListener("change", function () {
        if (!r.checked) return;
        var gewerbe = r.value === "Gewerbe";
        var art = gewerbe ? "gewerbe" : "privat";
        form.querySelectorAll("[data-nur-gewerbe]").forEach(function (el) { el.hidden = !gewerbe; });
        form.querySelectorAll("[data-nur-privat]").forEach(function (el) { el.hidden = gewerbe; });
        var firma = form.querySelector('input[name="firma"]');
        if (firma) firma.required = gewerbe;
        form.querySelectorAll("label[data-fuer]").forEach(function (l) {
          var passt = l.getAttribute("data-fuer").split(" ").indexOf(art) >= 0;
          l.hidden = !passt;
          var eingabe = l.querySelector("input");
          if (!passt && eingabe) eingabe.checked = false;
        });
        var text = form.querySelector("textarea[data-platzhalter-" + art + "]");
        if (text) text.placeholder = text.getAttribute("data-platzhalter-" + art);
      });
    });
  });
})();

// Hinweisfenster "Wir sind ab dem 01.04.2027 für Sie erreichbar": einmal pro Besuch, nur vor dem Start.
(function () {
  var d = document.getElementById("hinweis-start");
  if (!d || typeof d.showModal !== "function") return;
  var start = new Date(d.getAttribute("data-start") + "T00:00:00");
  var heute = new Date(); heute.setHours(0, 0, 0, 0);
  var tage = Math.round((start - heute) / 86400000);
  if (tage <= 0) return;
  try { if (sessionStorage.getItem("oz-hinweis")) return; } catch (e) {}
  var t = d.querySelector(".hinweis-tage");
  if (t) { t.querySelector("strong").textContent = tage; t.querySelector("span").textContent = tage === 1 ? "Tag bis zum Start" : "Tage bis zum Start"; t.hidden = false; }
  d.addEventListener("close", function () { try { sessionStorage.setItem("oz-hinweis", "1"); } catch (e) {} });
  d.addEventListener("click", function (e) { if (e.target === d) d.close(); });
  setTimeout(function () { d.showModal(); }, 350);
})();

// Reise auf der Startseite: Szenen nach Scrollfortschritt umschalten, 34°-Zähler.
(function () {
  var reise = document.querySelector("[data-reise]");
  if (!reise) return;
  if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  var szenen = reise.querySelectorAll(".szene");
  var punkte = reise.querySelectorAll(".reise-punkte i");
  var hitze = reise.querySelector("[data-hitze]");
  document.documentElement.classList.add("reise-an");
  reise.style.setProperty("--szenen", szenen.length);
  var letzte = -1, hitzeLief = false;
  function rollen() {
    var r = reise.getBoundingClientRect();
    var gesamt = reise.offsetHeight - window.innerHeight;
    var p = Math.min(0.9999, Math.max(0, -r.top / gesamt));
    var i = Math.floor(p * szenen.length);
    reise.style.setProperty("--p", p.toFixed(4));
    if (p > 0.03) reise.setAttribute("data-weiter", ""); else reise.removeAttribute("data-weiter");
    if (i === letzte) return;
    letzte = i;
    szenen.forEach(function (s, k) { s.classList.toggle("aktiv", k === i); });
    punkte.forEach(function (d, k) { d.classList.toggle("aktiv", k === i); });
    if (i === 1 && hitze && !hitzeLief) {
      hitzeLief = true;
      var wert = 21, t = setInterval(function () { wert++; hitze.textContent = wert; if (wert >= 34) clearInterval(t); }, 70);
    }
  }
  addEventListener("scroll", rollen, { passive: true });
  addEventListener("resize", rollen);
  rollen();
})();
