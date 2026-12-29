/* QRelieve — interfaz, QR 2D, descargas de imagen y huecos de anuncios.
   El modelo 3D vive en qr3d.js y se comunica a través de window.__QRAPP__. */
(function () {
  "use strict";

  const B = window.__BRAND__ || {};
  const $ = (s, sc) => (sc || document).querySelector(s);
  const $$ = (s, sc) => Array.from((sc || document).querySelectorAll(s));
  function safe(fn, name) { try { fn(); } catch (e) { console.warn("[" + name + "]", e); } }

  // ---------------------------------------------------------------- state
  const state = {
    kind: "web",
    url: "",
    wifi: { ssid: "", pass: "", sec: "WPA" },
    style: "clasico",
    base: "#f4f4f0",
    code: "#1d1d1f",
    centerEmoji: "",
    logo: null,          // dataURL del logo subido
    centerImage: null,   // dataURL a color para el 2D
    silhouette: null,    // dataURL silueta negra para el 3D
    format: "soporte",
    text: "",
    labelEmoji: "",
    size: 75,
    relief: 1.2
  };
  const sizeByFormat = {};
  let textTouched = false;
  let currentQR = null;
  let moduleCount = 0;
  const listeners = [];

  // ---------------------------------------------------------------- payload
  function wifiEsc(s) { return String(s).replace(/([\\;,:"])/g, "\\$1"); }

  function payload() {
    if (state.kind === "wifi") {
      const w = state.wifi;
      if (!w.ssid.trim()) return "";
      if (w.sec === "nopass") return "WIFI:T:nopass;S:" + wifiEsc(w.ssid) + ";;";
      return "WIFI:T:" + w.sec + ";S:" + wifiEsc(w.ssid) + ";P:" + wifiEsc(w.pass) + ";;";
    }
    let s = state.url.trim();
    if (!s) return "";
    if (state.kind === "instagram") {
      const m = s.match(/^@?([A-Za-z0-9._]{1,30})$/);
      if (m) return "https://instagram.com/" + m[1];
    }
    if (!/^[a-z][a-z0-9+.-]*:/i.test(s) && /^[^\s]+\.[a-z]{2,}([/?#].*)?$/i.test(s)) s = "https://" + s;
    return s;
  }

  function fileBase() {
    if (state.kind === "wifi") return "qr-wifi-" + slug(state.wifi.ssid || "red");
    let s = payload().replace(/^[a-z]+:\/\//i, "").replace(/^www\./i, "");
    return "qr-" + (slug(s).slice(0, 40) || "codigo");
  }
  function slug(s) {
    return String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
      .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  }

  // ---------------------------------------------------------------- qr options
  function qrOptions(size, type, mode) {
    const st = (B.styles || {})[state.style] || { dots: "square", corners: "square", cornerDot: "square" };
    const mask = mode === "mask";
    const fg = mask ? "#000000" : state.code;
    const bg = mask ? "#ffffff" : state.base;
    const img = mask ? state.silhouette : state.centerImage;
    const opts = {
      width: size, height: size, type: type || "canvas",
      data: payload() || " ",
      margin: mask ? 0 : Math.round(size * 0.045),
      qrOptions: { errorCorrectionLevel: img ? "H" : "M" },
      dotsOptions: { type: st.dots, color: fg },
      cornersSquareOptions: { type: st.corners, color: fg },
      cornersDotOptions: { type: st.cornerDot, color: fg },
      backgroundOptions: { color: bg }
    };
    if (img) {
      opts.image = img;
      opts.imageOptions = { hideBackgroundDots: true, imageSize: 0.38, margin: Math.max(1, Math.round(size / 90)), crossOrigin: "anonymous" };
    }
    return opts;
  }

  function getModuleCount() {
    try {
      if (currentQR && currentQR._qr) return currentQR._qr.getModuleCount();
      const t = new QRCodeStyling(qrOptions(64, "svg", "preview"));
      return t._qr ? t._qr.getModuleCount() : 0;
    } catch (_) { return 0; }
  }

  // ---------------------------------------------------------------- 2D render
  let renderTimer = 0;
  function scheduleRender() { clearTimeout(renderTimer); renderTimer = setTimeout(render, 130); }

  function render() {
    const box = $("#qr-canvas");
    if (!window.QRCodeStyling) { box.innerHTML = '<p class="viewer-msg">No se pudo cargar el generador. Recarga la página.</p>'; return; }
    const data = payload();
    const has = !!data;
    $$("#dl-3mf, #dl-png, #dl-svg, #dl-stl").forEach(b => b.disabled = !has);
    if (!has) {
      box.innerHTML = '<p class="viewer-msg">' + (state.kind === "wifi" ? "Escribe el nombre de tu red wifi" : "Pega tu enlace para ver el código") + "</p>";
      moduleCount = 0; currentQR = null;
      renderWarnings();
      emit();
      return;
    }
    try {
      const qr = new QRCodeStyling(qrOptions(560, "canvas", "preview"));
      box.innerHTML = "";
      qr.append(box);
      currentQR = qr;
      moduleCount = qr._qr ? qr._qr.getModuleCount() : getModuleCount();
    } catch (e) {
      console.warn("[render]", e);
      box.innerHTML = '<p class="viewer-msg">El contenido es demasiado largo para un código QR.</p>';
      moduleCount = 0; currentQR = null;
    }
    renderWarnings();
    emit();
  }

  // ---------------------------------------------------------------- warnings
  function hexToRgb(h) { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  function lum(h) {
    return hexToRgb(h).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); })
      .reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
  }
  function contrast(a, b) { const la = lum(a), lb = lum(b); return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05); }
  const fmt = (n, d) => n.toLocaleString("es-ES", { minimumFractionDigits: d, maximumFractionDigits: d });

  function renderWarnings() {
    const out = [];
    const c = contrast(state.base, state.code);
    if (c < 3) out.push(["bad", "Poco contraste entre los dos colores (" + fmt(c, 1) + ":1): el celular no lo leerá. Usa una base clara y un código oscuro."]);
    else if (lum(state.code) > lum(state.base)) out.push(["warn", "Código más claro que la base (QR invertido): la mayoría de los celulares lo leen, algunos antiguos no."]);
    else out.push(["ok", "Buen contraste (" + fmt(c, 1) + ":1)."]);
    if (moduleCount) {
      const mm = state.size / moduleCount;
      const msg = "Cada cuadradito del QR mide " + fmt(mm, 2) + " mm (" + moduleCount + "×" + moduleCount + ").";
      if (mm < 1.2) out.push(["bad", msg + " Demasiado pequeño para imprimir: aumenta el tamaño o acorta el enlace."]);
      else if (mm < 1.5) out.push(["warn", msg + " Al límite: mejor ≥ 1,5 mm. Aumenta el tamaño o acorta el enlace."]);
      else out.push(["ok", msg + " Perfecto para imprimir."]);
    }
    if (state.centerImage) out.push(["warn", "Con logo en el centro, haz una prueba de escaneo antes de imprimir muchas unidades."]);
    $("#warnings").innerHTML = out.map(w => '<li class="' + w[0] + '">' + w[1] + "</li>").join("");
  }

  // ---------------------------------------------------------------- images
  function emojiDataURL(emoji, px) {
    const c = document.createElement("canvas");
    c.width = c.height = px;
    const g = c.getContext("2d");
    g.textAlign = "center"; g.textBaseline = "middle";
    g.font = Math.round(px * 0.82) + 'px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
    g.fillText(emoji, px / 2, px * 0.54);
    return c.toDataURL("image/png");
  }

  function loadImage(src) {
    return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
  }

  // Convierte cualquier imagen en silueta negra sobre transparente (para el relieve).
  async function toSilhouette(src) {
    const img = await loadImage(src);
    const px = 256;
    const c = document.createElement("canvas");
    c.width = c.height = px;
    const g = c.getContext("2d");
    const s = Math.min(px / img.width, px / img.height);
    const w = img.width * s, h = img.height * s;
    g.drawImage(img, (px - w) / 2, (px - h) / 2, w, h);
    const d = g.getImageData(0, 0, px, px);
    const a = d.data;
    const lumAt = (i) => 0.299 * a[i] + 0.587 * a[i + 1] + 0.114 * a[i + 2];
    let transparent = 0, inside = 0, opaque = 0, sumL = 0;
    let x0 = px, y0 = px, x1 = -1, y1 = -1;
    for (let i = 0, p = 0; i < a.length; i += 4, p++) {
      if (a[i + 3] < 32) { transparent++; continue; }
      if (a[i + 3] > 128) {
        opaque++; sumL += lumAt(i);
        const x = p % px, y = (p / px) | 0;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      }
    }
    const useAlpha = transparent / (a.length / 4) > 0.04;
    // Si la forma es casi un bloque macizo (emoji con fondo cuadrado), recortar
    // el dibujo interior por contraste para que no salga un cuadrado liso.
    const fill = x1 >= 0 ? opaque / ((x1 - x0 + 1) * (y1 - y0 + 1)) : 0;
    const blocky = useAlpha && fill > 0.8;
    const meanL = opaque ? sumL / opaque : 128;
    for (let i = 0; i < a.length; i += 4) {
      const L = lumAt(i);
      const on = useAlpha ? (a[i + 3] > 128 && (!blocky || L < meanL)) : L < 140;
      a[i] = a[i + 1] = a[i + 2] = 0; a[i + 3] = on ? 255 : 0;
      if (on) inside++;
    }
    g.putImageData(d, 0, 0);
    return inside ? c.toDataURL("image/png") : null;
  }

  async function setCenter(kind, value) {
    $$(".emoji-btn").forEach(b => b.classList.toggle("is-active", kind === "emoji" ? b.dataset.emoji === value : (kind === "none" && b.dataset.emoji === "")));
    $(".upload-btn").classList.toggle("is-active", kind === "logo");
    if (kind === "none") {
      state.centerEmoji = ""; state.logo = null; state.centerImage = null; state.silhouette = null;
      $(".upload-btn").innerHTML = '⬆ Logo<input type="file" id="logo-input" accept="image/png,image/jpeg,image/webp,image/svg+xml" hidden>';
      bindLogoInput();
    } else if (kind === "emoji") {
      state.centerEmoji = value; state.logo = null;
      state.centerImage = emojiDataURL(value, 160);
      state.silhouette = await toSilhouette(state.centerImage);
    } else if (kind === "logo") {
      state.centerEmoji = ""; state.logo = value;
      state.centerImage = value;
      state.silhouette = await toSilhouette(value);
    }
    scheduleRender();
  }

  function bindLogoInput() {
    const inp = $("#logo-input");
    if (!inp) return;
    inp.addEventListener("change", () => {
      const f = inp.files && inp.files[0];
      if (!f) return;
      if (f.size > 5 * 1024 * 1024) { status("El logo es demasiado grande (máx. 5 MB)."); return; }
      const r = new FileReader();
      r.onload = async () => {
        try {
          await loadImage(r.result);
          const btn = $(".upload-btn");
          btn.innerHTML = '<img alt="" src="' + r.result + '"> Quitar';
          btn.onclick = (e) => { e.preventDefault(); btn.onclick = null; setCenter("none"); };
          setCenter("logo", r.result);
        } catch (_) { status("No se pudo leer esa imagen. Prueba con un PNG o JPG."); }
      };
      r.readAsDataURL(f);
    });
  }

  // ---------------------------------------------------------------- downloads
  function status(msg) { const el = $("#dl-status"); if (el) el.textContent = msg || ""; }

  // Dentro de un enlace de Claude las descargas pasan por la plataforma, que solo
  // admite ciertos formatos: el .3mf se entrega dentro de un .zip. En un hosting
  // normal (window.claude no existe) se descarga directo.
  let claudeDl = null;
  function claudeDownloads() {
    if (!window.claude || typeof window.claude.use !== "function") return Promise.resolve(null);
    if (!claudeDl) claudeDl = window.claude.use("downloads").catch(() => null);
    return claudeDl;
  }

  async function saveBlob(blob, name) {
    const dl = await claudeDownloads();
    if (dl) {
      if (/\.3mf$/i.test(name)) {
        if (!window.JSZip) throw new Error("jszip");
        const z = new JSZip();
        z.file(name, blob);
        z.file("LEEME.txt", "Descomprime este ZIP: dentro está tu archivo " + name + ".\r\nÁbrelo en Bambu Studio, PrusaSlicer, OrcaSlicer o Cura.\r\n");
        blob = await z.generateAsync({ type: "blob", compression: "STORE" });
        name = name + ".zip";
      }
      try { await dl.save({ filename: name, data: blob }); }
      catch (e) { if (e && e.code === "declined") return false; throw e; }
      window.__QRAPP__.lastDownload = { name: name, size: blob.size, blob: blob };
      document.dispatchEvent(new CustomEvent("qr:downloaded", { detail: { name: name, size: blob.size } }));
      return true;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = name; a.rel = "noopener";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    window.__QRAPP__.lastDownload = { name: name, size: blob.size, blob: blob };
    document.dispatchEvent(new CustomEvent("qr:downloaded", { detail: { name: name, size: blob.size } }));
    return true;
  }
  function kb(n) { return n > 1048576 ? fmt(n / 1048576, 1) + " MB" : Math.max(1, Math.round(n / 1024)) + " KB"; }

  async function downloadImage(ext) {
    if (!payload()) return;
    try {
      const qr = new QRCodeStyling(qrOptions(1200, ext === "svg" ? "svg" : "canvas", "preview"));
      const blob = await qr.getRawData(ext === "svg" ? "svg" : "png");
      const b = blob instanceof Blob ? blob : new Blob([blob], { type: ext === "svg" ? "image/svg+xml" : "image/png" });
      if (await saveBlob(b, fileBase() + "." + ext)) status("✅ " + ext.toUpperCase() + " descargado (" + kb(b.size) + ")."); else status("Descarga cancelada.");
    } catch (e) { console.warn(e); status("No se pudo generar la imagen. Inténtalo de nuevo."); }
  }

  // ---------------------------------------------------------------- UI wiring
  function emit() { listeners.forEach(fn => { try { fn(state); } catch (e) { console.warn(e); } }); }

  function setKind(kind) {
    state.kind = kind;
    $$(".chip").forEach(c => { const on = c.dataset.kind === kind; c.classList.toggle("is-active", on); c.setAttribute("aria-selected", on); });
    const k = (B.kinds || {})[kind] || {};
    $(".field-url").hidden = kind === "wifi";
    $(".field-wifi").hidden = kind !== "wifi";
    if (kind !== "wifi") {
      $("#url-hint").textContent = k.hint || "";
      $("#qr-url").placeholder = k.placeholder || "";
    }
    if (!textTouched) {
      state.text = k.text || "";
      $("#label-text").value = state.text;
      if (kind === "resenas") setLabelEmoji("⭐"); else if (kind === "wifi") setLabelEmoji("📶"); else setLabelEmoji("");
    }
    scheduleRender();
  }
  function setLabelEmoji(e) { state.labelEmoji = e; $("#label-emoji").value = e; }

  function setColor(target, hex) {
    hex = hex.toLowerCase();
    state[target] = hex;
    $("#color-" + target).value = hex;
    $$('.swatches[data-target="' + target + '"] .swatch').forEach(s => s.classList.toggle("is-active", s.dataset.hex === hex));
    scheduleRender();
  }

  function setFormat(f) {
    sizeByFormat[state.format] = state.size;
    state.format = f;
    $$(".format").forEach(b => b.classList.toggle("is-active", b.dataset.format === f));
    const lim = (B.formats || {})[f] || { min: 25, max: 150, def: 75 };
    const r = $("#size");
    r.min = lim.min; r.max = lim.max;
    state.size = sizeByFormat[f] || lim.def;
    r.value = state.size;
    $("#size-out").textContent = state.size + " mm";
    scheduleRender();
  }

  function initUI() {
    // swatches
    $$(".swatches").forEach(box => {
      box.innerHTML = (B.filaments || []).map(f =>
        '<button type="button" class="swatch" title="' + f.name + '" aria-label="' + f.name + '" data-hex="' + f.hex + '" style="background:' + f.hex + '"></button>').join("");
      box.addEventListener("click", e => { const s = e.target.closest(".swatch"); if (s) setColor(box.dataset.target, s.dataset.hex); });
    });
    $("#color-base").addEventListener("input", e => setColor("base", e.target.value));
    $("#color-code").addEventListener("input", e => setColor("code", e.target.value));
    setColor("base", state.base); setColor("code", state.code);

    // center emojis
    $("#center-emojis").innerHTML = (B.centerEmojis || []).map(e =>
      '<button type="button" class="emoji-btn" data-emoji="' + e + '" aria-label="Emoji ' + e + '">' + e + "</button>").join("");
    $(".center-row").addEventListener("click", e => {
      const b = e.target.closest(".emoji-btn");
      if (!b) return;
      if (b.dataset.emoji) setCenter("emoji", b.dataset.emoji); else setCenter("none");
    });
    bindLogoInput();

    // content
    $$(".chip").forEach(c => c.addEventListener("click", () => setKind(c.dataset.kind)));
    const url = $("#qr-url");
    state.url = url.value;
    url.addEventListener("input", () => { state.url = url.value; scheduleRender(); });
    url.addEventListener("focus", () => { if (url.value === "https://www.tu-restaurante.com/menu") url.select(); });
    ["ssid", "pass"].forEach(k => $("#wifi-" + k).addEventListener("input", e => { state.wifi[k] = e.target.value; scheduleRender(); }));
    $("#wifi-sec").addEventListener("change", e => { state.wifi.sec = e.target.value; $("#wifi-pass").disabled = e.target.value === "nopass"; scheduleRender(); });

    // style
    $("#style-seg").addEventListener("click", e => {
      const b = e.target.closest(".seg-btn"); if (!b) return;
      state.style = b.dataset.style;
      $$(".seg-btn").forEach(x => x.classList.toggle("is-active", x === b));
      scheduleRender();
    });

    // 3D options
    $("#formats").addEventListener("click", e => { const b = e.target.closest(".format"); if (b) setFormat(b.dataset.format); });
    $("#label-text").addEventListener("input", e => { textTouched = true; state.text = e.target.value; scheduleRender(); });
    $("#label-emoji").addEventListener("change", e => { textTouched = true; state.labelEmoji = e.target.value; scheduleRender(); });
    $("#size").addEventListener("input", e => { state.size = +e.target.value; $("#size-out").textContent = state.size + " mm"; scheduleRender(); });
    $("#relief").addEventListener("input", e => { state.relief = +e.target.value; $("#relief-out").textContent = fmt(state.relief, 1) + " mm"; scheduleRender(); });

    // image downloads
    $("#dl-png").addEventListener("click", () => downloadImage("png"));
    $("#dl-svg").addEventListener("click", () => downloadImage("svg"));

    setFormat("soporte");
  }

  // ---------------------------------------------------------------- ads (placeholders)
  // Los anuncios solo aparecen si la persona aceptó las cookies (consent.js).
  function adsAllowed() { return !!(window.QRConsent && window.QRConsent.adsAllowed()); }

  function initAds() {
    const modal = $("#ad-modal");
    if (modal) {
      const close = () => { if (modal.open) modal.close(); };
      modal.addEventListener("click", e => { if (e.target === modal || e.target.closest("[data-close]")) close(); });
      let t = 0;
      // Se abre DESPUÉS de que la descarga haya empezado: nunca la bloquea.
      document.addEventListener("qr:downloaded", () => {
        clearTimeout(t);
        t = setTimeout(() => {
          if (modal.open || !adsAllowed()) return;
          if (typeof modal.showModal === "function") modal.showModal(); else modal.setAttribute("open", "");
        }, 350);
      });
    }
    const toast = $("#ad-toast");
    if (toast) {
      let dismissed = false;
      try { dismissed = sessionStorage.getItem("adToastClosed") === "1"; } catch (_) {}
      let started = false;
      const startToast = () => {
        if (started || dismissed || !adsAllowed()) return;
        started = true;
        setTimeout(() => { if (adsAllowed()) toast.hidden = false; }, 9000);
      };
      startToast();
      document.addEventListener("qr:consent", startToast);
      $("#ad-toast-close").addEventListener("click", () => {
        toast.hidden = true;
        try { sessionStorage.setItem("adToastClosed", "1"); } catch (_) {}
      });
    }
  }

  // ---------------------------------------------------------------- public API (para qr3d.js)
  window.__QRAPP__ = {
    state: () => state,
    payload: payload,
    fileBase: fileBase,
    qrOptions: qrOptions,
    moduleCount: () => moduleCount || getModuleCount(),
    saveBlob: saveBlob,
    status: status,
    kb: kb,
    onChange: fn => { listeners.push(fn); },
    setKind: setKind, setFormat: setFormat, setColor: setColor, setCenter: setCenter,
    lastDownload: null
  };

  function boot() {
    safe(initUI, "initUI");
    safe(initAds, "initAds");
    safe(render, "render");
    document.documentElement.classList.add("is-ready");
    document.dispatchEvent(new CustomEvent("qr:ready"));
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
