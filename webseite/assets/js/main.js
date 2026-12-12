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
  var MELDUNG_NETZ = "Das hat leider nicht geklappt. Bitte prüfen Sie Ihre Internetverbindung und versuchen Sie es noch einmal. Ihre Angaben bleiben erhalten.";

  function neueId() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    var a = new Uint8Array(16); (window.crypto || {}).getRandomValues ? crypto.getRandomValues(a) : a.forEach(function (_, i) { a[i] = Math.random() * 256; });
    return Array.prototype.map.call(a, function (x) { return ("0" + x.toString(16)).slice(-2); }).join("");
  }

  function pruefen(form) {
    var felder = form.querySelectorAll("input, select, textarea");
    for (var i = 0; i < felder.length; i++) {
      var f = felder[i];
      if (f.closest("[hidden]") || f.type === "hidden") continue;
      if (!f.checkValidity()) { f.reportValidity(); f.focus(); return false; }
    }
    var gruppe = form.querySelector("[data-eins-von]");
    if (gruppe) {
      var namen = gruppe.getAttribute("data-eins-von").split(",");
      var vorhanden = namen.some(function (n) { var x = form.querySelector('[name="' + n + '"]'); return x && x.value.trim() !== ""; });
      if (!vorhanden) {
        var erstes = form.querySelector('[name="' + namen[0] + '"]');
        erstes.setCustomValidity("Bitte Telefon oder E-Mail angeben, damit wir Sie erreichen.");
        erstes.reportValidity(); erstes.focus();
        erstes.addEventListener("input", function () { erstes.setCustomValidity(""); }, { once: true });
        return false;
      }
    }
    return true;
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

  // Erlaubte Felder für die Anfrage (alles andere wird nicht gesendet)
  var FELDER = ["kundenart", "anliegen", "firma", "vorname", "nachname", "telefon", "email", "strasse", "plz", "ort", "nachricht", "website", "_t", "_seite", "idempotenz"];
  function anfrageDaten(form) {
    var obj = {};
    FELDER.forEach(function (k) {
      var el = form.elements[k];
      if (!el) return;
      if (el.closest && el.closest("[hidden]") && k === "firma") return;
      var v = typeof el.value === "string" ? el.value.trim() : "";
      if (v) obj[k] = v;
    });
    return JSON.stringify(obj);
  }

  function absenden(form, e) {
    e.preventDefault();
    if (form.getAttribute("data-sendet")) return; // doppeltes Absenden verhindern
    if (!pruefen(form)) return;
    var knopf = form.querySelector("button[type=submit]");
    var vorher = knopf ? knopf.innerHTML : "";
    form.setAttribute("data-sendet", "1");
    if (knopf) { knopf.disabled = true; knopf.textContent = "Wird gesendet …"; }
    meldung(form, null);
    var bewerbung = form.getAttribute("data-ziel") === "bewerbung";
    var optionen = bewerbung
      ? { method: "POST", body: new FormData(form), headers: { Accept: "application/json" }, credentials: "same-origin" }
      : { method: "POST", body: anfrageDaten(form), headers: { "Content-Type": "application/json", Accept: "application/json" }, credentials: "same-origin" };
    fetch(form.action, optionen)
      .then(function (antwort) {
        return antwort.json().catch(function () { return {}; }).then(function (json) {
          if (antwort.status !== 200 || json.ok !== true) throw new Error(json.fehler || MELDUNG_NETZ);
          var id = form.querySelector('input[name="idempotenz"]');
          if (id) id.value = neueId();
          window.location.href = form.getAttribute("data-danke") || "/danke";
        });
      })
      .catch(function (err) {
        var text = err && err.message && err.message !== "Failed to fetch" && err.message !== "Load failed" ? err.message : MELDUNG_NETZ;
        meldung(form, text);
        form.removeAttribute("data-sendet");
        if (knopf) { knopf.disabled = false; knopf.innerHTML = vorher; }
      });
  }

  // Postleitzahl → Ort aus der lokalen Liste (assets/data/plz.json, wird erst bei Bedarf geladen)
  var plzListe = null, plzLaden = null;
  function plzDaten() {
    if (plzListe) return Promise.resolve(plzListe);
    if (!plzLaden) plzLaden = fetch(new URL("assets/data/plz.json", location.href.replace(/[^/]*$/, ""))).then(function (r) { return r.json(); }).then(function (d) { plzListe = d; return d; }).catch(function () { plzLaden = null; return null; });
    return plzLaden;
  }
  function plzOrt(form) {
    var plz = form.querySelector("[data-plz]"), ort = form.querySelector("[data-ort]"), wahl = form.querySelector("[data-ort-wahl]");
    if (!plz || !ort) return;
    var liste = ort.list;
    var vonHand = false;
    ort.addEventListener("input", function () { vonHand = true; if (wahl) wahl.hidden = true; });
    plz.addEventListener("focus", plzDaten, { once: true });
    plz.addEventListener("input", function () {
      plz.value = plz.value.replace(/\D/g, "").slice(0, 5);
      if (wahl) { wahl.hidden = true; wahl.textContent = ""; }
      if (plz.value.length !== 5) return;
      plzDaten().then(function (d) {
        if (!d) return;
        var treffer = d[plz.value];
        if (!treffer) return;
        var orte = typeof treffer === "string" ? [treffer] : treffer;
        if (liste) { liste.textContent = ""; orte.forEach(function (o) { var op = document.createElement("option"); op.value = o; liste.appendChild(op); }); }
        if (orte.length === 1) { if (!vonHand || !ort.value) { ort.value = orte[0]; vonHand = false; } return; }
        if (orte.indexOf(ort.value) >= 0) return;
        if (!vonHand) ort.value = "";
        if (!wahl) return;
        var t = document.createElement("span"); t.textContent = "Bitte Ort wählen:"; wahl.appendChild(t);
        orte.slice(0, 12).forEach(function (o) {
          var k = document.createElement("button"); k.type = "button"; k.textContent = o;
          k.addEventListener("click", function () { ort.value = o; vonHand = false; wahl.hidden = true; ort.dispatchEvent(new Event("change")); });
          wahl.appendChild(k);
        });
        wahl.hidden = false;
      });
    });
  }

  // Leistungen passend zur Kundenart anbieten, bei Gewerbe "Firmenname" einblenden und zur Pflicht machen
  function kundenart(form) {
    var auswahl = form.querySelector('select[name="anliegen"]');
    function setzen(art) {
      var gewerbe = art === "Gewerbe";
      form.querySelectorAll("[data-nur-gewerbe]").forEach(function (el) { el.hidden = !gewerbe; });
      var firma = form.querySelector('input[name="firma"]');
      if (firma) firma.required = gewerbe;
      if (!auswahl) return;
      var schluessel = gewerbe ? "gewerbe" : "privat";
      Array.prototype.forEach.call(auswahl.options, function (op) {
        var fuer = op.getAttribute("data-fuer");
        if (!fuer) return;
        var passt = fuer.split(" ").indexOf(schluessel) >= 0;
        op.hidden = !passt; op.disabled = !passt;
        if (!passt && op.selected) auswahl.value = "";
      });
    }
    form.querySelectorAll('input[name="kundenart"]').forEach(function (r) {
      r.addEventListener("change", function () { if (r.checked) setzen(r.value); });
    });
    var gewaehlt = form.querySelector('input[name="kundenart"]:checked');
    if (gewaehlt) setzen(gewaehlt.value);
  }

  document.querySelectorAll("form[data-ziel]").forEach(function (form) {
    form.noValidate = true; // eigene Prüfung mit verständlichen Meldungen
    var t = form.querySelector('input[name="_t"]');
    if (t) t.value = String(Date.now());
    var seite = form.querySelector('input[name="_seite"]');
    if (seite) seite.value = location.pathname;
    var id = form.querySelector('input[name="idempotenz"]');
    if (id) id.value = neueId();
    kundenart(form);
    plzOrt(form);
    form.addEventListener("submit", function (e) { absenden(form, e); });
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

