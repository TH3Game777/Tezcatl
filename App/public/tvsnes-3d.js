/* Tezcatl · TV Snes: visor 3D de la caja de un juego, manejado con el control remoto.
   Adaptado (solo lectura, sin cambiarlo) del visor de la Vitrina de SNES Manager (vitrina.js):
   la caja gira sobre su eje vertical con perspectiva, dibujada en franjas sobre un canvas.
   ← → giran · OK gira solo / se detiene · ↑ abre o cierra la caja (DVD/Blu-ray) · ↓ o Atrás vuelve. */
(function () {
  var AURORA_LOMO = { de: 0.4744, a: 0.5256 }; // el lomo real dentro de la carátula completa de Aurora
  var COLORES = { 'Xbox 360': '#3fae49', 'Xbox': '#1f3d24', 'PS3': '#1d1d1d', 'PS4': '#1d1d1d', 'PS2': '#1d1d1d', 'Nintendo Wii': '#f2f2f2', 'Nintendo Wii U': '#1f8fd1', 'GameCube': '#1d1d1d' };

  function snes(u) { // toda imagen pasa por Tezcatl (mismo origen) para que el canvas no quede bloqueado
    if (!u) return '';
    if (/^https:\/\/images\.igdb\.com\//.test(u)) return '/snes/api/image-proxy?url=' + encodeURIComponent(u);
    if (u.indexOf('/api/') === 0) return '/snes' + u;
    return u;
  }
  function tipoCaja(g) {
    if (g.caja) return g.caja;
    if (['PS3', 'PS4', 'Nintendo Wii U'].indexOf(g.consola) >= 0) return 'bluray';
    if (['Family', 'NES', 'SNES', 'Nintendo 64', 'Game Boy Advance'].indexOf(g.consola) >= 0) return 'cartucho';
    return 'dvd';
  }
  function colorCaja(g) { return g.colorCaja || COLORES[g.consola] || '#1d1d1d'; }
  function medidas(g) { // mm: ancho del frente, alto y fondo (plantillas del estudio de SNES Manager)
    var t = tipoCaja(g);
    if (t === 'cartucho') return { SNES: { w: 128, h: 88, d: 20 }, 'Nintendo 64': { w: 116, h: 76, d: 19 }, NES: { w: 120, h: 133, d: 18 } }[g.consola] || { w: 110, h: 80, d: 18 };
    if (t === 'carton') return g.consola === 'Nintendo 64' ? { w: 180, h: 128, d: 38 } : { w: 180, h: 133, d: 35 };
    if (t === 'bluray') return { w: 129.5, h: 150, d: 14 };
    if (t === 'dvd' || t === 'steelbook' || t === 'slipcover') return { w: 129.5, h: 183, d: 14 };
    return { w: 135, h: 190, d: 14 };
  }
  function frenteMini(g) { var e = g.escaneos || {}; return snes(e.front || e.media || g.portadaAurora || g.frenteAurora || g.portada || ''); }
  function frenteGrande(g) { var e = g.escaneos || {}; return snes(e.front || e.media || g.frenteAurora || (g.portada || '').replace('/t_cover_big/', '/t_1080p/') || ''); }
  function lomo(g) { var e = g.escaneos || {}; return snes(e.spine || g.lomoAurora || ''); }

  function textura(url) {
    return new Promise(function (ok) {
      if (!url) return ok(null);
      var img = new Image();
      img.onload = function () { ok(img); }; img.onerror = function () { ok(null); };
      img.src = url;
    });
  }
  function contraste(hex) { var n = parseInt((hex || '#222222').slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255; return r * 0.3 + g * 0.59 + b * 0.11 > 150 ? '#1a1a1a' : '#ffffff'; }
  function sombra(hex, amt) { var n = parseInt((hex || '#222222').slice(1), 16), c = function (v) { return Math.max(0, Math.min(255, v + amt)); }; return 'rgb(' + c(n >> 16) + ',' + c((n >> 8) & 255) + ',' + c(n & 255) + ')'; }
  function lomoGenerado(g, m) {
    var c = document.createElement('canvas'), H = 900, W = Math.max(40, Math.round(H * m.d / m.h));
    c.width = W; c.height = H; var x = c.getContext('2d'), bg = colorCaja(g);
    x.fillStyle = bg; x.fillRect(0, 0, W, H);
    x.save(); x.translate(W / 2, H / 2); x.rotate(Math.PI / 2);
    x.fillStyle = contraste(bg); x.font = '800 ' + Math.round(W * 0.42) + 'px Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText(g.lomoTexto || g.titulo, 0, 0, H * 0.9); x.restore();
    return c;
  }
  function cubrir(ctx, img, x, y, w, h) { var iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height, s = Math.max(w / iw, h / ih); ctx.drawImage(img, x + (w - iw * s) / 2, y + (h - ih * s) / 2, iw * s, ih * s); }

  // Interior de la caja abierta: cara interior teñida del color del plástico y el disco en su bandeja.
  function interior(g, m, frente) {
    var e = g.escaneos || {};
    return Promise.all([textura(snes(e.interior || g.fondoAurora || '')), textura(snes(e.media || '')), textura(snes(e.manual || ''))]).then(function (r) {
      var fondo = r[0] || frente, disco = r[1], manual = r[2];
      var TW = 520, TH = Math.round(TW * m.h / m.w), color = colorCaja(g);
      var full = document.createElement('canvas'); full.width = TW * 2; full.height = TH; var fc = full.getContext('2d');
      fc.fillStyle = '#ddd'; fc.fillRect(0, 0, TW * 2, TH); if (fondo) cubrir(fc, fondo, 0, 0, TW * 2, TH);
      fc.globalCompositeOperation = 'multiply'; fc.globalAlpha = 0.5; fc.fillStyle = color; fc.fillRect(0, 0, TW * 2, TH);
      fc.globalCompositeOperation = 'source-over'; fc.globalAlpha = 1;
      var mitad = function (x0) { var c = document.createElement('canvas'); c.width = TW; c.height = TH; c.getContext('2d').drawImage(full, x0, 0, TW, TH, 0, 0, TW, TH); return c; };
      var izq = mitad(0), bandeja = mitad(TW), lc = izq.getContext('2d'), tc = bandeja.getContext('2d');
      if (manual) { var mx = TW * 0.08, my = TH * 0.06, mw = TW * 0.82, mh = TH * 0.88; lc.fillStyle = '#fff'; lc.fillRect(mx, my, mw, mh); lc.save(); lc.beginPath(); lc.rect(mx, my, mw, mh); lc.clip(); cubrir(lc, manual, mx, my, mw, mh); lc.restore(); }
      var R = TW * 0.42, cx = TW * 0.52, cy = TH / 2, arte = disco || frente;
      tc.save(); tc.shadowColor = 'rgba(0,0,0,.6)'; tc.shadowBlur = 22; tc.beginPath(); tc.arc(cx, cy, R, 0, Math.PI * 2); tc.fillStyle = '#cfd3d6'; tc.fill(); tc.restore();
      if (arte) { tc.save(); tc.beginPath(); tc.arc(cx, cy, R * 0.98, 0, Math.PI * 2); tc.clip(); cubrir(tc, arte, cx - R, cy - R, R * 2, R * 2); tc.restore(); }
      tc.beginPath(); tc.arc(cx, cy, R * 0.32, 0, Math.PI * 2); tc.fillStyle = 'rgba(210,215,220,.85)'; tc.fill();
      tc.beginPath(); tc.arc(cx, cy, R * 0.17, 0, Math.PI * 2); tc.fillStyle = sombra(color, -40); tc.fill();
      return { izq: izq, bandeja: bandeja };
    });
  }

  var v = { g: null, angulo: -0.5, zoom: 1, gira: true, tex: {}, m: null, raf: 0, abierta: 0, meta: 0, sePuede: false };
  var capa, lienzo, rotulo, ayuda;

  function dibujar(ctx, W, H) {
    var g = v.g, w = v.m.w, h = v.m.h, d = v.m.d, color = colorCaja(g), open = v.abierta, abriendo = open > 0.002 && v.tex.bandeja;
    var fondo = ctx.createLinearGradient(0, 0, 0, H); fondo.addColorStop(0, '#16242d'); fondo.addColorStop(1, '#0a1117');
    ctx.fillStyle = fondo; ctx.fillRect(0, 0, W, H);
    var span = abriendo ? w * (1 + open) + d : Math.sqrt(w * w + d * d), ox = abriendo ? (w / 2) * open : 0;
    var unit = Math.min(W * 0.62 / span, H * 0.58 / h) * v.zoom, F = Math.max(w, h) * 3.2, cx = W / 2, cy = H * 0.44;
    var cos = Math.cos(v.angulo), sin = Math.sin(v.angulo);
    var pr = function (x0, z) { var x = x0 + ox, xr = x * cos + z * sin, zr = -x * sin + z * cos, s = F / (F - zr); return { x: cx + xr * s * unit, s: s, zr: zr }; };
    ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.beginPath(); ctx.ellipse(cx, cy + h * unit / 2 + 12, span * unit * 0.5, 12, 0, 0, Math.PI * 2); ctx.fill();
    var phi = open * Math.PI * 0.94, hx = -w / 2, hz = d / 2, ex = hx + w * Math.cos(phi), ez = hz + w * Math.sin(phi), t = v.tex;
    var caras = abriendo ? [
      { a: [-w / 2, d / 2 - 0.4], b: [w / 2, d / 2 - 0.4], n: [0, 1], tex: t.bandeja },
      { a: [hx, hz], b: [ex, ez], n: [-Math.sin(phi), Math.cos(phi)], tex: t.frente },
      { a: [ex, ez], b: [hx, hz], n: [Math.sin(phi), -Math.cos(phi)], tex: t.izq }
    ] : [
      { a: [-w / 2, d / 2], b: [w / 2, d / 2], n: [0, 1], tex: t.frente },
      { a: [w / 2, -d / 2], b: [-w / 2, -d / 2], n: [0, -1], tex: t.atras },
      { a: [-w / 2, -d / 2], b: [-w / 2, d / 2], n: [-1, 0], tex: t.lomo },
      { a: [w / 2, d / 2], b: [w / 2, -d / 2], n: [1, 0], tex: null, borde: true }
    ];
    if (abriendo) caras.push({ a: [w / 2, -d / 2], b: [-w / 2, -d / 2], n: [0, -1], tex: t.atras }, { a: [-w / 2, -d / 2], b: [-w / 2, d / 2], n: [-1, 0], tex: t.lomo }, { a: [w / 2, d / 2], b: [w / 2, -d / 2], n: [1, 0], tex: null, borde: true });
    caras = caras.map(function (f) { f.nz = -f.n[0] * sin + f.n[1] * cos; f.prof = (pr(f.a[0], f.a[1]).zr + pr(f.b[0], f.b[1]).zr) / 2; return f; })
      .filter(function (f) { return f.nz > 0.001; }).sort(function (a, b) { return a.prof - b.prof; });
    caras.forEach(function (f) {
      var N = 60;
      for (var i = 0; i < N; i++) {
        var t0 = i / N, t1 = (i + 1) / N;
        var p0 = pr(f.a[0] + (f.b[0] - f.a[0]) * t0, f.a[1] + (f.b[1] - f.a[1]) * t0), p1 = pr(f.a[0] + (f.b[0] - f.a[0]) * t1, f.a[1] + (f.b[1] - f.a[1]) * t1);
        var hh = h * unit * (p0.s + p1.s) / 2, x0 = Math.min(p0.x, p1.x), dw = Math.abs(p1.x - p0.x) + 0.6;
        if (f.tex) { var tw = f.tex.naturalWidth || f.tex.width, th = f.tex.naturalHeight || f.tex.height; ctx.drawImage(f.tex, tw * t0, 0, Math.max(1, tw / N), th, x0, cy - hh / 2, dw, hh); }
        else { ctx.fillStyle = f.borde ? sombra(color, -30) : color; ctx.fillRect(x0, cy - hh / 2, dw, hh); }
      }
      var pa = pr(f.a[0], f.a[1]), pb = pr(f.b[0], f.b[1]), l = Math.min(pa.x, pb.x), r = Math.max(pa.x, pb.x);
      var luz = ctx.createLinearGradient(l, 0, r, 0); luz.addColorStop(0, 'rgba(255,255,255,.10)'); luz.addColorStop(0.5, 'rgba(255,255,255,0)'); luz.addColorStop(1, 'rgba(0,0,0,' + (0.35 * (1 - f.nz)).toFixed(2) + ')');
      ctx.fillStyle = luz; ctx.beginPath(); ctx.moveTo(pa.x, cy - h * unit * pa.s / 2); ctx.lineTo(pb.x, cy - h * unit * pb.s / 2); ctx.lineTo(pb.x, cy + h * unit * pb.s / 2); ctx.lineTo(pa.x, cy + h * unit * pa.s / 2); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = color; ctx.globalAlpha = 0.85; ctx.lineWidth = Math.max(2, 3 * unit); ctx.stroke(); ctx.globalAlpha = 1;
    });
  }
  function bucle() {
    if (!v.g) return;
    var W = window.innerWidth, H = window.innerHeight;
    if (lienzo.width !== W || lienzo.height !== H) { lienzo.width = W; lienzo.height = H; }
    if (v.gira) v.angulo += 0.008;
    v.abierta += (v.meta - v.abierta) * 0.07; if (Math.abs(v.meta - v.abierta) < 0.001) v.abierta = v.meta;
    dibujar(lienzo.getContext('2d'), W, H);
    v.raf = requestAnimationFrame(bucle);
  }
  function pintarAyuda() {
    ayuda.innerHTML = '<b>← →</b> girar · <b>OK</b> ' + (v.gira ? 'detener' : 'girar solo') + (v.sePuede ? ' · <b>↑</b> ' + (v.meta ? 'cerrar la caja' : 'abrir la caja') : '') + ' · <b>Atrás</b> volver';
  }
  function abrir(g) {
    if (!capa) { capa = document.getElementById('visor3d'); lienzo = capa.querySelector('canvas'); rotulo = capa.querySelector('.rotulo'); ayuda = capa.querySelector('.ayuda'); }
    var m = medidas(g), tipo = tipoCaja(g);
    v.g = g; v.m = m; v.angulo = -0.5; v.zoom = 1; v.gira = true; v.abierta = 0; v.meta = 0; v.tex = {};
    v.sePuede = ['dvd', 'bluray', 'steelbook', 'slipcover'].indexOf(tipo) >= 0;
    rotulo.innerHTML = '<b></b><small></small>'; rotulo.firstChild.textContent = g.titulo; rotulo.lastChild.textContent = g.consola + (g.ano ? ' · ' + g.ano : '');
    pintarAyuda();
    capa.classList.add('visible'); document.body.classList.add('con-visor');
    var e = g.escaneos || {};
    Promise.all([textura(frenteGrande(g)), textura(snes(e.back || '')), textura(lomo(g)), textura(snes(g.caratulaAurora || ''))]).then(function (r) {
      if (v.g !== g) return;
      var frente = r[0], atras = r[1], lom = r[2], wrap = r[3];
      if (wrap) { // Xbox 360: contraportada | lomo | portada en una sola imagen
        var parte = function (a, b) { var c = document.createElement('canvas'), W = wrap.naturalWidth, H = wrap.naturalHeight, x0 = Math.round(W * a), x1 = Math.round(W * b); c.width = x1 - x0; c.height = H; c.getContext('2d').drawImage(wrap, x0, 0, x1 - x0, H, 0, 0, x1 - x0, H); return c; };
        if (!e.front) frente = parte(AURORA_LOMO.a, 1);
        if (!atras) atras = parte(0, AURORA_LOMO.de);
        if (!lom) lom = parte(AURORA_LOMO.de, AURORA_LOMO.a);
      }
      v.tex = { frente: frente, atras: atras, lomo: lom || lomoGenerado(g, m) };
      if (v.sePuede) interior(g, m, frente).then(function (x) { if (v.g === g) { v.tex.izq = x.izq; v.tex.bandeja = x.bandeja; } });
    });
    cancelAnimationFrame(v.raf); bucle();
  }
  function cerrar() {
    if (!v.g) return false;
    v.g = null; cancelAnimationFrame(v.raf);
    capa.classList.remove('visible'); document.body.classList.remove('con-visor');
    return true;
  }
  // Teclas del control mientras el visor está abierto (antes que la navegación general de Tezcatl).
  window.addEventListener('keydown', function (e) {
    if (!v.g) return;
    var k = e.key, c = e.keyCode;
    if (k === 'ArrowLeft') { v.angulo -= 0.2; v.gira = false; }
    else if (k === 'ArrowRight') { v.angulo += 0.2; v.gira = false; }
    else if (k === 'ArrowUp') { if (v.sePuede) { v.meta = v.meta ? 0 : 1; if (v.meta) { v.gira = false; v.angulo = -0.2; } } }
    else if (k === 'Enter' || k === ' ') { v.gira = !v.gira; }
    else if (k === 'ArrowDown' || k === 'Escape' || k === 'Backspace' || k === 'GoBack' || k === 'BrowserBack' || c === 10009) { cerrar(); if (window.TVSnesAlCerrarVisor) window.TVSnesAlCerrarVisor(); }
    else return;
    pintarAyuda(); e.preventDefault(); e.stopPropagation();
  }, true);
  document.addEventListener('click', function (e) { if (v.g && e.target.closest && e.target.closest('#visor3d')) { cerrar(); if (window.TVSnesAlCerrarVisor) window.TVSnesAlCerrarVisor(); } });

  window.Visor3D = { abrir: abrir, cerrar: cerrar, abierto: function () { return !!v.g; }, tipoCaja: tipoCaja, colorCaja: colorCaja, medidas: medidas, frenteMini: frenteMini, lomo: lomo, snes: snes };
})();
