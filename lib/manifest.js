(function () {
  "use strict";
  window.__BRAND__ = {
    name: "QRelieve",
    tagline: "Código QR para imprimir en 3D",
    styles: {
      clasico:    { dots: "square",         corners: "square",        cornerDot: "square" },
      redondeado: { dots: "rounded",        corners: "extra-rounded", cornerDot: "dot" },
      puntos:     { dots: "dots",           corners: "dot",           cornerDot: "dot" },
      elegante:   { dots: "classy-rounded", corners: "extra-rounded", cornerDot: "square" }
    },
    // Colores típicos de filamento PLA
    filaments: [
      { name: "Blanco",   hex: "#f4f4f0" },
      { name: "Negro",    hex: "#1d1d1f" },
      { name: "Gris",     hex: "#8a8d91" },
      { name: "Beige",    hex: "#dccbaa" },
      { name: "Rojo",     hex: "#c8102e" },
      { name: "Naranja",  hex: "#f26b1d" },
      { name: "Amarillo", hex: "#f2c200" },
      { name: "Verde",    hex: "#2e7d32" },
      { name: "Azul",     hex: "#1f4fa8" },
      { name: "Morado",   hex: "#6b3fa0" },
      { name: "Rosa",     hex: "#e85a9c" },
      { name: "Marrón",   hex: "#7a4e2d" }
    ],
    centerEmojis: ["🍕", "🍔", "☕", "🍷", "🍺", "🍽️", "⭐", "❤️", "📶", "📷", "🎉", "🏨"],
    kinds: {
      web:       { hint: "Pega cualquier enlace: tu web, tu tienda, tu menú en PDF…", placeholder: "https://www.tu-web.com", text: "" },
      carta:     { hint: "Pega el enlace de tu menú digital o de tu PDF (Google Drive, tu web…).", placeholder: "https://www.tu-restaurante.com/menu", text: "Escanea el menú" },
      resenas:   { hint: "En tu Perfil de Negocio de Google toca “Pedir reseñas” y copia el enlace (g.page/r/…).", placeholder: "https://g.page/r/tu-codigo/review", text: "¡Déjanos tu reseña!" },
      instagram: { hint: "Escribe tu @usuario o pega el enlace de tu perfil.", placeholder: "@tu_usuario", text: "Síguenos" },
      wifi:      { hint: "", placeholder: "", text: "WiFi gratis" }
    },
    formats: {
      soporte: { min: 45, max: 120, def: 75 },
      llavero: { min: 25, max: 60,  def: 46 },
      placa:   { min: 45, max: 150, def: 90 }
    }
  };
})();
