/* QRelieve · aviso de cookies
   - No se carga ningún anuncio ni cookie de terceros hasta que la persona toca "Aceptar".
   - La elección se guarda en el navegador (localStorage) y se puede cambiar con
     cualquier botón o enlace que tenga el atributo data-cookie-settings.
   - Para activar AdSense: pon tu ID de editor en ADSENSE_CLIENT (ej. "ca-pub-1234567890123456")
     y pega en los huecos de anuncio solo la etiqueta <ins class="adsbygoogle" ...>.
     El script de Google lo carga este archivo, y solo después de "Aceptar".
   - Para visitantes de Europa, Google pide además su propio aviso certificado:
     se activa gratis desde AdSense > Privacidad y mensajes. */
(function () {
  "use strict";

  var ADSENSE_CLIENT = ""; // vacío: todavía no hay cuenta de AdSense, no se carga nada
  var KEY = "qrelieve-consent-v1";
  var memory = null; // por si el navegador no deja guardar
  var adsLoaded = false;
  var banner = null;

  function read() {
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) { var v = JSON.parse(raw).value; if (v === "granted" || v === "denied") return v; }
    } catch (_) {}
    return memory;
  }

  function write(value) {
    memory = value;
    try { localStorage.setItem(KEY, JSON.stringify({ value: value, at: new Date().toISOString() })); } catch (_) {}
  }

  function loadAds() {
    if (adsLoaded || !ADSENSE_CLIENT) return;
    adsLoaded = true;
    var s = document.createElement("script");
    s.async = true;
    s.crossOrigin = "anonymous";
    s.src = "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=" + encodeURIComponent(ADSENSE_CLIENT);
    document.head.appendChild(s);
    var units = document.querySelectorAll("ins.adsbygoogle");
    window.adsbygoogle = window.adsbygoogle || [];
    for (var i = 0; i < units.length; i++) { try { window.adsbygoogle.push({}); } catch (_) {} }
  }

  function build() {
    if (banner) return banner;
    banner = document.createElement("div");
    banner.className = "cookie-banner";
    banner.setAttribute("role", "dialog");
    banner.setAttribute("aria-label", "Aviso de cookies");
    banner.hidden = true;
    banner.innerHTML =
      '<p class="cookie-text"><strong>Cookies y publicidad.</strong> QRelieve es gratis gracias a los anuncios. ' +
      'Si aceptas, Google y sus socios usarán cookies para mostrarlos y medirlos. ' +
      'Tus enlaces, datos de wifi y logos nunca salen de tu dispositivo. ' +
      '<a href="privacidad.html#cookies">Más información</a></p>' +
      '<div class="cookie-actions">' +
      '<button type="button" class="btn cookie-btn" data-consent="denied">Rechazar</button>' +
      '<button type="button" class="btn cookie-btn cookie-accept" data-consent="granted">Aceptar</button>' +
      "</div>";
    banner.addEventListener("click", function (e) {
      var b = e.target.closest("[data-consent]");
      if (b) set(b.getAttribute("data-consent"));
    });
    document.body.appendChild(banner);
    return banner;
  }

  function open() { build().hidden = false; }
  function close() { if (banner) banner.hidden = true; }

  function set(value) {
    if (value !== "granted" && value !== "denied") return;
    var before = read();
    write(value);
    close();
    document.dispatchEvent(new CustomEvent("qr:consent", { detail: { value: value } }));
    if (value === "granted") loadAds();
    // Si alguien retira el permiso con anuncios ya cargados, recargar los quita.
    else if (before === "granted" && adsLoaded) location.reload();
  }

  window.QRConsent = {
    get: read,
    set: set,
    open: open,
    adsAllowed: function () { return read() === "granted"; }
  };

  function boot() {
    document.addEventListener("click", function (e) {
      var t = e.target.closest("[data-cookie-settings]");
      if (t) { e.preventDefault(); open(); }
    });
    var v = read();
    if (v === "granted") loadAds();
    else if (v === null) open();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
