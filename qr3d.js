/* QRelieve — modelo 3D imprimible (soporte, llavero, placa), vista previa y
   exportación 3MF (2 colores) / STL. Todo en el navegador.
   Unidades: milímetros. Marco de impresión: Z hacia arriba (cama en Z=0). */
(function () {
  "use strict";

  const $ = (s) => document.querySelector(s);
  const APP = () => window.__QRAPP__;
  const SINK = 0.15;   // el relieve se hunde en la base para que se suelden
  const GROW = 0.01;   // cada bloque crece un pelo para evitar rendijas
  const PX = 8;        // píxeles por módulo en la máscara del QR

  // ------------------------------------------------------------------ three (lazy)
  let threeP = null;
  function loadThree() {
    if (!threeP) threeP = import("three").catch(e => { threeP = null; throw e; });
    return threeP;
  }

  // ------------------------------------------------------------------ rasters
  function blobToCanvas(blob) {
    return new Promise((res, rej) => {
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => {
        const c = document.createElement("canvas");
        c.width = img.naturalWidth; c.height = img.naturalHeight;
        c.getContext("2d").drawImage(img, 0, 0);
        URL.revokeObjectURL(url); res(c);
      };
      img.onerror = (e) => { URL.revokeObjectURL(url); rej(e); };
      img.src = url;
    });
  }

  // Máscara del QR con el MISMO estilo que la vista previa, en blanco y negro.
  async function qrMask(app) {
    const n = app.moduleCount();
    if (!n) throw new Error("sin-qr");
    const size = n * PX;
    const opts = app.qrOptions(size, "canvas", "mask");
    const raw = await new QRCodeStyling(opts).getRawData("png");
    const blob = raw instanceof Blob ? raw : new Blob([raw], { type: "image/png" });
    const c = await blobToCanvas(blob);
    const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
    const cols = c.width, rows = c.height;
    const on = new Uint8Array(cols * rows);
    for (let i = 0, p = 0; p < on.length; i += 4, p++) {
      const L = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      on[p] = (d[i + 3] > 128 && L < 128) ? 1 : 0;
    }
    return { n, cols, rows, on };
  }

  // Texto (y emoji) rasterizado y recortado a su caja.
  // Emoji → silueta (si el emoji es un bloque con fondo, se recorta su dibujo).
  function emojiSilhouette(emoji, px) {
    const c = document.createElement("canvas");
    c.width = c.height = px;
    const g = c.getContext("2d");
    g.textAlign = "center"; g.textBaseline = "middle";
    g.font = Math.round(px * 0.8) + 'px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
    g.fillText(emoji, px / 2, px * 0.54);
    const id = g.getImageData(0, 0, px, px), a = id.data;
    let op = 0, sum = 0, x0 = px, y0 = px, x1 = -1, y1 = -1;
    for (let i = 0, p = 0; i < a.length; i += 4, p++) if (a[i + 3] > 128) {
      op++; sum += 0.299 * a[i] + 0.587 * a[i + 1] + 0.114 * a[i + 2];
      const x = p % px, y = (p / px) | 0;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    const blocky = x1 >= 0 && op / ((x1 - x0 + 1) * (y1 - y0 + 1)) > 0.8, mean = op ? sum / op : 128;
    for (let i = 0; i < a.length; i += 4) {
      const L = 0.299 * a[i] + 0.587 * a[i + 1] + 0.114 * a[i + 2];
      const on = a[i + 3] > 128 && (!blocky || L < mean);
      a[i] = a[i + 1] = a[i + 2] = 0; a[i + 3] = on ? 255 : 0;
    }
    g.putImageData(id, 0, 0);
    return c;
  }

  async function textMask(text, emoji) {
    const str = text.trim();
    if (!str && !emoji) return null;
    try { await document.fonts.load('800 64px "Manrope"'); } catch (_) {}
    const fp = 64;
    const font = '800 ' + fp + 'px "Manrope",Arial,sans-serif';
    const m = document.createElement("canvas").getContext("2d");
    m.font = font;
    const ew = emoji ? Math.round(fp * 1.05) : 0, gapE = emoji && str ? Math.round(fp * 0.25) : 0;
    const w = Math.ceil(str ? m.measureText(str).width : 0) + ew + gapE + 20, h = Math.ceil(fp * 1.5);
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    const g = c.getContext("2d");
    if (emoji) g.drawImage(emojiSilhouette(emoji, ew), 10, (h - ew) / 2);
    g.font = font; g.fillStyle = "#000"; g.textBaseline = "middle";
    if (str) g.fillText(str, 10 + ew + gapE, h / 2);
    const d = g.getImageData(0, 0, w, h).data;
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    const on = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (d[(y * w + x) * 4 + 3] > 120) {
        on[y * w + x] = 1;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      }
    }
    if (x1 < 0) return null;
    const cols = x1 - x0 + 1, rows = y1 - y0 + 1;
    const crop = new Uint8Array(cols * rows);
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) crop[y * cols + x] = on[(y + y0) * w + x + x0];
    return { cols, rows, on: crop };
  }

  // Fusiona celdas en el mínimo de rectángulos (mucho menos geometría).
  function gridRects(on, cols, rows) {
    const used = new Uint8Array(cols * rows), out = [];
    const ok = (r, c) => on[r * cols + c] === 1 && !used[r * cols + c];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      if (!ok(r, c)) continue;
      let w = 1; while (c + w < cols && ok(r, c + w)) w++;
      let h = 1;
      grow: while (r + h < rows) { for (let k = 0; k < w; k++) if (!ok(r + h, c + k)) break grow; h++; }
      for (let rr = r; rr < r + h; rr++) for (let cc = c; cc < c + w; cc++) used[rr * cols + cc] = 1;
      out.push({ c, r, w, h });
    }
    return out;
  }

  // ------------------------------------------------------------------ geometry helpers
  const BOX = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 2, 3, 7, 2, 7, 6, 0, 4, 7, 0, 7, 3, 1, 2, 6, 1, 6, 5];

  // Caja en coordenadas de la cara (u,v,w) transformada por f → triángulos.
  function pushBox(out, f, u0, v0, u1, v1, w0, w1) {
    const P = [
      f(u0, v0, w0), f(u1, v0, w0), f(u1, v1, w0), f(u0, v1, w0),
      f(u0, v0, w1), f(u1, v0, w1), f(u1, v1, w1), f(u0, v1, w1)
    ];
    for (let i = 0; i < 36; i++) { const p = P[BOX[i]]; out.push(p[0], p[1], p[2]); }
  }

  function roundedPlate(THREE, x0, y0, x1, y1, rb, rt) {
    const s = new THREE.Shape();
    s.moveTo(x0 + rb, y0);
    s.lineTo(x1 - rb, y0);
    s.absarc(x1 - rb, y0 + rb, rb, -Math.PI / 2, 0, false);
    s.lineTo(x1, y1 - rt);
    s.absarc(x1 - rt, y1 - rt, rt, 0, Math.PI / 2, false);
    s.lineTo(x0 + rt, y1);
    s.absarc(x0 + rt, y1 - rt, rt, Math.PI / 2, Math.PI, false);
    s.lineTo(x0, y0 + rb);
    s.absarc(x0 + rb, y0 + rb, rb, Math.PI, Math.PI * 1.5, false);
    return s;
  }
  function hole(THREE, cx, cy, r) { const p = new THREE.Path(); p.absarc(cx, cy, r, 0, Math.PI * 2, true); return p; }

  // ------------------------------------------------------------------ the model
  /* Devuelve { base: Float32Array, relief: Float32Array, size:[x,y,z] } en el
     marco de impresión (Z arriba). Ambas piezas como "sopa" de triángulos. */
  async function buildModel(app) {
    const THREE = await loadThree();
    const st = app.state();
    const qm = await qrMask(app);
    const tm = await textMask(st.text || "", st.labelEmoji || "");

    const S = st.size;                     // lado del QR en mm
    const mod = S / qm.n;                  // mm por módulo
    const p = S / qm.cols;                 // mm por píxel de máscara
    const H = st.relief;                   // altura del relieve
    const m = Math.max(4, 2 * mod);        // margen (zona de silencio)
    const textH = tm ? Math.min(14, Math.max(5.5, S * 0.13)) : 0;
    const gap = tm ? Math.max(3, mod * 1.5) : 0;
    const W = S + 2 * m;
    const faceH = m + textH + gap + S + m; // altura útil de la cara

    // Rectángulos del relieve en coordenadas de cara (u centrado en 0, v desde abajo)
    const rectsUV = [];
    const qu0 = -S / 2, qv0 = m + textH + gap;
    gridRects(qm.on, qm.cols, qm.rows).forEach(r => {
      rectsUV.push([qu0 + r.c * p, qv0 + S - (r.r + r.h) * p, qu0 + (r.c + r.w) * p, qv0 + S - r.r * p]);
    });
    if (tm) {
      let th = textH, tw = th * tm.cols / tm.rows;
      const maxW = W - 2 * Math.max(3, m * 0.75);
      if (tw > maxW) { th *= maxW / tw; tw = maxW; }
      const tp = th / tm.rows;
      const tu0 = -tw / 2, tv0 = m + (textH - th) / 2;
      gridRects(tm.on, tm.cols, tm.rows).forEach(r => {
        rectsUV.push([tu0 + r.c * tp, tv0 + th - (r.r + r.h) * tp, tu0 + (r.c + r.w) * tp, tv0 + th - r.r * tp]);
      });
    }

    let baseGeo, f;
    if (st.format === "soporte") {
      // Perfil triangular hueco extruido a lo ancho: cara inclinada 60°, sin soportes.
      const th = (60 * Math.PI) / 180, cs = Math.cos(th), sn = Math.sin(th);
      const lip = 2.5, t = 3;
      const L = faceH;
      const D = L * cs, top = lip + L * sn;
      const shape = new THREE.Shape();
      shape.moveTo(0, 0); shape.lineTo(D, 0); shape.lineTo(D, top); shape.lineTo(0, lip);
      const h1 = [(t + (t - lip) * cs) / sn, t];
      const h2 = [D - t, lip + ((D - t) * sn - t) / cs];
      const h3 = [D - t, t];
      if (h1[0] < h3[0] - 2 && h2[1] > h3[1] + 2) {
        const hp = new THREE.Path();
        hp.moveTo(h1[0], h1[1]); hp.lineTo(h3[0], h3[1]); hp.lineTo(h2[0], h2[1]);
        shape.holes.push(hp);
      }
      baseGeo = new THREE.ExtrudeGeometry(shape, { depth: W, bevelEnabled: false, curveSegments: 4 });
      const perm = new THREE.Matrix4().set(0, 0, 1, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1); // X'=z, Y'=x, Z'=y
      baseGeo.applyMatrix4(perm);
      baseGeo.translate(-W / 2, 0, 0);
      f = (u, v, w) => [u, v * cs - w * sn, lip + v * sn + w * cs];
    } else {
      const T = st.format === "llavero" ? 3 : 3.2;
      let shape;
      if (st.format === "llavero") {
        const tab = 9;
        shape = roundedPlate(THREE, -W / 2, 0, W / 2, faceH + tab, 3, Math.min(W / 2 - 0.5, 9));
        shape.holes.push(hole(THREE, 0, faceH + tab - 5, 2.6));
      } else {
        const tab = 8;
        shape = roundedPlate(THREE, -W / 2, 0, W / 2, faceH + tab, 4, 4);
        shape.holes.push(hole(THREE, -W / 2 + 7, faceH + tab - 5, 2.2));
        shape.holes.push(hole(THREE, W / 2 - 7, faceH + tab - 5, 2.2));
      }
      baseGeo = new THREE.ExtrudeGeometry(shape, { depth: T, bevelEnabled: false, curveSegments: 28 });
      f = (u, v, w) => [u, v, T + w];
    }
    if (baseGeo.index) baseGeo = baseGeo.toNonIndexed();
    const base = new Float32Array(baseGeo.getAttribute("position").array);
    baseGeo.dispose();

    const rel = [];
    rectsUV.forEach(r => pushBox(rel, f, r[0] - GROW, r[1] - GROW, r[2] + GROW, r[3] + GROW, -SINK, H));
    const relief = new Float32Array(rel);

    const bb = bounds([base, relief]);
    return {
      base, relief, n: qm.n, mod, rects: rectsUV.length,
      size: [bb[3] - bb[0], bb[4] - bb[1], bb[5] - bb[2]], format: st.format
    };
  }

  function bounds(arrs) {
    const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    arrs.forEach(a => {
      for (let i = 0; i < a.length; i += 3) for (let k = 0; k < 3; k++) {
        if (a[i + k] < b[k]) b[k] = a[i + k];
        if (a[i + k] > b[k + 3]) b[k + 3] = a[i + k];
      }
    });
    return b;
  }

  // ------------------------------------------------------------------ 3MF
  function weld(pos, off) {
    const map = new Map(), verts = [], tris = [];
    const idx = new Array(3);
    for (let i = 0; i < pos.length; i += 9) {
      for (let k = 0; k < 3; k++) {
        const x = pos[i + k * 3] - off[0], y = pos[i + k * 3 + 1] - off[1], z = pos[i + k * 3 + 2] - off[2];
        const key = Math.round(x * 1000) + "," + Math.round(y * 1000) + "," + Math.round(z * 1000);
        let id = map.get(key);
        if (id === undefined) { id = verts.length / 3; map.set(key, id); verts.push(x, y, z); }
        idx[k] = id;
      }
      if (idx[0] === idx[1] || idx[1] === idx[2] || idx[0] === idx[2]) continue;
      tris.push(idx[0], idx[1], idx[2]);
    }
    return { verts, tris };
  }

  function meshXML(w) {
    const o = ["<mesh><vertices>"];
    for (let i = 0; i < w.verts.length; i += 3)
      o.push('<vertex x="' + w.verts[i].toFixed(3) + '" y="' + w.verts[i + 1].toFixed(3) + '" z="' + w.verts[i + 2].toFixed(3) + '"/>');
    o.push("</vertices><triangles>");
    for (let i = 0; i < w.tris.length; i += 3)
      o.push('<triangle v1="' + w.tris[i] + '" v2="' + w.tris[i + 1] + '" v3="' + w.tris[i + 2] + '"/>');
    o.push("</triangles></mesh>");
    return o.join("");
  }

  const hex8 = (h) => "#" + h.replace("#", "").toUpperCase() + "FF";

  async function make3MF(model, st) {
    const bb = bounds([model.base, model.relief]);
    const off = [bb[0], bb[1], bb[2]];
    const wb = weld(model.base, off), wr = weld(model.relief, off);
    const xml =
      '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<model unit="millimeter" xml:lang="es-ES" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">' +
      '<metadata name="Title">QR 3D - ' + esc(APP().fileBase()) + '</metadata>' +
      '<metadata name="Application">QRelieve</metadata>' +
      "<resources>" +
      '<basematerials id="1"><base name="Base" displaycolor="' + hex8(st.base) + '"/><base name="Codigo" displaycolor="' + hex8(st.code) + '"/></basematerials>' +
      '<object id="2" type="model" name="Base" pid="1" pindex="0">' + meshXML(wb) + "</object>" +
      '<object id="3" type="model" name="Codigo" pid="1" pindex="1">' + meshXML(wr) + "</object>" +
      '<object id="4" type="model" name="QR 3D"><components><component objectid="2"/><component objectid="3"/></components></object>' +
      '</resources><build><item objectid="4"/></build></model>';
    const zip = new JSZip();
    zip.file("[Content_Types].xml",
      '<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>');
    zip.file("_rels/.rels",
      '<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>');
    zip.file("3D/3dmodel.model", xml);
    return zip.generateAsync({ type: "blob", mimeType: "model/3mf", compression: "DEFLATE", compressionOptions: { level: 6 } });
  }
  function esc(s) { return String(s).replace(/[<>&"]/g, c => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" })[c]); }

  // ------------------------------------------------------------------ STL (binario)
  function stl(pos, off) {
    const n = pos.length / 9;
    const buf = new ArrayBuffer(84 + n * 50), dv = new DataView(buf);
    const head = "QRelieve STL";
    for (let i = 0; i < head.length; i++) dv.setUint8(i, head.charCodeAt(i));
    dv.setUint32(80, n, true);
    let o = 84;
    for (let i = 0; i < pos.length; i += 9) {
      const ax = pos[i] - off[0], ay = pos[i + 1] - off[1], az = pos[i + 2] - off[2];
      const bx = pos[i + 3] - off[0], by = pos[i + 4] - off[1], bz = pos[i + 5] - off[2];
      const cx = pos[i + 6] - off[0], cy = pos[i + 7] - off[1], cz = pos[i + 8] - off[2];
      let nx = (by - ay) * (cz - az) - (bz - az) * (cy - ay);
      let ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
      let nz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
      const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      [nx, ny, nz, ax, ay, az, bx, by, bz, cx, cy, cz].forEach((v, k) => dv.setFloat32(o + k * 4, v, true));
      o += 50;
    }
    return buf;
  }

  async function makeSTLZip(model) {
    const bb = bounds([model.base, model.relief]);
    const off = [bb[0], bb[1], bb[2]];
    const zip = new JSZip();
    const b = APP().fileBase();
    zip.file(b + "-base.stl", stl(model.base, off));
    zip.file(b + "-codigo.stl", stl(model.relief, off));
    zip.file("LEEME.txt",
      "Tu QR en STL (formato antiguo, sin colores)\r\n\r\n" +
      "1. Importa LOS DOS archivos a la vez en el programa de tu impresora.\r\n" +
      "2. Si te pregunta, cárgalos como UN objeto con varias piezas (no los separes).\r\n" +
      "3. Asigna un filamento claro a la base y uno oscuro al código.\r\n" +
      "4. Con un solo extrusor: agrega un cambio de filamento en la capa donde empieza el relieve.\r\n\r\n" +
      "Consejo: si tu programa lo admite, usa mejor el archivo .3mf: ya trae los colores.\r\n");
    return zip.generateAsync({ type: "blob", mimeType: "application/zip", compression: "DEFLATE" });
  }

  // ------------------------------------------------------------------ preview (lazy WebGL)
  const V = { ready: false, starting: false, failed: false, visible: false, scene: null, cam: null, ren: null, ctl: null, group: null, mats: null, lastFormat: null, gen: 0, model: null, modelKey: "" };

  function hasWebGL() {
    try { const c = document.createElement("canvas"); return !!(window.WebGLRenderingContext && (c.getContext("webgl2") || c.getContext("webgl"))); }
    catch (_) { return false; }
  }
  function msg(t) { const el = $("#viewer-msg"); if (el) { el.textContent = t || ""; el.hidden = !t; } }

  async function startViewer() {
    if (V.ready || V.starting || V.failed) return;
    const box = $("#viewer3d");
    if (!box || window.innerHeight === 0 || box.clientWidth === 0) { setTimeout(startViewer, 600); return; }
    if (!hasWebGL()) { V.failed = true; msg("Tu navegador no puede mostrar la vista 3D, pero la descarga 3MF/STL funciona igual."); return; }
    V.starting = true;
    msg("Cargando vista 3D…");
    try {
      const THREE = await loadThree();
      const { OrbitControls } = await import("three/addons/controls/OrbitControls.js");
      const ren = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      ren.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      ren.setSize(box.clientWidth, box.clientHeight, false);
      box.appendChild(ren.domElement);
      const scene = new THREE.Scene();
      scene.add(new THREE.HemisphereLight(0xffffff, 0xb9b6ad, 1.6));
      const d1 = new THREE.DirectionalLight(0xffffff, 1.6); d1.position.set(0.6, 1, 1.2); scene.add(d1);
      const d2 = new THREE.DirectionalLight(0xffffff, 0.5); d2.position.set(-1, 0.3, -0.6); scene.add(d2);
      const cam = new THREE.PerspectiveCamera(32, 1, 1, 5000);
      const ctl = new OrbitControls(cam, ren.domElement);
      ctl.enableDamping = true; ctl.dampingFactor = 0.12; ctl.enablePan = false;
      ctl.addEventListener("change", requestFrame);
      const group = new THREE.Group(); scene.add(group);
      V.THREE = THREE; V.ren = ren; V.scene = scene; V.cam = cam; V.ctl = ctl; V.group = group;
      V.mats = [
        new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, metalness: 0 }),
        new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 0.5, metalness: 0 })
      ];
      new ResizeObserver(resize).observe(box);
      resize();
      V.ready = true; V.starting = false;
      rebuild();
    } catch (e) {
      console.warn("[viewer]", e);
      V.starting = false; V.failed = true;
      msg("No se pudo cargar la vista 3D. Las descargas siguen funcionando.");
    }
  }

  function resize() {
    const box = $("#viewer3d");
    if (!V.ren || !box.clientWidth) return;
    V.ren.setSize(box.clientWidth, box.clientHeight, false);
    V.cam.aspect = box.clientWidth / box.clientHeight;
    V.cam.updateProjectionMatrix();
    requestFrame();
  }

  let rafId = 0, damping = 0;
  function requestFrame() {
    if (rafId) return;
    rafId = requestAnimationFrame(() => {
      rafId = 0;
      if (!V.ready || document.hidden) return;
      const moved = V.ctl.update();
      V.ren.render(V.scene, V.cam);
      if (moved || damping-- > 0) requestFrame();
    });
  }

  function stateKey(st) {
    return JSON.stringify([APP().payload(), st.style, st.silhouette ? st.silhouette.length + st.silhouette.slice(-40) : "", st.format, st.text, st.labelEmoji, st.size, st.relief]);
  }

  let rebuildTimer = 0;
  function scheduleRebuild() { clearTimeout(rebuildTimer); rebuildTimer = setTimeout(rebuild, 180); }

  async function rebuild() {
    const app = APP();
    if (!app) return;
    const st = app.state();
    updateColors(st);
    if (!V.ready) return;                // el motor 3D solo se carga cuando la vista es visible
    if (!app.payload()) { V.model = null; V.modelKey = ""; setDims(null); clearGroup(); requestFrame(); return; }
    const key = stateKey(st);
    const gen = ++V.gen;
    let model;
    try { model = await buildModel(app); } catch (e) { if (gen === V.gen) console.warn("[3d]", e); return; }
    if (gen !== V.gen) return;           // llegó un cambio más nuevo: descartar
    V.model = model; V.modelKey = key;
    setDims(model);
    if (!V.ready) return;
    const T = V.THREE;
    clearGroup();
    [model.base, model.relief].forEach((arr, i) => {
      const g = new T.BufferGeometry();
      g.setAttribute("position", new T.BufferAttribute(arr, 3));
      g.computeVertexNormals();
      V.group.add(new T.Mesh(g, V.mats[i]));
    });
    // Orientación: soporte de pie sobre la mesa; llavero/placa de frente.
    V.group.rotation.set(model.format === "soporte" ? -Math.PI / 2 : 0, 0, 0);
    V.group.position.set(0, 0, 0);
    V.group.updateMatrixWorld(true);
    const box = new T.Box3().setFromObject(V.group);
    const c = box.getCenter(new T.Vector3());
    V.group.position.sub(c);
    msg("");
    if (V.lastFormat !== model.format) {
      V.lastFormat = model.format;
      const r = box.getSize(new T.Vector3()).length() / 2;
      const dist = r / Math.sin((V.cam.fov * Math.PI) / 360) * 1.05;
      const dir = model.format === "soporte" ? new T.Vector3(0.55, 0.32, 1) : new T.Vector3(0.28, -0.22, 1);
      V.cam.position.copy(dir.normalize().multiplyScalar(dist));
      V.cam.near = dist / 50; V.cam.far = dist * 10; V.cam.updateProjectionMatrix();
      V.ctl.target.set(0, 0, 0);
      V.ctl.minDistance = dist * 0.4; V.ctl.maxDistance = dist * 3;
    }
    damping = 2;
    requestFrame();
  }

  function clearGroup() {
    while (V.group.children.length) { const o = V.group.children.pop(); o.geometry.dispose(); }
  }
  function updateColors(st) {
    if (!V.mats) return;
    V.mats[0].color.set(st.base); V.mats[1].color.set(st.code);
    requestFrame();
  }
  function setDims(model) {
    const el = $("#dims");
    if (!el) return;
    if (!model) { el.textContent = ""; return; }
    const s = model.size.map(v => Math.round(v));
    el.textContent = s[0] + " × " + s[1] + " × " + s[2] + " mm";
  }

  // ------------------------------------------------------------------ downloads
  async function currentModel() {
    const app = APP(), st = app.state();
    if (V.model && V.modelKey === stateKey(st)) return V.model;
    return buildModel(app);
  }

  async function download(kind) {
    const app = APP();
    if (!app || !app.payload()) return;
    const btn = kind === "3mf" ? $("#dl-3mf") : $("#dl-stl");
    btn.disabled = true;
    app.status("Generando el archivo 3D…");
    try {
      if (!window.JSZip) await loadScript("lib/vendor/jszip.min.js?v=20261201");
      const model = await currentModel();
      const st = app.state();
      const blob = kind === "3mf" ? await make3MF(model, st) : await makeSTLZip(model);
      const name = app.fileBase() + "-" + model.format + (kind === "3mf" ? ".3mf" : "-stl.zip");
      if (!(await app.saveBlob(blob, name))) { app.status("Descarga cancelada."); return; }
      app.status("✅ " + (kind === "3mf" ? "3MF" : "STL") + " descargado (" + app.kb(blob.size) + "). Ábrelo en Bambu Studio, PrusaSlicer, OrcaSlicer o Cura.");
    } catch (e) {
      console.warn("[download]", e);
      app.status("No se pudo generar el archivo 3D. Recarga la página e inténtalo de nuevo.");
    } finally { btn.disabled = false; }
  }

  function loadScript(src) {
    return new Promise((res, rej) => { const s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
  }

  // ------------------------------------------------------------------ boot
  function boot() {
    const app = APP();
    if (!app) { setTimeout(boot, 50); return; }
    app.onChange(() => scheduleRebuild());
    $("#dl-3mf").addEventListener("click", () => download("3mf"));
    $("#dl-stl").addEventListener("click", () => download("stl"));

    const box = $("#viewer3d");
    if ("IntersectionObserver" in window) {
      new IntersectionObserver((es) => {
        V.visible = es.some(e => e.isIntersecting);
        if (V.visible) { startViewer(); requestFrame(); }
      }, { rootMargin: "200px" }).observe(box);
    } else startViewer();
    // Pestaña en segundo plano: sin tamaño → reintentar al mostrarse.
    const nearView = () => { const r = box.getBoundingClientRect(); return window.innerHeight > 0 && r.top < window.innerHeight + 200 && r.bottom > -200; };
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) return;
      if (V.visible || nearView()) { V.visible = true; startViewer(); requestFrame(); }
    });
  }

  window.__QR3D__ = {
    buildModel: () => buildModel(APP()),
    make3MF: (m) => make3MF(m, APP().state()),
    makeSTLZip: makeSTLZip,
    viewer: V
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
