/* Tezcatl · puente con Cimarrón. Cimarrón corre dentro de un iframe del MISMO origen (Tezcatl lo reenvía),
   así Tezcatl puede tocar sus botones y leer qué suena sin modificar ese proyecto.
   La cocina NO muestra el reproductor de Cimarrón: dibuja el suyo propio con lo que lee aquí, y solo enseña
   el iframe (modo «completo») cuando Cimarrón abre un diálogo (multisala, video) o se pide la biblioteca. */
(function () {
  function segundos(t) {
    var m = /^(-)?(\d+):(\d{2})(?::(\d{2}))?$/.exec(String(t || '').trim());
    if (!m) return NaN;
    var v = m[4] !== undefined ? (+m[2]) * 3600 + (+m[3]) * 60 + (+m[4]) : (+m[2]) * 60 + (+m[3]);
    return m[1] ? -v : v;
  }
  function Puente(iframe) { this.iframe = iframe; this._pos = { texto: '', seg: NaN, en: 0 }; }
  Puente.prototype.doc = function () { try { return this.iframe.contentDocument; } catch (e) { return null; } };
  Puente.prototype.win = function () { try { return this.iframe.contentWindow; } catch (e) { return null; } };
  Puente.prototype.el = function (id) { var d = this.doc(); return d ? d.getElementById(id) : null; };
  Puente.prototype.listo = function () { var w = this.win(); return !!(w && w.personalMusicPlayer); };
  Puente.prototype.modo = function (m) {
    var d = this.doc();
    if (!d || !d.documentElement) return;
    if (!d.getElementById('tz-estilo')) {
      var l = d.createElement('link'); l.id = 'tz-estilo'; l.rel = 'stylesheet'; l.href = '/t/cimarron-tezcatl.css?v=4';
      (d.head || d.documentElement).appendChild(l);
    }
    d.documentElement.classList.remove('tz-compacto', 'tz-completo');
    if (m) d.documentElement.classList.add('tz-' + m);
  };
  // Toca un botón (o casilla) de Cimarrón por su id. Devuelve false si no existe o está desactivado.
  Puente.prototype.tocar = function (id) {
    var b = this.el(id);
    if (!b || b.disabled) return false;
    b.click();
    return true;
  };
  Puente.prototype.sonando = function () {
    var p = this.el('npPlayer');
    if (p && p.classList.contains('is-playing')) return true;
    var a = this.el('ndAudio');
    return !!(a && !a.paused && !a.ended && a.currentTime > 0);
  };
  Puente.prototype.pausaOPlay = function () { return this.tocar(this.sonando() ? 'npPause' : 'npPlay'); };
  Puente.prototype.dj = function () {
    // El DJ de Cimarrón elige la música: arranca la mezcla al azar del catálogo y sigue solo.
    var w = this.win();
    try { if (w && w.personalMusicPlayer && w.personalMusicPlayer.playRandom) { w.personalMusicPlayer.playRandom(); return true; } } catch (e) {}
    return false;
  };
  // Diálogo de Cimarrón que Tezcatl deja ver. Solo cuentan los de la lista `permitidos` (ids) que el
  // usuario pidió con un control (multisala, video…). Cualquier otro diálogo que Cimarrón abra por su
  // cuenta queda oculto y no toma la pantalla (antes dejaba un fondo vacío con «Volver a la cocina»).
  // Devuelve el id del diálogo visible, o '' si no hay ninguno.
  Puente.prototype.dialogoVisible = function (permitidos) {
    var d = this.doc();
    if (!d) return '';
    var visto = '';
    Array.prototype.forEach.call(d.querySelectorAll('dialog'), function (x) {
      var ok = !visto && x.open && !x.classList.contains('cabina-espejo') && (permitidos || []).indexOf(x.id) >= 0;
      if (ok) { var r = x.getBoundingClientRect(); ok = r.width > 40 && r.height > 40; }
      if (ok) { visto = x.id; x.setAttribute('data-tz-ver', ''); } else x.removeAttribute('data-tz-ver');
    });
    return visto;
  };
  // ¿La multisala de Cimarrón está pidiendo «Habilitar audio» para unirse a una sala? Ahí sí hace falta un toque.
  Puente.prototype.pideHabilitarAudio = function () {
    var b = this.el('mrAccept');
    return !!(b && !b.hidden);
  };
  Puente.prototype.cerrarDialogos = function () {
    var d = this.doc();
    if (!d) return;
    Array.prototype.forEach.call(d.querySelectorAll('dialog[open]:not(.cabina-espejo)'), function (x) { try { x.close(); } catch (e) {} });
  };
  // Estado de la multisala (GET /api/multiroom/state de Cimarrón, por el mismo origen) visto desde este equipo.
  Puente.prototype.sala = function () {
    var w = this.win(), yo = '';
    try { yo = w && w.personalMusicMultiroom ? w.personalMusicMultiroom.deviceId : ''; if (typeof yo === 'function') yo = yo(); } catch (e) {}
    return fetch('/api/multiroom/state', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (d) {
      var room = d.room || {}, equipos = d.devices || [];
      var lider = equipos.filter(function (x) { return x.deviceId === room.leaderId; })[0];
      return {
        activa: !!room.active,
        incluyeme: !!(yo && (room.participants || []).indexOf(yo) >= 0),
        soyLider: !!(yo && room.leaderId === yo),
        lider: lider ? (lider.customName || lider.name || 'otro equipo') : 'otro equipo'
      };
    });
  };
  // Estado para dibujar el reproductor propio. El tiempo se interpola cada segundo: cuando la música suena
  // en otro equipo, Cimarrón solo actualiza el contador al recibir la sala (cada ~3 s).
  Puente.prototype.estado = function () {
    var t = this.el('ndNowTitle'), a = this.el('ndNowArtist'), art = this.el('npArtwork');
    var el = this.el('npElapsed'), du = this.el('npDuration'), audio = this.el('ndAudio');
    var sonando = this.sonando(), local = !!(audio && !audio.paused && audio.currentTime > 0);
    var pos = NaN, total = NaN;
    if (local) { pos = audio.currentTime; total = audio.duration; }
    else if (el) {
      var texto = el.textContent;
      if (texto !== this._pos.texto) this._pos = { texto: texto, seg: segundos(texto), en: Date.now() };
      pos = this._pos.seg + (sonando ? Math.min(4, (Date.now() - this._pos.en) / 1000) : 0);
      var resta = segundos(du && du.textContent);
      if (isFinite(resta)) total = resta < 0 ? this._pos.seg - resta : resta;
    }
    var lineas = [], actual = -1, mensaje = '';
    var caja = this.el('npLyrics');
    if (caja) {
      var filas = caja.querySelectorAll('.np-lyric-line');
      if (filas.length) {
        Array.prototype.forEach.call(filas, function (f, i) { lineas.push(f.textContent); if (f.classList.contains('is-current')) actual = i; });
      } else mensaje = caja.textContent.trim();
    }
    var titulo = t ? t.textContent.trim() : '';
    if (/^Nada reproduci/.test(titulo)) titulo = '';
    var mr = this.el('npMultiroom');
    var aqui = this.el('npPlayHere');
    return {
      titulo: titulo, artista: titulo && a ? a.textContent.trim() : '',
      caratula: art && !art.hidden && art.src ? art.src : '',
      sonando: sonando, local: local, posicion: pos, duracion: total,
      lineas: lineas, actual: actual, mensajeLetra: mensaje,
      multisala: !!(mr && mr.getAttribute('aria-pressed') === 'true'),
      aquiDisponible: !!(aqui && !aqui.disabled), aquiActivo: !!(aqui && aqui.checked),
      favorita: (function (s) { return !!(s && s.getAttribute('aria-pressed') === 'true'); })(this.el('npStar')),
      excluida: (function (s) { return !!(s && s.getAttribute('aria-pressed') === 'true'); })(this.el('npTaste')),
      conectado: (function (w) { try { return !!(w && w.personalMusicPlayer && w.personalMusicPlayer.isConnected()); } catch (e) { return false; } })(this.win())
    };
  };
  window.TezcatlCimarron = function (iframe) { return new Puente(iframe); };
  window.TezcatlCimarron.segundos = segundos;
})();
