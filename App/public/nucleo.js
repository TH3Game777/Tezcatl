/* Tezcatl · núcleo común: reloj, avisos de Alfred en viñetas, modo de bajo consumo y control remoto (flechas).
   Uso: Tezcatl.iniciar({ pantalla: 'cocina', vinetas: elemento, reposo: true, alNucleo: fn(datos) }) */
(function () {
  var ZONA = 'America/Bogota';
  var estado = { pantalla: '', datos: null, ultimoToque: Date.now(), reposoMin: 3, reposoActivo: false, opciones: {} };

  function $(sel, raiz) { return (raiz || document).querySelector(sel); }
  function $$(sel, raiz) { return Array.prototype.slice.call((raiz || document).querySelectorAll(sel)); }
  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function pedir(url, opciones) {
    opciones = opciones || {};
    var init = { method: opciones.method || 'GET', headers: {} };
    if (opciones.cuerpo !== undefined) { init.method = opciones.method || 'POST'; init.headers['Content-Type'] = 'application/json'; init.body = JSON.stringify(opciones.cuerpo); }
    var control = opciones.timeoutMs && typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer;
    if (control) { init.signal = control.signal; timer = setTimeout(function () { control.abort(); }, opciones.timeoutMs); }
    var solicitud = fetch(url, init).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.error || ('Error ' + r.status)); return j; });
    });
    if (!control) return solicitud;
    return solicitud.then(function (datos) {
      if (control.signal.aborted) throw new Error('La consulta tardó demasiado. Intenta de nuevo.');
      return datos;
    }, function (error) {
      if (control.signal.aborted) throw new Error('La consulta tardó demasiado. Intenta de nuevo.');
      throw error;
    }).finally(function () { clearTimeout(timer); });
  }

  // ------------------------------------------------------------ reloj (todas las pantallas)
  var desfase = 0; // diferencia con el reloj del PC, para que todas las pantallas marquen lo mismo
  function hora(d, seg) { return d.toLocaleTimeString('es-CO', { timeZone: ZONA, hour: 'numeric', minute: '2-digit', second: seg ? '2-digit' : undefined, hour12: true }).replace(/\s?a\.\s?m\./, ' a. m.').replace(/\s?p\.\s?m\./, ' p. m.'); }
  function fecha(d) { return d.toLocaleDateString('es-CO', { timeZone: ZONA, weekday: 'long', day: 'numeric', month: 'long' }); }
  function tic() {
    var d = new Date(Date.now() + desfase);
    $$('[data-reloj]').forEach(function (el) { el.textContent = hora(d, el.hasAttribute('data-segundos')); });
    $$('[data-fecha]').forEach(function (el) { el.textContent = fecha(d); });
  }

  // ------------------------------------------------------------ viñetas de Alfred
  function vineta(a) {
    var acciones = a.tipo === 'solicitud'
      ? a.opciones.map(function (o, i) { return '<button data-foco data-respuesta="' + esc(o) + '" class="' + (i === 0 ? 'primario' : '') + '">' + esc(o) + '</button>'; }).join('')
      : '<button data-foco data-visto class="primario">Entendido</button>';
    var quien = { solicitud: 'Alfred pregunta', recordatorio: 'Alfred le recuerda', sugerencia: 'Alfred sugiere', aviso: 'Alfred' }[a.tipo] || 'Alfred';
    return '<article class="vineta tipo-' + esc(a.tipo) + '" data-aviso="' + esc(a.id) + '">' + TezcatlAlfred.retrato(a.gesto) +
      '<div class="globo"><span class="quien">' + quien + '</span>' + esc(a.texto) + (a.id ? '<div class="acciones">' + acciones + '</div>' : '') + '</div></article>';
  }
  function notaComoAviso(n) {
    return { id: '', tipo: 'aviso', texto: n.texto, gesto: n.tono === 'alerta' || n.tono === 'aviso' ? 'advierte' : n.tono === 'bien' ? 'celebra' : 'saluda' };
  }
  function pintarVinetas() {
    var caja = estado.opciones.vinetas;
    if (!caja || !estado.datos) return;
    var d = estado.datos;
    var lista = d.avisos.slice();
    var max = estado.opciones.maxVinetas || 3;
    // Si no hay avisos, Alfred comenta algo del parte del día (rotando cada vez).
    if (!lista.length && d.alfred.notas.length) {
      var i = Math.floor(Date.now() / 60000 / 2) % d.alfred.notas.length;
      lista.push(notaComoAviso(d.alfred.notas[i]));
    }
    if (!lista.length) lista.push({ id: '', tipo: 'aviso', gesto: 'saluda', texto: d.alfred.conectado ? 'Todo en orden por aquí, señor.' : 'No logro hablar con el resto de la casa; sigo atento.' });
    var html = lista.slice(0, max).map(vineta).join('');
    if (caja.getAttribute('data-html') !== html) { caja.innerHTML = html; caja.setAttribute('data-html', html); }
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-visto],[data-respuesta]');
    if (!b) return;
    var art = b.closest('[data-aviso]');
    var id = art && art.getAttribute('data-aviso');
    if (!id) return;
    var cuerpo = { pantalla: estado.pantalla };
    var url = '/t/api/avisos/' + id + '/visto';
    if (b.hasAttribute('data-respuesta')) { url = '/t/api/avisos/' + id + '/respuesta'; cuerpo.respuesta = b.getAttribute('data-respuesta'); }
    art.style.opacity = '.4';
    pedir(url, { cuerpo: cuerpo }).then(actualizar).catch(function () { art.style.opacity = ''; });
  });

  // ------------------------------------------------------------ datos del núcleo
  var consultaNucleo = null;
  function avisarSinConexion() {
    if ($('.aviso-red')) return;
    var aviso = document.createElement('div');
    aviso.className = 'aviso-red';
    aviso.textContent = 'Sin conexión con el PC; reintentando…';
    document.body.appendChild(aviso);
  }
  function actualizar() {
    if (consultaNucleo) return consultaNucleo;
    consultaNucleo = pedir('/t/api/nucleo?pantalla=' + encodeURIComponent(estado.pantalla), { timeoutMs: 10000 }).then(function (d) {
      if (!d.ahora || !Array.isArray(d.avisos) || !d.alfred) return avisarSinConexion();
      desfase = Date.parse(d.ahora) - Date.now();
      estado.datos = d;
      if (d.coleccionVideo) $$('[data-coleccion-video]').forEach(function (el) {
        if (el.textContent !== d.coleccionVideo) el.textContent = d.coleccionVideo;
      });
      if (d.bajoConsumoMinutos) estado.reposoMin = estado.opciones.reposoMinutos || d.bajoConsumoMinutos;
      var r = $('.aviso-red');
      if (r) {
        r.remove();
        if (estado.opciones.alReconectar) estado.opciones.alReconectar();
      }
      pintarVinetas();
      pintarReposo();
      if (estado.opciones.alNucleo) estado.opciones.alNucleo(d);
      // Un aviso nuevo despierta la pantalla.
      if (d.avisos.length && estado.reposoActivo && d.avisos.some(function (a) { return !estado.vistos[a.id]; })) despertar();
      d.avisos.forEach(function (a) { estado.vistos[a.id] = 1; });
      return d;
    }, avisarSinConexion).catch(function (error) {
      console.error('Error al actualizar la pantalla de Tezcatl:', error);
    }).finally(function () { consultaNucleo = null; });
    return consultaNucleo;
  }
  estado.vistos = {};

  // ------------------------------------------------------------ bajo consumo (pantalla negra con información)
  function pintarReposo() {
    var capa = $('.reposo-capa');
    if (!capa || !estado.datos) return;
    var d = estado.datos, linea = '';
    if (d.avisos.length) linea = '<span class="punto"></span>' + esc(d.avisos[0].texto);
    else {
      var ahora = hora(new Date(Date.now() + desfase)).slice(0, 5);
      var sig = (d.alfred.agendaHoy || []).filter(function (e) { return e.hora && e.hora >= ahora; })[0];
      if (sig) linea = esc(sig.hora + ' · ' + sig.titulo);
    }
    $('.linea', capa).innerHTML = linea;
  }
  function despertar() {
    estado.ultimoToque = Date.now();
    if (estado.reposoActivo) { estado.reposoActivo = false; document.body.classList.remove('reposo'); if (estado.opciones.alDespertar) estado.opciones.alDespertar(); }
  }
  function revisarReposo() {
    if (!estado.opciones.reposo || estado.reposoActivo || document.body.hasAttribute('data-sin-reposo')) return;
    if (Date.now() - estado.ultimoToque > estado.reposoMin * 60000) {
      estado.reposoActivo = true; document.body.classList.add('reposo');
      if (estado.opciones.alDormir) estado.opciones.alDormir();
    }
  }

  // ------------------------------------------------------------ control remoto: flechas mueven el foco por la pantalla
  function enfocables() {
    return $$('[data-foco]').filter(function (el) { return el.offsetParent !== null && !el.disabled; });
  }
  function mover(dir) {
    var lista = enfocables();
    if (!lista.length) return;
    var actual = document.activeElement;
    if (lista.indexOf(actual) < 0) { lista[0].focus(); return; }
    var a = actual.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2, mejor = null, mejorD = 1e9;
    lista.forEach(function (el) {
      if (el === actual) return;
      var b = el.getBoundingClientRect(), bx = b.left + b.width / 2, by = b.top + b.height / 2, dx = bx - ax, dy = by - ay;
      var ok = dir === 'izq' ? dx < -4 : dir === 'der' ? dx > 4 : dir === 'arr' ? dy < -4 : dy > 4;
      if (!ok) return;
      var d = (dir === 'izq' || dir === 'der') ? Math.abs(dx) + Math.abs(dy) * 2.5 : Math.abs(dy) + Math.abs(dx) * 2.5;
      if (d < mejorD) { mejorD = d; mejor = el; }
    });
    if (mejor) { mejor.focus(); if (mejor.scrollIntoView) mejor.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
  }
  document.addEventListener('keydown', function (e) {
    var dormida = estado.reposoActivo;
    despertar();
    if (dormida) { e.preventDefault(); return; }
    var k = e.key;
    var dir = { ArrowLeft: 'izq', ArrowRight: 'der', ArrowUp: 'arr', ArrowDown: 'aba' }[k];
    if (dir && estado.opciones.flechas !== false) {
      var t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'SELECT')) return;
      e.preventDefault(); mover(dir); return;
    }
    if ((k === 'Enter' || k === ' ') && document.activeElement && document.activeElement.hasAttribute('data-foco') && document.activeElement.tagName !== 'BUTTON') {
      e.preventDefault(); document.activeElement.click();
    }
    if ((k === 'Backspace' || k === 'Escape' || k === 'GoBack' || k === 'BrowserBack') && estado.opciones.alVolver) {
      if (estado.opciones.alVolver() !== false) e.preventDefault();
    }
  });
  ['pointerdown', 'touchstart', 'mousemove', 'wheel'].forEach(function (ev) {
    document.addEventListener(ev, function (e) {
      if (estado.reposoActivo && ev !== 'mousemove') { e.preventDefault(); e.stopPropagation(); }
      despertar();
    }, { capture: true, passive: false });
  });

  // ------------------------------------------------------------ arranque
  function iniciar(opciones) {
    estado.opciones = opciones || {};
    estado.pantalla = estado.opciones.pantalla || '';
    if (estado.opciones.reposoMinutos) estado.reposoMin = estado.opciones.reposoMinutos;
    if (estado.opciones.reposo && !$('.reposo-capa')) {
      var capa = document.createElement('div');
      capa.className = 'reposo-capa';
      capa.innerHTML = '<div class="reloj" data-reloj></div><div class="fecha" data-fecha style="font-size:3vh;margin-top:1vh"></div><div class="linea"></div>';
      document.body.appendChild(capa);
    }
    tic(); setInterval(tic, 1000);
    actualizar(); setInterval(actualizar, estado.opciones.cadaSegundos ? estado.opciones.cadaSegundos * 1000 : 20000);
    window.addEventListener('online', actualizar);
    window.addEventListener('pageshow', function (e) { if (e.persisted) actualizar(); });
    document.addEventListener('visibilitychange', function () { if (!document.hidden) actualizar(); });
    setInterval(revisarReposo, 10000);
    // Mantener la pantalla encendida donde el navegador lo permita (Echo Show y TV la manejan por su cuenta).
    if (estado.opciones.despierta && navigator.wakeLock) {
      var pedirLock = function () { navigator.wakeLock.request('screen').catch(function () {}); };
      pedirLock(); document.addEventListener('visibilitychange', function () { if (!document.hidden) pedirLock(); });
    }
    nombrarCimarron();
    setTimeout(function () { var p = enfocables()[0]; if (p && estado.opciones.flechas !== false && estado.opciones.enfocar !== false) p.focus(); }, 600);
  }

  // ------------------------------------------------------------ nombre de esta pantalla en la multisala de Cimarrón
  // Cimarrón corre aquí en un iframe del mismo origen; sin nombre propio se anunciaba como «Mi equipo».
  // Le pone a ese equipo el nombre de la pantalla, una sola vez y solo si nadie le puso nombre a mano.
  var NOMBRES_CIMARRON = { comedor: 'TVComedor', cocina: 'Cocina', sala: 'TVSala', tvsnes: 'TVSnes', tvviejo: 'TVViejo', tvhabitacion: 'TVHabitacion' };
  function nombrarCimarron() {
    var nombre = NOMBRES_CIMARRON[estado.pantalla];
    if (!nombre) return;
    var hecho = false, ocupado = false;
    function intento() {
      if (hecho || ocupado || !document.querySelector('iframe[src^="/app/"]')) return;
      var yo = '';
      try { yo = localStorage.getItem('personalMusicMultiroomDeviceV1') || ''; } catch (e) {}
      if (!yo) return;
      ocupado = true;
      fetch('/api/multiroom/state', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (d) {
        var equipos = d.devices || [], mio = equipos.filter(function (x) { return x.deviceId === yo; })[0];
        if (!mio) return; // todavía no se anunció; se reintenta
        if (mio.customName) { hecho = true; return; } // ya tiene nombre puesto a mano: se respeta
        var repetido = equipos.some(function (x) { return x.deviceId !== yo && String(x.customName || x.name || '').toLowerCase() === nombre.toLowerCase(); });
        var final = repetido ? nombre + ' (Tezcatl)' : nombre;
        return fetch('/api/multiroom/rename', { method: 'POST', headers: { 'Content-Type': 'application/json' }, cache: 'no-store',
          body: JSON.stringify({ deviceId: yo, targetId: yo, name: final }) }).then(function (r) { if (r.ok) hecho = true; });
      }).catch(function () {}).then(function () { ocupado = false; });
    }
    setTimeout(intento, 4000); setInterval(intento, 15000);
  }

  window.Tezcatl = { iniciar: iniciar, pedir: pedir, actualizar: actualizar, esc: esc, $: $, $$: $$, hora: hora, despertar: despertar,
    datos: function () { return estado.datos; }, mover: mover };
})();
