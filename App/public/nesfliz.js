/* Nesfliz · UI tipo Netflix (identidad de Tezcatl). Una sola sesión de video compartida.
   Vista inicial: filas horizontales de portadas (no se precarga todo de una).
   - Series: portada → temporadas → episodios.
   - Música: Más populares, Más recientes, Artistas y Álbumes.
   - Películas y videos sueltos: portadas que reproducen directo.
   Uso: TezcatlNesfliz.montar(elemento, { pantalla: 'sala' }) */
(function () {
  var $ = Tezcatl.$, pedir = Tezcatl.pedir, esc = Tezcatl.esc;
  var API = '/t/api/nesfliz/';

  function bonito(t) { return String(t || '').replace(/[._]+/g, ' ').replace(/\s+/g, ' ').trim(); }
  // Quita el sufijo técnico de yt-dlp tipo "(1080p_60fps_H264-128kbit_AAC)" para mostrar el título limpio.
  function limpiar(t) { var s = bonito(t); var r = s.replace(/\s*\(\s*\d{2,4}p[^)]*\)?\s*$/i, '').replace(/\s+$/, ''); return r || s; }
  function tono(t) { var h = 0; for (var i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) % 360; return h; }
  function iniciales(t) { return limpiar(t).split(' ').filter(Boolean).slice(0, 2).map(function (p) { return p.charAt(0).toUpperCase(); }).join(''); }

  function montar(raiz, opciones) {
    opciones = opciones || {};
    var pantalla = opciones.pantalla || '';
    var enCapa = window.parent && window.parent !== window;
    var st = { bibliotecas: [], tab: null, tipo: null, filas: [], porId: {}, colas: {}, detalle: null,
      sesion: null, relojServidor: 0, sondeoOcupado: false, itemActual: '', cola: [], colaI: 0, metodo: '', motivo: '', origenMs: 0, offsetMs: 0,
      metaActual: null, finAvisado: false, continuar: {}, calPendientes: [], calActual: null, calOmitidas: {},
      sigVisible: false, sigCancelado: false, sigPedido: '', sigReloj: null, saltoUsado: -1, cambiando: false };

    raiz.className = 'nf';
    raiz.innerHTML =
      '<header class="nf-barra"><span class="nf-marca">Nesfliz</span>' +
      '<nav class="nf-tabs"></nav>' +
      '<button class="nf-boton" data-continuar style="display:none">▶ Continuar</button>' +
      '<button class="nf-boton" data-azar>🔀 Aleatorio</button>' +
      '<span class="nf-siguiendo"></span>' +
      '<button class="nf-boton" data-detener>■ Detener</button>' +
      (enCapa ? '<button class="nf-boton" data-volver>✕ Volver</button>' : '') + '</header>' +
      '<main class="nf-cuerpo"></main>' +
      '<div class="nf-rep"><video playsinline preload="auto"></video>' +
      '<div class="nf-rep-superior"><b class="nf-rep-titulo"></b></div>' +
      '<div class="nf-rep-barra">' +
      '<button class="nf-rep-boton" data-rep-volver>‹</button>' +
      '<button class="nf-rep-boton" data-rep-anterior>⏮</button>' +
      '<button class="nf-rep-boton nf-rep-central" data-rep-toggle>▶</button>' +
      '<button class="nf-rep-boton" data-rep-siguiente>⏭</button>' +
      '<input type="range" class="nf-seek" min="0" max="1000" step="1" value="0">' +
      '<small class="nf-metodo"></small></div>' +
      '<button class="nf-saltar" data-saltar>Saltar intro</button>' +
      '<div class="nf-sig" role="dialog" aria-label="Siguiente episodio"><div class="nf-sig-caja"><img class="nf-sig-img" alt="">' +
      '<div class="nf-sig-texto"><small>Siguiente episodio</small><b class="nf-sig-titulo"></b><span class="nf-sig-sub"></span>' +
      '<div class="nf-sig-botones"><button class="nf-sig-boton nf-sig-ver" data-sig-ver>▶ Ver ahora</button>' +
      '<button class="nf-sig-boton nf-sig-creditos" data-sig-creditos>Ver créditos</button></div></div></div></div></div>' +
      '<div class="nf-buffer"><div class="nf-buffer-caja">Cargando video…<b class="nf-buffer-num"></b></div></div>' +
      '<div class="nf-aviso"></div>' +
      '<div class="nf-cal" role="dialog" aria-label="Calificar lo que acabas de ver">' +
      '<div class="nf-cal-caja"><img class="nf-cal-img" alt="">' +
      '<div class="nf-cal-texto"><small>¿Qué te pareció?</small>' +
      '<b class="nf-cal-titulo"></b><span class="nf-cal-sub"></span>' +
      '<div class="nf-cal-botones">' +
      '<button class="nf-cal-boton" data-cal="me-gusta">👍 Me gusta</button>' +
      '<button class="nf-cal-boton" data-cal="no-me-gusta">👎 No me gusta</button>' +
      '<button class="nf-cal-boton nf-cal-ahora" data-cal-omitir>Ahora no</button>' +
      '</div></div></div></div>';

    var cuerpo = $('.nf-cuerpo', raiz), tabs = $('.nf-tabs', raiz), rep = $('.nf-rep', raiz), video = $('video', rep);
    var repTitulo = $('.nf-rep-titulo', raiz), metodo = $('.nf-metodo', raiz), siguiendo = $('.nf-siguiendo', raiz), continuarBtn = $('[data-continuar]', raiz);

    function aviso(t) { var a = $('.nf-aviso', raiz); a.textContent = t; a.classList.add('ver'); clearTimeout(aviso.t); aviso.t = setTimeout(function () { a.classList.remove('ver'); }, 3400); }
    function playable(it) { return it.Tipo === 'pelicula' || it.Tipo === 'video'; }

    // ---------------------------------------------------------------- diagnóstico (9-12-2026)
    // Manda al servidor (data/nesfliz-diagnostico.jsonl) lo que pasa en el reproductor de esta
    // pantalla, para saber por qué un video no arranca en el TV. No cambia el comportamiento.
    var diagId = 'd-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);
    function diag(evento, datos) {
      try {
        var b = { evento: evento, pantalla: pantalla, diagId: diagId, t: Date.now(), item: st.itemActual || '', metodo: st.metodo || '',
          ct: isFinite(video.currentTime) ? Math.round(video.currentTime * 1000) / 1000 : null,
          dur: isFinite(video.duration) ? Math.round(video.duration) : null,
          rs: video.readyState, ns: video.networkState, pausado: video.paused, datos: datos || null };
        pedir(API + 'diagnostico', { cuerpo: b, timeoutMs: 5000 }).catch(function () {});
      } catch (e) {}
    }
    function bufferFin() { try { var b = video.buffered; return b && b.length ? Math.round(b.end(b.length - 1) * 10) / 10 : 0; } catch (e) { return null; } }
    // Solo la primera lectura al entrar puede abrir el reproductor por sí sola.
    // Cada elección o cierre invalida las respuestas pendientes de la carga anterior.
    var entradaPendiente = true, cargaSesion = null, generacion = 0, requiereGesto = false;
    function cancelarCarga() {
      generacion++;
      entradaPendiente = false;
      cargaSesion = null;
      requiereGesto = false;
      clearInterval(prebuffer.reloj);
      $('.nf-buffer', raiz).classList.remove('ver');
    }
    function intentarPlay(origen, mensaje) {
      var actual = generacion;
      var p = video.play();
      if (p && p.catch) p.catch(function (e) {
        if (actual !== generacion || e.name === 'AbortError') return;
        if (e.name === 'NotAllowedError') {
          requiereGesto = true;
          mostrarControles();
          enfocarSiPuede($('[data-rep-toggle]', raiz));
        }
        diag('play-rechazado', { origen: origen, error: e ? (e.name + ': ' + e.message) : '' }); aviso(mensaje); });
    }
    (function () {
      var mse = window.MediaSource || window.WebKitMediaSource, h264 = null;
      try { h264 = mse && mse.isTypeSupported ? mse.isTypeSupported('video/mp4; codecs="avc1.640028,mp4a.40.2"') : null; } catch (e) {}
      diag('montar', { ua: navigator.userAgent, enCapa: enCapa, hls: !!window.Hls, hlsSoportado: !!(window.Hls && window.Hls.isSupported && window.Hls.isSupported()),
        hlsNativo: video.canPlayType('application/vnd.apple.mpegurl'), mse: !!mse, mseH264: h264, pantallaPx: screen.width + 'x' + screen.height });
    })();
    window.addEventListener('error', function (e) { diag('error-js', { mensaje: e.message, archivo: e.filename, linea: e.lineno }); });
    window.addEventListener('unhandledrejection', function (e) { diag('promesa-rechazada', { razon: String(e.reason && (e.reason.message || e.reason)) }); });
    ['loadstart', 'loadedmetadata', 'canplay', 'playing', 'waiting', 'stalled', 'seeking', 'seeked', 'ended', 'abort', 'emptied'].forEach(function (ev) {
      video.addEventListener(ev, function () { diag('video-' + ev, { buffer: bufferFin(), ancho: video.videoWidth, alto: video.videoHeight }); });
    });
    video.addEventListener('error', function () {
      var er = video.error;
      diag('video-error', { codigo: er ? er.code : null, mensaje: er ? (er.message || '') : '', src: video.currentSrc || '' });
    });
    setInterval(function () { if (rep.classList.contains('abierto')) diag('progreso', { buffer: bufferFin() }); }, 10000);

    var hls = null;
    // Carga la fuente: HLS (.m3u8, transcodificación) con hls.js; el resto directo en el <video>.
    function cargarFuente(url) {
      if (hls) { try { hls.destroy(); } catch (e) {} hls = null; }
      var usaHls = !!(window.Hls && window.Hls.isSupported && window.Hls.isSupported() && /\.m3u8(\?|$)/i.test(url));
      diag('fuente', { url: url, via: usaHls ? 'hls.js' : 'nativo' });
      if (usaHls) {
        hls = new window.Hls({ enableWorker: false, lowLatencyMode: false });
        var erroresVistos = {}, primerFrag = false;
        hls.on(window.Hls.Events.MANIFEST_PARSED, function (evt, data) { diag('hls-manifiesto', { niveles: data && data.levels ? data.levels.length : null }); });
        hls.on(window.Hls.Events.FRAG_BUFFERED, function (evt, data) { if (!primerFrag) { primerFrag = true; diag('hls-primer-fragmento', { sn: data && data.frag ? data.frag.sn : null, buffer: bufferFin() }); } });
        hls.on(window.Hls.Events.ERROR, function (evt, data) {
          var clave = data ? (data.type + '/' + data.details) : '?';
          erroresVistos[clave] = (erroresVistos[clave] || 0) + 1;
          if (data && (data.fatal || erroresVistos[clave] <= 5)) {
            diag('hls-error', { tipo: data.type, detalle: data.details, fatal: !!data.fatal, vez: erroresVistos[clave],
              http: data.response ? data.response.code : null, url: data.frag ? data.frag.url : (data.url || ''), razon: data.reason || (data.error && data.error.message) || '' });
          }
          if (data && data.fatal) {
            if (data.type === 'networkError') { try { hls.startLoad(); } catch (e) {} }
            else if (data.type === 'mediaError') { try { hls.recoverMediaError(); } catch (e) {} }
            else { aviso('No se pudo reproducir el video.'); }
          }
        });
        hls.loadSource(url);
        hls.attachMedia(video);
      } else {
        // Sin hls.js no hay forma de ver un transcode en el TV (Chrome 68 no trae HLS).
        if (/\.m3u8(\?|$)/i.test(url)) { diag('sin-hls', { url: url }); aviso('Este video no se puede reproducir aquí (falta el reproductor HLS).'); }
        video.src = url;
      }
    }

    // ---------------------------------------------------------------- tarjetas y filas
    function imagenDe(it) {
      if (!it.ImageTags || !it.ImageTags.Primary) return '';
      return '/t/nesfliz-jf/Items/' + encodeURIComponent(it.Id) + '/Images/Primary?maxWidth=320&quality=80&tag=' + encodeURIComponent(it.ImageTags.Primary);
    }
    function ph(nombre) { var h = tono(nombre); return '<span class="nf-ph" style="background:linear-gradient(135deg,hsl(' + h + ',45%,28%),hsl(' + ((h + 50) % 360) + ',55%,14%))">' + esc(iniciales(nombre)) + '</span>'; }
    function tarjeta(it, claveCola) {
      var img = imagenDe(it), sub = it.Sub || '';
      var accion = it._continuar
        ? 'data-reanudar="' + esc(it.Id) + '"'
        : playable(it)
          ? 'data-play="' + esc(claveCola || '') + '" data-id="' + esc(it.Id) + '"'
          : 'data-abrir="' + esc(it.Id) + '"';
      // Barra roja de progreso, como Netflix, cuando la película/capítulo quedó a medias.
      var prog = '';
      if (it.progreso && it.progreso.porcentaje > 0) {
        prog = '<span class="nf-prog"><i style="width:' + Math.max(2, Math.min(100, it.progreso.porcentaje)) + '%"></i></span>';
      }
      return '<button class="nf-tarjeta ' + esc(it.Tipo) + '" data-tarjeta="' + esc(it.Id) + '" ' + accion + '>' + ph(it.Name) +
        (img ? '<img loading="lazy" alt="" src="' + esc(img) + '" onerror="this.remove()">' : '') +
        '<span class="nf-nom">' + esc(limpiar(it.Name)) + (sub ? '<small>' + esc(sub) + '</small>' : '') + '</span>' + prog + '</button>';
    }
    function fila(titulo, items, claveCola) {
      if (!items || !items.length) return '';
      if (claveCola) st.colas[claveCola] = items;
      return '<section class="nf-fila"><h2>' + esc(titulo) + '<small>' + items.length + '</small></h2>' +
        '<div class="nf-carril">' + items.map(function (it) { return tarjeta(it, claveCola); }).join('') + '</div></section>';
    }
    function heroHtml(it, claveCola) {
      if (!it) return '';
      var img = imagenDe(it);
      var sub = it.Sub || (it.Tipo === 'serie' ? 'Serie' : it.Tipo === 'artista' ? 'Artista' : it.Tipo === 'album' ? 'Álbum' : '');
      var fondo = img ? 'background-image:linear-gradient(90deg,rgba(8,9,12,.94),rgba(8,9,12,.28)),url(&quot;' + esc(img) + '&quot;)' : 'background:linear-gradient(135deg,hsl(' + tono(it.Name) + ',40%,24%),#08090c)';
      var accion = playable(it)
        ? '<button class="nf-boton nf-blanco" data-play="' + esc(claveCola || '') + '" data-id="' + esc(it.Id) + '">▶ Reproducir</button>'
        : '<button class="nf-boton nf-blanco" data-abrir="' + esc(it.Id) + '">Ver</button>';
      return '<section class="nf-hero" style="' + fondo + '"><div class="nf-hero-info">' +
        '<h1>' + esc(limpiar(it.Name)) + '</h1>' + (sub ? '<div class="nf-meta">' + esc(sub) + '</div>' : '') +
        '<div class="nf-acciones">' + accion + '</div></div></section>';
    }

    // ---------------------------------------------------------------- pintar (home y detalle)
    function pintarHome() {
      if (!st.filas.length) { cuerpo.innerHTML = '<div class="nf-vacio">Nada en esta sección todavía.</div>'; return; }
      var heroFila = null;
      // La fila «Continuar viendo» nunca es la portada grande: su tarjeta reanuda, no reproduce.
      st.filas.forEach(function (f) {
        if (!heroFila && f.items.length && !(f.items[0] && f.items[0]._continuar)) heroFila = f;
      });
      var hero = heroFila ? heroFila.items[0] : null;
      if (hero && playable(hero)) st.colas.hero = heroFila.items;
      var html = heroHtml(hero, playable(hero) ? 'hero' : null);
      st.filas.forEach(function (f, i) {
        var clave = (f.items.length && playable(f.items[0])) ? 'fila' + i : null;
        html += fila(f.titulo, f.items, clave);
      });
      cuerpo.innerHTML = html;
    }
    function pintarDetalle(titulo, html) {
      cuerpo.innerHTML = '<div class="nf-detalle-cabeza"><button class="nf-boton" data-inicio>‹ Volver</button><h1>' + esc(titulo) + '</h1></div>' + html;
    }
    function volverInicio() { st.detalle = null; pintarHome(); }

    // ---------------------------------------------------------------- catálogo (inicio por biblioteca)
    function pintarTabs() {
      tabs.innerHTML = st.bibliotecas.map(function (b) {
        return '<button class="nf-tab' + (st.tab === b.id ? ' activa' : '') + '" data-tab="' + esc(b.id) + '">' + esc(b.nombre) + '</button>';
      }).join('');
    }
    function cargarCatalogo() {
      return pedir(API + 'catalogo', { timeoutMs: 15000 }).then(function (d) {
        if (!d.ok) { cuerpo.innerHTML = '<div class="nf-vacio">' + esc(d.error || 'Sin catálogo.') + '</div>'; return; }
        st.bibliotecas = d.bibliotecas || [];
        if (!st.bibliotecas.length) { cuerpo.innerHTML = '<div class="nf-vacio">No hay bibliotecas todavía.</div>'; return; }
        st.tab = st.bibliotecas[0].id;
        pintarTabs();
        return cargarInicio();
      }).catch(function (e) { cuerpo.innerHTML = '<div class="nf-vacio">No se pudo cargar el catálogo: ' + esc(e.message) + '</div>'; });
    }
    function cargarInicio() {
      var b = st.bibliotecas.filter(function (x) { return x.id === st.tab; })[0];
      if (!b) return;
      st.detalle = null; st.filas = []; st.porId = {}; st.colas = {}; st.continuar = {};
      cuerpo.innerHTML = '<div class="nf-vacio" style="padding-top:80px">Cargando ' + esc(b.nombre) + '…</div>';
      return Promise.all([
        pedir(API + 'inicio?biblioteca=' + encodeURIComponent(b.id), { timeoutMs: 25000 }),
        pedir(API + 'continuar?biblioteca=' + encodeURIComponent(b.id), { timeoutMs: 15000 }).catch(function () { return { ok: false }; })
      ]).then(function (respuestas) {
        var r = respuestas[0], c = respuestas[1];
        if (!r.ok) { cuerpo.innerHTML = '<div class="nf-vacio">' + esc(r.error || 'Sin catálogo.') + '</div>'; return; }
        st.tipo = r.tipo; st.filas = r.filas || [];
        if (c && c.ok && c.items && c.items.length) {
          c.items.forEach(function (it) { it._continuar = true; st.continuar[it.Id] = it; });
          st.filas.unshift({ titulo: 'Continuar viendo', items: c.items });
        }
        st.filas.forEach(function (f) { f.items.forEach(function (it) { st.porId[it.Id] = it; }); });
        pintarHome();
      }).catch(function (e) { cuerpo.innerHTML = '<div class="nf-vacio">No se pudo cargar ' + esc(b.nombre) + ': ' + esc(e.message) + '</div>'; });
    }

    // ---------------------------------------------------------------- detalle (serie / artista / álbum)
    function abrirSerie(id) {
      st.detalle = { tipo: 'serie' };
      cuerpo.innerHTML = '<div class="nf-vacio" style="padding-top:80px">Cargando…</div>';
      pedir(API + 'serie?serieId=' + encodeURIComponent(id), { timeoutMs: 25000 }).then(function (d) {
        if (!d.ok) { cuerpo.innerHTML = '<div class="nf-vacio">' + esc(d.error || 'No se pudo abrir.') + '</div>'; return; }
        var html = '';
        (d.temporadas || []).forEach(function (t, i) {
          var clave = 'temp' + i;
          st.colas[clave] = t.episodios || [];
          html += fila(t.Nombre, t.episodios, clave);
        });
        if (!html) html = '<div class="nf-vacio">Sin episodios.</div>';
        pintarDetalle(d.nombre || 'Serie', html);
      }).catch(function (e) { cuerpo.innerHTML = '<div class="nf-vacio">' + esc(e.message) + '</div>'; });
    }
    function abrirCarpeta(id) {
      st.detalle = { tipo: 'carpeta' };
      cuerpo.innerHTML = '<div class="nf-vacio" style="padding-top:80px">Cargando…</div>';
      pedir(API + 'carpeta?carpetaId=' + encodeURIComponent(id), { timeoutMs: 25000 }).then(function (d) {
        if (!d.ok) { cuerpo.innerHTML = '<div class="nf-vacio">' + esc(d.error || 'No se pudo abrir.') + '</div>'; return; }
        var html = '';
        if (d.subcarpetas && d.subcarpetas.length) {
          html += '<section class="nf-fila"><h2>Álbumes<small>' + d.subcarpetas.length + '</small></h2><div class="nf-carril">' +
            d.subcarpetas.map(function (s) { return tarjeta(s, null); }).join('') + '</div></section>';
        }
        if (d.videos && d.videos.length) {
          st.colas.vids = d.videos;
          html += fila('Videos', d.videos, 'vids');
        }
        if (!html) html = '<div class="nf-vacio">Sin videos aquí.</div>';
        pintarDetalle(d.nombre || '', html);
      }).catch(function (e) { cuerpo.innerHTML = '<div class="nf-vacio">' + esc(e.message) + '</div>'; });
    }

    // ---------------------------------------------------------------- reproducir
    var CONTROLES_SEGUNDOS = 3, relojControles = null;
    function mostrarControles() {
      if (!rep.classList.contains('abierto')) return;
      rep.classList.remove('controles-ocultos');
      clearTimeout(relojControles);
      relojControles = setTimeout(function () { rep.classList.add('controles-ocultos'); }, CONTROLES_SEGUNDOS * 1000);
    }
    // Avisa a la vista que lo incrusta (sala, tvsnes) cuando el video se abre o se
    // cierra, para que oculte su barra superior y deje el video a pantalla completa.
    function avisarVideo(abierto) {
      if (enCapa) { try { window.parent.postMessage({ tezcatl: 'nesfliz-video', abierto: !!abierto }, location.origin); } catch (e) {} }
    }
    function abrirRep() { rep.classList.add('abierto'); raiz.classList.add('viendo'); mostrarControles(); avisarVideo(true); }
    function cerrarRep(remoto, origen) {
      cancelarCarga();
      if (!rep.classList.contains('abierto')) return;
      diag('cerrar-reproductor', { remoto: !!remoto, origen: origen || '', buffer: bufferFin() });
      avisarVideo(false);
      // Guarda dónde quedó este título (si no había terminado). Lo terminado no se reanuda.
      if (!st.finAvisado) reportarProgreso(false);
      // Volver abandona solo esta pantalla. La posición común y la pausa son mandos explícitos.
      rep.classList.remove('abierto');
      raiz.classList.remove('viendo');
      rep.classList.remove('controles-ocultos');
      clearTimeout(relojControles);
      st.itemActual = ''; st.metodo = ''; st.motivo = ''; st.origenMs = 0; st.offsetMs = 0;
      st.metaActual = null; st.finAvisado = false;
      reiniciarExtras();
      if (hls) { try { hls.destroy(); } catch (e) {} hls = null; }
      video.pause(); video.removeAttribute('src'); video.load();
      metodo.textContent = ''; repTitulo.textContent = '';
      if (!remoto) consultarSesion();
    }
    function cmdId() { return 'nf-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8); }
    function mando(accion, extra) {
      var b = { cmdId: cmdId(), accion: accion, pantalla: pantalla };
      if (extra) for (var k in extra) b[k] = extra[k];
      return pedir(API + 'sesion', { cuerpo: b, timeoutMs: 6000 });
    }

    // ---------------------------------------------------------------- memoria y calificación
    // Busca en el <video> la posición guardada. Se usa en todas las entregas, también en
    // transcode: el HLS de Jellyfin se puede buscar desde el cliente (antes se pedía con
    // startTimeTicks y Jellyfin respondía 400).
    function buscarEnVideo(posMs) {
      if (!(posMs > 0)) return;
      var pos = posMs / 1000;
      var actual = generacion;
      var aplicar = function () {
        if (actual !== generacion) return;
        if (isFinite(video.duration) && video.duration > 0) {
          try { video.currentTime = Math.min(pos, Math.max(0, video.duration - 1)); } catch (e) {}
        }
      };
      if (video.readyState >= 1) aplicar();
      else video.addEventListener('loadedmetadata', aplicar, { once: true });
    }
    // El HLS de Jellyfin conserva la línea de tiempo del archivo original (empieza en 0 y la
    // duración es la del archivo), así que la posición reportada es la del <video> tal cual.
    // Antes se sumaba un `offsetMs` por el startTimeTicks de la URL; ya no se usa.
    function duracionActualMs() {
      if (isFinite(video.duration) && video.duration > 0) return Math.round(st.offsetMs + video.duration * 1000);
      return (st.metaActual && Number(st.metaActual.duracionMs)) || 0;
    }
    function progresoActualMs() {
      var pos = isFinite(video.currentTime) ? video.currentTime * 1000 : 0;
      return Math.max(0, Math.round(st.offsetMs + pos));
    }
    function reportarProgreso(terminado) {
      var meta = st.metaActual;
      if (!st.itemActual || !meta || (meta.tipo !== 'Movie' && meta.tipo !== 'Episode')) return Promise.resolve(null);
      var pos = progresoActualMs();
      if (!terminado && pos < 5000) return Promise.resolve(null); // no ensuciar «Continuar viendo» con 3 segundos
      var b = { itemId: st.itemActual, posicionMs: pos, duracionMs: duracionActualMs(), terminado: !!terminado, meta: meta };
      return pedir(API + 'progreso', { cuerpo: b, timeoutMs: 6000 }).then(function (r) {
        // El servidor decide si ya llegó a los créditos y devuelve las calificaciones pendientes.
        if (r && (terminado || r.estado === 'terminado') && r.pendientes && r.pendientes.length) mostrarCalificaciones(r.pendientes);
        return r;
      }).catch(function (e) { diag('progreso-fallo', { error: e.message }); return null; });
    }
    function finalizarActual(motivo) {
      if (st.finAvisado || !st.itemActual) return;
      st.finAvisado = true;
      diag('fin-reproduccion', { motivo: motivo || '', pos: progresoActualMs(), duracion: duracionActualMs(), meta: st.metaActual || null });
      reportarProgreso(true);
    }

    // Reanuda una tarjeta de «Continuar viendo»: si es capítulo, arma la cola desde ese
    // capítulo (temporadas siguientes incluidas) y abre el reproductor en su posición.
    function reanudar(id) {
      var it = st.continuar[id];
      if (!it) return;
      var lista = [it], idx = 0;
      if (it.SerieId) {
        pedir(API + 'serie?serieId=' + encodeURIComponent(it.SerieId), { timeoutMs: 25000 }).then(function (d) {
          var l = [], i = -1;
          if (d && d.ok) (d.temporadas || []).forEach(function (t) {
            (t.episodios || []).forEach(function (e) { if (e.Id === id) i = l.length; l.push(e); });
          });
          if (i >= 0) reproducir(l, i); else reproducir([it], 0);
        }).catch(function () { reproducir([it], 0); });
      } else {
        reproducir(lista, idx);
      }
    }

    function textoPregunta(p) {
      if (p.tipo === 'temporada') return '¿Te gustó la temporada?';
      if (p.tipo === 'serie') return '¿Te gustó la serie?';
      if (p.tipo === 'pelicula') return '¿Te gustó la película?';
      return '¿Te gustó este capítulo?';
    }
    function mostrarCalificaciones(lista) {
      if (lista) st.calPendientes = lista.slice();
      var pendientes = (st.calPendientes || []).filter(function (p) { return !st.calOmitidas[p.id]; });
      var caja = $('.nf-cal', raiz);
      if (!caja) return;
      if (!pendientes.length) return ocultarCalificacion();
      var p = pendientes[0];
      st.calActual = p;
      $('.nf-cal-titulo', caja).textContent = p.titulo || '';
      $('.nf-cal-sub', caja).textContent = p.sub || '';
      var pre = $('small', caja);
      if (pre) pre.textContent = textoPregunta(p);
      var img = $('.nf-cal-img', caja);
      if (img) {
        img.style.display = '';
        img.onerror = function () { this.style.display = 'none'; };
        img.src = '/t/nesfliz-jf/Items/' + encodeURIComponent(p.itemId || '') + '/Images/Primary?maxWidth=160&quality=80';
      }
      caja.classList.add('ver');
      var primero = $('[data-cal="me-gusta"]', caja);
      if (primero && primero.focus) { try { primero.focus(); } catch (e) {} }
    }
    function ocultarCalificacion() {
      st.calActual = null;
      var caja = $('.nf-cal', raiz);
      if (caja) caja.classList.remove('ver');
    }
    function calificar(valor) {
      var p = st.calActual;
      if (!p) return;
      st.calPendientes = (st.calPendientes || []).filter(function (x) { return x.id !== p.id; });
      if (valor === 'omitir') {
        st.calOmitidas[p.id] = true;
        pedir(API + 'calificacion', { cuerpo: { pendienteId: p.id, omitir: true }, timeoutMs: 6000 }).catch(function () {});
        mostrarCalificaciones();
        return;
      }
      pedir(API + 'calificacion', { cuerpo: { pendienteId: p.id, valor: valor }, timeoutMs: 6000 }).then(function (r) {
        mostrarCalificaciones((r && r.pendientes) || st.calPendientes);
      }).catch(function () { aviso('No se pudo guardar la calificación.'); ocultarCalificacion(); });
    }

    var BUFFER_SEGUNDOS = parseInt(new URLSearchParams(location.search).get('buffer') || '10', 10) || 10;
    function prebuffer(alTerminar) {
      var capa = $('.nf-buffer', raiz), num = $('.nf-buffer-num', capa), restante = BUFFER_SEGUNDOS;
      capa.classList.add('ver');
      num.textContent = restante + ' s';
      clearInterval(prebuffer.reloj);
      prebuffer.reloj = setInterval(function () {
        restante--;
        if (restante <= 0) { clearInterval(prebuffer.reloj); capa.classList.remove('ver'); alTerminar(); }
        else num.textContent = restante + ' s';
      }, 1000);
    }
    function reproducir(lista, i) {
      cancelarCarga();
      var actual = generacion;
      st.cola = lista.filter(Boolean); st.colaI = i || 0;
      if (!st.cola.length) return;
      var it = st.cola[st.colaI];
      var t0 = Date.now();
      diag('elegir-titulo', { id: it.Id, nombre: it.Name, cola: st.cola.length, indice: st.colaI });
      pedir(API + 'play?itemId=' + encodeURIComponent(it.Id) + '&pantalla=' + encodeURIComponent(pantalla), { timeoutMs: 25000 }).then(function (d) {
        if (actual !== generacion) return;
        diag('play-respuesta', { id: it.Id, ok: !!d.ok, ms: Date.now() - t0, metodo: d.metodo, codec: d.codec, resolucion: d.resolucion, contenedor: d.contenedor, error: d.error || '' });
        if (!d.ok) { aviso(d.error || 'No se pudo abrir el video.'); return; }
        st.itemActual = it.Id;
        st.metaActual = d.meta || null;
        st.finAvisado = false;
        reiniciarExtras();
        // Reanuda donde quedó ESTE título (aunque la sesión global estuviera en otro).
        var posMs = Math.max(0, Number(d.progresoMs) || 0);
        st.metodo = d.metodo; st.motivo = d.motivo;
        st.origenMs = 0; st.offsetMs = 0;
        abrirRep();
        cargarFuente(d.streamUrl);
        // También en transcode: la posición se busca en el <video> cuando el HLS ya tiene
        // metadatos. Antes iba en startTimeTicks y Jellyfin devolvía 400 en cada fragmento.
        buscarEnVideo(posMs);
        repTitulo.textContent = limpiar(it.Name) + (st.cola.length > 1 ? ' · ' + (st.colaI + 1) + ' de ' + st.cola.length : '');
        metodo.textContent = (d.metodo === 'directplay' ? 'Direct Play' : d.metodo === 'directstream' ? 'Remux' : 'Transcode') + (d.resolucion ? ' · ' + d.resolucion : '');
        return mando('reproducir', { itemId: it.Id, cola: st.cola.map(function (x) { return x.Id; }), posicionMs: posMs, pausado: true }).then(function () {
          if (actual !== generacion) return;
          prebuffer(function () {
            diag('prebuffer-fin', { buffer: bufferFin() });
            mando('play').then(function () {
              if (actual === generacion) intentarPlay('reproducir', 'Pulsa reproducir para habilitar el video.');
            }).catch(function (e) { diag('mando-fallo', { accion: 'play', error: e.message }); });
          });
        });
      }).catch(function (e) { diag('play-fallo', { id: it.Id, ms: Date.now() - t0, error: e.message }); aviso('No se pudo abrir el video: ' + e.message); });
    }
    function playDe(clave, id) {
      var lista = st.colas[clave] || [];
      var i = 0;
      lista.forEach(function (x, k) { if (x.Id === id) i = k; });
      reproducir(lista, i);
    }
    function aleatorio() {
      var b = st.bibliotecas.filter(function (x) { return x.id === st.tab; })[0];
      if (!b) return;
      pedir(API + 'aleatorio?biblioteca=' + encodeURIComponent(b.id), { timeoutMs: 25000 }).then(function (d) {
        if (!d.ok || !d.item) { aviso('No hay qué reproducir al azar aquí.'); return; }
        reproducir(d.cola || [d.item], 0);
      }).catch(function (e) { aviso(e.message); });
    }

    // ---------------------------------------------------------------- saltar intro y siguiente episodio (15-12-2026)
    // Las marcas vienen del servidor en `meta`: `saltos` (intro/resumen, de los segmentos de
    // Jellyfin o de los capítulos del archivo), `creditosMs` y `siguienteId` (capítulo que sigue).
    var btnSaltar = $('.nf-saltar', raiz), cajaSig = $('.nf-sig', raiz), SIG_SEGUNDOS = 10;
    function enfocarSiPuede(el) {
      var a = document.activeElement;
      if (st.calActual) return; // la ventana de calificación manda sobre el foco
      if (!a || a === document.body || rep.contains(a)) { if (a && a.tagName === 'INPUT') return; try { el.focus(); } catch (e) {} }
    }
    function saltoEn(ms) {
      var m = st.metaActual, l = (m && m.saltos) || [];
      for (var i = 0; i < l.length; i++) if (ms >= l[i].inicioMs && ms < l[i].finMs - 1500) return l[i];
      return null;
    }
    function actualizarSaltar(ms) {
      var s = saltoEn(ms);
      if (s && st.saltoUsado !== s.inicioMs) {
        btnSaltar._salto = s;
        if (!btnSaltar.classList.contains('ver')) {
          btnSaltar.textContent = s.tipo === 'resumen' ? 'Saltar resumen' : 'Saltar intro';
          btnSaltar.classList.add('ver');
          enfocarSiPuede(btnSaltar);
        }
      } else if (btnSaltar.classList.contains('ver')) {
        ocultarSaltar();
      }
    }
    function ocultarSaltar() {
      var tenia = document.activeElement === btnSaltar;
      btnSaltar.classList.remove('ver'); btnSaltar._salto = null;
      if (tenia) { var t = $('[data-rep-toggle]', raiz); if (t) try { t.focus(); } catch (e) {} }
    }
    function saltar() {
      var s = btnSaltar._salto;
      if (!s) return;
      st.saltoUsado = s.inicioMs;
      ocultarSaltar();
      diag('saltar', { tipo: s.tipo, de: progresoActualMs(), a: s.finMs });
      try { video.currentTime = s.finMs / 1000; } catch (e) {}
      mando('seek', { posicionMs: s.finMs }).catch(function () {});
    }
    function siguienteDisponible() { var m = st.metaActual; return m && m.siguienteId ? m : null; }
    function mostrarSiguiente() {
      var m = siguienteDisponible();
      if (!m || st.sigVisible || st.sigCancelado || st.sigPedido) return;
      st.sigVisible = true;
      var cap = (m.siguienteTemporada != null ? 'T' + m.siguienteTemporada : '') + (m.siguienteEpisodio != null ? 'E' + m.siguienteEpisodio : '');
      $('.nf-sig-titulo', cajaSig).textContent = limpiar(m.siguienteNombre || '') || 'Siguiente capítulo';
      $('.nf-sig-sub', cajaSig).textContent = [m.serieNombre || '', cap].filter(Boolean).join(' · ');
      var img = $('.nf-sig-img', cajaSig);
      img.style.display = '';
      img.onerror = function () { this.style.display = 'none'; };
      img.src = '/t/nesfliz-jf/Items/' + encodeURIComponent(m.siguienteId) + '/Images/Primary?maxWidth=320&quality=80';
      var ver = $('[data-sig-ver]', cajaSig);
      // Cuenta atrás solo cuando se sabe dónde empiezan los créditos (segmento o capítulo);
      // con el final estimado se ofrece el botón, sin saltar solo, para no cortar la última escena.
      var auto = m.creditosFuente === 'segmento' || m.creditosFuente === 'capitulo';
      clearInterval(st.sigReloj); st.sigReloj = null;
      if (auto) {
        var restante = SIG_SEGUNDOS;
        ver.textContent = '▶ Siguiente en ' + restante + ' s';
        st.sigReloj = setInterval(function () {
          if (video.paused) return; // en pausa la cuenta se detiene
          restante--;
          if (restante <= 0) avanzarSiguiente('cuenta');
          else ver.textContent = '▶ Siguiente en ' + restante + ' s';
        }, 1000);
      } else {
        ver.textContent = '▶ Ver ahora';
      }
      cajaSig.classList.add('ver');
      diag('siguiente-ofrecido', { a: m.siguienteId, auto: auto, fuente: m.creditosFuente || '' });
      enfocarSiPuede(ver);
    }
    function ocultarSiguiente() {
      clearInterval(st.sigReloj); st.sigReloj = null;
      var tenia = cajaSig.contains(document.activeElement);
      st.sigVisible = false; cajaSig.classList.remove('ver');
      if (tenia && rep.classList.contains('abierto')) { var t = $('[data-rep-toggle]', raiz); if (t) try { t.focus(); } catch (e) {} }
    }
    function cancelarSiguiente() { st.sigCancelado = true; ocultarSiguiente(); diag('siguiente-cancelado', null); }
    function reiniciarExtras() {
      ocultarSiguiente(); ocultarSaltar();
      st.sigCancelado = false; st.sigPedido = ''; st.saltoUsado = -1; st.cambiando = false;
    }
    // Pasa al capítulo siguiente. Se manda «reproducir» con el id exacto (no «siguiente»):
    // si dos pantallas siguen la misma sesión y las dos lo piden, no se salta dos capítulos.
    function avanzarSiguiente(origen) {
      var m = siguienteDisponible();
      if (!m || st.sigPedido) return false;
      st.sigPedido = m.siguienteId;
      ocultarSiguiente(); ocultarSaltar();
      if (!st.finAvisado) finalizarActual('siguiente-' + origen);
      diag('siguiente-episodio', { origen: origen, de: st.itemActual, a: m.siguienteId });
      // Hasta que cargue el capítulo nuevo, el video viejo no debe disparar créditos ni botones.
      st.cambiando = true;
      var cola = ((st.sesion && st.sesion.cola) || []).slice();
      if (cola.indexOf(m.siguienteId) < 0) cola = [st.itemActual, m.siguienteId].filter(Boolean);
      mando('reproducir', { itemId: m.siguienteId, cola: cola, posicionMs: 0, pausado: false }).then(function (r) {
        if (r && r.itemId) aplicarSesion(r, Date.now() + st.relojServidor);
      }).catch(function (e) { st.sigPedido = ''; st.cambiando = false; diag('mando-fallo', { accion: 'siguiente-episodio', error: e.message }); aviso('No se pudo pasar al siguiente capítulo.'); });
      return true;
    }

    // ---------------------------------------------------------------- sesión (autoridad del servidor)
    function posicionDeseada(r, ahoraServidor) {
      return Math.max(0, Number(r.posicionEfectiva) || 0) + (r.pausado ? 0 : Math.max(0, ahoraServidor - Number(r.serverMonotonic) || 0));
    }
    // Seguir una sesión nunca envía play, seek ni un cambio de título al servidor.
    function abrirItemActual(r) {
      if (!r || !r.itemId) return;
      cancelarCarga();
      cargaSesion = r;
      var actual = generacion, t0 = Date.now();
      continuarBtn.style.display = 'none';
      diag('abrir-de-sesion', { id: r.itemId, posMs: r.posicionEfectiva, colaIndex: r.colaIndex });
      pedir(API + 'play?itemId=' + encodeURIComponent(r.itemId) + '&pantalla=' + encodeURIComponent(pantalla), { timeoutMs: 25000 }).then(function (d) {
        if (actual !== generacion) return;
        r = cargaSesion;
        cargaSesion = null;
        diag('play-respuesta', { id: r.itemId, ok: !!d.ok, ms: Date.now() - t0, metodo: d.metodo, codec: d.codec, resolucion: d.resolucion, contenedor: d.contenedor, error: d.error || '' });
        if (!d.ok) { aviso(d.error || 'No se pudo abrir el video.'); return; }
        st.itemActual = r.itemId;
        st.metaActual = d.meta || null;
        st.finAvisado = false;
        reiniciarExtras();
        abrirRep();
        // La posición también se reanuda en transcode (HLS): se busca en el <video> en cuanto
        // hay metadatos. Pedirla con startTimeTicks hacía que Jellyfin devolviera 400 en cada
        // fragmento y el TV se quedaba en negro con el AV1 de «60 Segundos».
        st.metodo = d.metodo; st.motivo = d.motivo;
        st.origenMs = 0; st.offsetMs = 0;
        cargarFuente(d.streamUrl);
        buscarEnVideo(posicionDeseada(r, Date.now() + st.relojServidor));
        repTitulo.textContent = (d.nombre ? limpiar(d.nombre) : 'Reproduciendo') + ((r.cola && r.cola.length > 1) ? ' · ' + (r.colaIndex + 1) + ' de ' + r.cola.length : '');
        metodo.textContent = (d.metodo === 'directplay' ? 'Direct Play' : d.metodo === 'directstream' ? 'Remux' : 'Transcode') + (d.resolucion ? ' · ' + d.resolucion : '');
        if (!r.pausado) intentarPlay('abrir-de-sesion', 'Pulsa reproducir para habilitar el video.');
      }).catch(function (e) {
        if (actual !== generacion) return;
        cargaSesion = null;
        diag('play-fallo', { id: r.itemId, ms: Date.now() - t0, error: e.message }); aviso(e.message); });
    }
    function aplicarSesion(r, ahoraServidor) {
      var alEntrar = entradaPendiente;
      entradaPendiente = false;
      st.sesion = r;
      if (!r.sesion || !r.itemId) {
        if (cargaSesion || rep.classList.contains('abierto')) cerrarRep(true, 'sesion-vacia');
        siguiendo.textContent = '';
        continuarBtn.style.display = 'none';
        return;
      }
      var sig = r.iniciadaPor && r.iniciadaPor !== pantalla ? 'Siguiendo a ' + r.iniciadaPor : '';
      if (siguiendo.textContent !== sig) siguiendo.textContent = sig;
      if (cargaSesion) {
        // Una carga lenta sigue el último estado, incluida una pausa durante la espera.
        if (cargaSesion.sesion !== r.sesion || cargaSesion.itemId !== r.itemId) abrirItemActual(r);
        else cargaSesion = r;
        return;
      }
      if (alEntrar) return abrirItemActual(r);
      continuarBtn.style.display = rep.classList.contains('abierto') ? 'none' : '';
      if (!rep.classList.contains('abierto')) return;
      if (st.itemActual !== r.itemId) {
        // La sesión cambió de título: guarda dónde quedó el anterior antes de abrir el nuevo.
        if (st.itemActual && !st.finAvisado) reportarProgreso(false);
        abrirItemActual(r); return;
      }
      // posicionDeseada devuelve milisegundos; el <video> habla en segundos.
      var deseado = posicionDeseada(r, ahoraServidor) / 1000;
      if (video.readyState >= 1 && isFinite(video.currentTime) && isFinite(video.duration) && video.duration > 0) {
        // Si la posición del servidor ya pasó el final, pasa al siguiente título
        // (el reloj pudo haberse ido de largo si la pantalla se apagó sin pausar).
        if (!r.pausado && deseado >= video.duration - 1) {
          diag('auto-siguiente', { deseado: Math.round(deseado), duracion: Math.round(video.duration), revision: r.revision });
          // El reloj se pasó del final: ese título terminó (se califica y no se reanuda).
          finalizarActual('auto-siguiente');
          if (r.colaIndex < (r.cola || []).length - 1) mando('siguiente').catch(function () {});
          else mando('pause').catch(function () {});
          return;
        }
        // Corrige desfases grandes solo con el video en marcha y en entrega directa.
        // En transcode (HLS) buscar dispara una conversión larga y deja la pantalla en negro.
        if (st.metodo !== 'transcode' && !video.paused && Math.abs(video.currentTime - deseado) > 3) { try { video.currentTime = deseado; } catch (e) {} }
      }
      if (r.pausado && !video.paused) video.pause();
      if (!r.pausado && !requiereGesto && video.paused && !video.ended) intentarPlay('sesion', 'Pulsa reproducir para habilitar el video.');
    }
    function consultarSesion() {
      if (st.sondeoOcupado) return; st.sondeoOcupado = true;
      var enviado = Date.now(), actual = generacion;
      pedir(API + 'sesion', { timeoutMs: 5000 }).then(function (r) {
        if (actual !== generacion) return;
        st.relojServidor = Number(r.serverMonotonic) - (enviado + Date.now()) / 2;
        aplicarSesion(r, Date.now() + st.relojServidor);
      }).catch(function () {}).then(function () { st.sondeoOcupado = false; });
    }
    setInterval(consultarSesion, 1000);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) consultarSesion(); });

    // ---------------------------------------------------------------- eventos del reproductor
    video.addEventListener('timeupdate', function () {
      var b = $('.nf-seek', raiz);
      if (video.duration && isFinite(video.duration)) b.value = Math.round(video.currentTime / video.duration * 1000);
      // Al entrar en los créditos (o el final estimado) se considera terminado: no se
      // reanuda, se califica y el capítulo/película queda marcado como visto.
      if (st.cambiando) return;
      var meta = st.metaActual, ms = video.currentTime * 1000;
      if (!st.finAvisado && meta && meta.creditosMs > 0 && ms >= meta.creditosMs) finalizarActual('creditos');
      // Botón «Saltar intro» y tarjeta «Siguiente episodio» (15-12-2026).
      actualizarSaltar(ms);
      if (meta && meta.creditosMs > 0) {
        if (ms >= meta.creditosMs) mostrarSiguiente();
        else if (ms < meta.creditosMs - 1000) { if (st.sigVisible) ocultarSiguiente(); st.sigCancelado = false; }
      }
    });
    video.addEventListener('play', function () { requiereGesto = false; $('[data-rep-toggle]', raiz).textContent = '⏸'; });
    video.addEventListener('pause', function () {
      $('[data-rep-toggle]', raiz).textContent = '▶';
      if (rep.classList.contains('abierto') && !st.finAvisado) reportarProgreso(false);
    });
    video.addEventListener('ended', function () {
      if (!rep.classList.contains('abierto')) return;
      var actual = generacion;
      finalizarActual('ended');
      // Capítulo de serie con siguiente: pasa a ese capítulo (aunque no esté en la cola).
      if (st.sigPedido || st.cambiando) return;
      // Un «ended» que llega con el video ya en otro capítulo (al principio) no cuenta.
      if (isFinite(video.duration) && video.duration > 0 && video.currentTime < video.duration - 5) return;
      if (siguienteDisponible()) { setTimeout(function () { if (actual === generacion) avanzarSiguiente('ended'); }, 1500); return; }
      // Si hay siguiente en la cola, sigue solo (la ventana de calificación queda encima).
      if (st.sesion && st.sesion.colaIndex >= 0 && st.sesion.colaIndex < (st.sesion.cola || []).length - 1) {
        diag('ended-siguiente', { colaIndex: st.sesion.colaIndex });
        setTimeout(function () { if (actual === generacion) mando('siguiente').catch(function () {}); }, 1500);
      }
    });
    // Guarda la posición cada 10 s mientras corre el video (por si se cierra la pantalla).
    setInterval(function () {
      if (rep.classList.contains('abierto') && !video.paused && !video.ended && !st.finAvisado) reportarProgreso(false);
    }, 10000);
    // Al cerrar la pestaña, un último aviso sin esperar respuesta.
    window.addEventListener('beforeunload', function () {
      if (!rep.classList.contains('abierto') || st.finAvisado || !st.itemActual || !st.metaActual) return;
      try {
        var cuerpo = JSON.stringify({ itemId: st.itemActual, posicionMs: progresoActualMs(), duracionMs: duracionActualMs(), terminado: false, meta: st.metaActual });
        navigator.sendBeacon(API + 'progreso', new Blob([cuerpo], { type: 'application/json' }));
      } catch (e) {}
    });
    video.addEventListener('error', function () { aviso('Este video no se puede reproducir aquí (formato o códec no compatible).'); });
    $('.nf-seek', raiz).addEventListener('change', function (e) {
      var v = Number(e.target.value) / 1000;
      if (video.duration && isFinite(video.duration)) { var s = v * video.duration; mando('seek', { posicionMs: Math.round(s * 1000) }).then(function (r) { try { video.currentTime = posicionDeseada(r, Date.now() + st.relojServidor) / 1000; } catch (x) {} }).catch(function () {}); }
    });

    // Mostrar los controles al interactuar (se ocultan solos a los 3 s).
    rep.addEventListener('mousemove', mostrarControles);
    rep.addEventListener('touchstart', mostrarControles);
    document.addEventListener('keydown', function () { if (rep.classList.contains('abierto')) mostrarControles(); });

    // ---------------------------------------------------------------- eventos
    raiz.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b || !raiz.contains(b)) return;
      var a;
      if ((a = b.getAttribute('data-tab'))) { st.tab = a; pintarTabs(); return cargarInicio(); }
      if (b.hasAttribute('data-azar')) return aleatorio();
      if (b.hasAttribute('data-continuar')) {
        if (st.sesion && st.sesion.itemId) {
          abrirItemActual(st.sesion);
        }
        return;
      }
      if (b.hasAttribute('data-saltar')) return saltar();
      if (b.hasAttribute('data-sig-ver')) return avanzarSiguiente('boton');
      if (b.hasAttribute('data-sig-creditos')) return cancelarSiguiente();
      if ((a = b.getAttribute('data-cal'))) return calificar(a);
      if (b.hasAttribute('data-cal-omitir')) return calificar('omitir');
      if (b.hasAttribute('data-inicio')) return volverInicio();
      if (b.hasAttribute('data-abrir')) {
        var id = b.getAttribute('data-abrir'), it = st.porId[id];
        return (it && it.Tipo === 'serie') ? abrirSerie(id) : abrirCarpeta(id);
      }
      if (b.hasAttribute('data-reanudar')) return reanudar(b.getAttribute('data-reanudar'));
      if (b.hasAttribute('data-play')) return playDe(b.getAttribute('data-play'), b.getAttribute('data-id'));
      if (b.hasAttribute('data-volver')) { diag('boton-volver-capa', null); cerrarRep(false, 'boton-volver-capa'); if (enCapa) window.parent.postMessage({ tezcatl: 'nesfliz-volver' }, location.origin); return; }
      if (b.hasAttribute('data-detener')) {
        if (rep.classList.contains('abierto') && !st.finAvisado) reportarProgreso(false);
        mando('detener').catch(function () {});
        return;
      }
      if (b.hasAttribute('data-rep-volver')) { cerrarRep(false, 'boton-rep-volver'); return; }
      if (b.hasAttribute('data-rep-toggle')) {
        var ac = video.paused ? 'play' : 'pause';
        if (requiereGesto && ac === 'play' && st.sesion && !st.sesion.pausado) {
          intentarPlay('gesto-local', 'Pulsa reproducir para habilitar el video.');
          return;
        }
        // Actúa ya sobre el <video> (dentro del gesto del usuario, sin esperar al sondeo),
        // y además manda el mando al servidor, que sigue siendo la autoridad.
        if (ac === 'play') intentarPlay('boton-toggle', 'No se pudo reproducir el video.');
        else { video.pause(); }
        mando(ac).catch(function () {});
        return;
      }
      if (b.hasAttribute('data-rep-anterior')) { mando('anterior').catch(function () {}); return; }
      if (b.hasAttribute('data-rep-siguiente')) {
        // En el último título no hay siguiente: no reiniciar el mismo capítulo.
        if (st.sesion && st.sesion.colaIndex >= (st.sesion.cola || []).length - 1) { avanzarSiguiente('boton-barra'); return; }
        mando('siguiente').catch(function () {});
        return;
      }
    });

    // Enter/Espacio en un botón enfocado → activa el clic (webOS y controles).
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      var b = document.activeElement;
      if (b && b.tagName === 'BUTTON' && raiz.contains(b)) { e.preventDefault(); e.stopPropagation(); b.click(); }
    });

    // Navegación espacial con flechas (control de TV).
    document.addEventListener('keydown', function (e) {
      var dirs = { ArrowLeft: 'l', ArrowRight: 'r', ArrowUp: 'u', ArrowDown: 'd' }, dir = dirs[e.key], tgt = e.target;
      if (!dir || (tgt && /^(INPUT|TEXTAREA|VIDEO)$/.test(tgt.tagName))) return;
      var list = [].slice.call(raiz.querySelectorAll('button,input,video')).filter(function (x) { return x.offsetParent !== null && !x.disabled && x.getClientRects().length; });
      if (!list.length) return;
      var active = document.activeElement, rect = active && active.getBoundingClientRect ? active.getBoundingClientRect() : { left: 0, top: 0, width: 0, height: 0 };
      var ax = rect.left + rect.width / 2, ay = rect.top + rect.height / 2, best = null, dist = Infinity;
      list.forEach(function (x) {
        if (x === active) return;
        var r = x.getBoundingClientRect(), dx = r.left + r.width / 2 - ax, dy = r.top + r.height / 2 - ay;
        if (!(dir === 'l' ? dx < -4 : dir === 'r' ? dx > 4 : dir === 'u' ? dy < -4 : dy > 4)) return;
        var d = (dir === 'l' || dir === 'r') ? Math.abs(dx) + Math.abs(dy) * 2.5 : Math.abs(dy) + Math.abs(dx) * 2.5;
        if (d < dist) { dist = d; best = x; }
      });
      if (best) { e.preventDefault(); e.stopPropagation(); best.focus(); if (best.scrollIntoView) best.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
    }, true);

    // Atrás: cierra lo de encima; al final, vuelve a la vista.
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape' && e.key !== 'Backspace' && e.key !== 'GoBack' && e.key !== 'BrowserBack' && e.keyCode !== 461 && e.keyCode !== 10009) return;
      if (e.key === 'Backspace' && /^(INPUT|TEXTAREA)$/.test((e.target || {}).tagName || '')) return;
      e.preventDefault();
      diag('tecla-atras', { key: e.key, keyCode: e.keyCode, repAbierto: rep.classList.contains('abierto'), detalle: !!st.detalle });
      if (st.calActual) return calificar('omitir');
      if (st.sigVisible) return cancelarSiguiente();
      if (cargaSesion || rep.classList.contains('abierto')) return cerrarRep(false, 'tecla-atras');
      if (st.detalle) return volverInicio();
      if (enCapa) window.parent.postMessage({ tezcatl: 'nesfliz-volver' }, location.origin);
    });

    cargarCatalogo();
    consultarSesion();
    // Calificaciones que quedaron pendientes de otra sesión (ventana estilo Netflix).
    pedir(API + 'calificaciones/pendientes', { timeoutMs: 8000 }).then(function (r) {
      if (r && r.pendientes && r.pendientes.length && !rep.classList.contains('abierto')) mostrarCalificaciones(r.pendientes);
    }).catch(function () {});
    return { recargar: cargarCatalogo, cerrar: cerrarRep };
  }

  window.TezcatlNesfliz = { montar: montar };
})();
