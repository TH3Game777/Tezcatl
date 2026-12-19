/* Tezcatl · YouTube, módulo compartido por las pantallas.
   Uso directo:  TezcatlYouTube.montar(elemento, { pantalla: 'comedor', remoto: false, silencio: false })
   O como página: /t/youtube.html?pantalla=sala (lista para abrir en la capa/iframe de cualquier vista).
   Requiere nucleo.js (Tezcatl.pedir, Tezcatl.esc) y youtube.css. El reproductor es el oficial de YouTube
   (IFrame API); los videos que no permiten incrustarse muestran «Ver en YouTube» en la miniatura. */
(function () {
  var esc = function (t) { return Tezcatl.esc(t); };
  var pedir = function (u, o) { return Tezcatl.pedir(u, o); };
  var API = '/t/api/youtube/';

  // ------------------------------------------------------------ utilidades de formato
  function duracion(s) {
    s = Math.round(s || 0); if (!s) return '';
    var h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60;
    return (h ? h + ':' + (m < 10 ? '0' : '') : '') + m + ':' + (x < 10 ? '0' : '') + x;
  }
  function hace(iso) {
    if (!iso) return '';
    var d = (Date.now() - Date.parse(iso)) / 1000;
    if (d < 3600) return 'hace ' + Math.max(1, Math.round(d / 60)) + ' min';
    if (d < 86400) return 'hace ' + Math.round(d / 3600) + ' h';
    if (d < 86400 * 30) return 'hace ' + Math.round(d / 86400) + ' d';
    return new Date(iso).toLocaleDateString('es-CO', { timeZone: 'America/Bogota', day: 'numeric', month: 'short', year: 'numeric' });
  }

  // ------------------------------------------------------------ IFrame API de YouTube (se carga una sola vez)
  var apiLista = null;
  function cargarApi() {
    if (window.YT && window.YT.Player) return Promise.resolve(window.YT);
    if (apiLista) return apiLista;
    apiLista = new Promise(function (ok, mal) {
      var previo = window.onYouTubeIframeAPIReady;
      var s = document.createElement('script');
      function limpiar() {
        clearTimeout(plazo);
        s.onerror = null;
        if (window.onYouTubeIframeAPIReady === listo) window.onYouTubeIframeAPIReady = previo;
      }
      function listo() { limpiar(); ok(window.YT); if (previo) previo(); }
      function fallar() {
        limpiar(); s.remove(); apiLista = null;
        mal(new Error('El reproductor de YouTube no respondió.'));
      }
      var plazo = setTimeout(fallar, 12000);
      window.onYouTubeIframeAPIReady = listo;
      s.src = 'https://www.youtube.com/iframe_api';
      s.onerror = fallar;
      document.head.appendChild(s);
    });
    return apiLista;
  }

  function montar(raiz, op) {
    op = op || {};
    var pantalla = op.pantalla || '';
    var estado = { info: null, vista: null, pila: [], videos: {}, siguiente: null, reproductor: null, actual: null, guardado: 0, temporizador: null, intentoVideo: null, plazoVideo: null, necesitaReintento: false };
    raiz.classList.add('yt'); if (op.remoto) raiz.classList.add('remoto');
    raiz.style.position = raiz.style.position || 'relative';
    var ui = window.ColeccionVideo;
    raiz.innerHTML = ui.cabecera(pantalla) +
      '<div class="yt-reproductor">' +
        '<div class="yt-pantalla"><div class="yt-video"></div>' +
          '<div class="yt-aviso"><b>Este video no se puede ver dentro de Tezcatl</b><span>Su dueño solo permite verlo en YouTube.</span>' +
          '<button data-foco class="primario oculto" data-accion="reintentar-video">Reintentar</button>' +
          '<button data-foco data-accion="abrir-fuera">Ver en YouTube</button></div></div>' +
        '<div class="yt-controles">' +
          '<button data-foco data-accion="cerrar">✕ Volver</button>' +
          '<button data-foco data-accion="atras">⟲ 15 s</button>' +
          '<button data-foco data-accion="pausa">⏯</button>' +
          '<button data-foco data-accion="adelante">15 s ⟳</button>' +
          '<div class="t"><b></b><span></span></div>' +
          '<div class="yt-cuenta"></div>' +
          '<button data-foco data-accion="achicar" title="Seguir viendo mientras navega">▭ Achicar</button>' +
          '<button data-foco data-accion="agrandar" title="Volver al video con sus controles">⤢ Agrandar</button>' +
          '<button data-foco data-accion="abrir-fuera">YouTube ↗</button>' +
        '</div>' +
      '</div><div class="yt-dialogo oculto"></div><div class="yt-mensaje oculto" role="status"></div>';
    var cuenta = ui.cuenta(raiz, estado, pantalla, refrescarEstado);
    var cuerpo = raiz.querySelector('.yt-cuerpo');
    var rep = raiz.querySelector('.yt-reproductor');

    function nota(html) { cuerpo.innerHTML = '<p class="yt-nota">' + html + '</p>'; }
    function marcarPestana(p) {
      Array.prototype.forEach.call(raiz.querySelectorAll('[data-pest]'), function (b) { b.classList.toggle('activo', b.getAttribute('data-pest') === p); });
    }
    // Aviso arriba cuando el permiso de Google venció o vence pronto (app «en prueba»: cada 7 días).
    function pintarAlerta() {
      var i = estado.info || {}, caja = raiz.querySelector('.yt-alerta');
      var html = i.vencido ? 'El permiso de Google venció. Tu historial local sigue disponible. ' :
        !i.conectado ? 'Sin conexión con tu cuenta. Puedes consultar tu historial local. ' :
        i.porVencer ? 'Revisa el permiso de Google para mantener tus canales al día. ' : '';
      if (html) html += '<button data-foco data-accion="opciones">Conexión</button>';
      caja.innerHTML = html; caja.classList.toggle('oculto', !html);
    }
    // Pestañas visibles según la administración (data/youtube-admin.json, por pantalla o global).
    var PESTANAS = ['portada', 'novedades', 'suscripciones', 'listas', 'historial', 'buscar'];
    function pestanasPermitidas() {
      var i = (estado.info && estado.info.ajustes) || {};
      var p = i.pestanas || {};
      var out = {};
      PESTANAS.forEach(function (k) { out[k] = p[k] !== false; });
      return out;
    }
    function aplicarPestanas() {
      var ok = pestanasPermitidas();
      Array.prototype.forEach.call(raiz.querySelectorAll('[data-pest]'), function (b) {
        b.classList.toggle('oculto', !ok[b.getAttribute('data-pest')]);
      });
      raiz.querySelector('.yt-buscar').classList.toggle('oculto', !ok.buscar);
      raiz.querySelector('[data-accion="gustan"]').classList.toggle('oculto', !ok.listas);
      return ok;
    }
    var cargaEstado = null;
    function refrescarEstado() {
      if (cargaEstado) return cargaEstado;
      cargaEstado = pedir(API + 'estado?pantalla=' + encodeURIComponent(pantalla), { timeoutMs: 8000 }).then(function (i) {
        var anterior = estado.info;
        cargaEstado = null; estado.info = i; pintarAlerta(); aplicarPestanas();
        raiz.querySelector('.yt-titulo h1').textContent = i.coleccion || 'Videos';
        if (anterior && estado.vista && estado.vista.tipo === 'portada' && !estado.actual &&
            (anterior.revision !== i.revision || anterior.conectado !== i.conectado || JSON.stringify(anterior.ajustes) !== JSON.stringify(i.ajustes))) ir('portada');
        return i;
      }, function (e) { cargaEstado = null; throw e; });
      return cargaEstado;
    }
    function sinCuenta() {
      var i = estado.info || {};
      if (i.vencido) return 'El permiso de YouTube venció. En el PC abra <b>' + esc(i.enlaceConectar) + '</b> y autorice de nuevo. Mientras tanto está su <b>Historial</b>.';
      if (!i.configurado) return 'Todavía no hay credenciales de Google. Mientras tanto está su <b>Historial</b> (lo que vea aquí y lo importado de Takeout).';
      return 'Falta autorizar su cuenta de Google una vez: en el PC abra <b>' + esc(i.enlaceConectar || 'http://127.0.0.1:4195/t/api/youtube/conectar') + '</b>.';
    }

    // ---------------------------------------------------------- tarjetas
    function tarjeta(v) {
      estado.videos[v.id] = v;
      var p = v.progreso || (v.segundos ? { segundos: v.segundos, duracion: v.duracion, terminado: v.terminado } : null);
      var pct = p && p.duracion ? Math.min(100, Math.round((p.terminado ? 1 : p.segundos / p.duracion) * 100)) : 0;
      var meta = v.ultimaVez ? 'visto ' + hace(v.ultimaVez) + (v.veces > 1 ? ' · ' + v.veces + ' veces' : '') : hace(v.publicado);
      return '<button data-foco class="yt-tarjeta" data-video="' + esc(v.id) + '">' +
        '<div class="yt-mini"><img alt="" loading="lazy" src="' + esc(v.miniatura) + '">' +
          (v.vivo ? '<span class="vivo">EN VIVO</span>' : '') +
          (v.duracion ? '<span class="dur">' + duracion(v.duracion) + '</span>' : '') +
          (pct ? '<span class="prog"><i style="width:' + pct + '%"></i></span>' : '') +
          (v.embebible === false ? '<span class="fuera">Ver en YouTube ↗<small>no se puede ver aquí</small></span>' : '') +
        '</div>' +
        '<div class="yt-info"><b>' + esc(v.titulo) + '</b><span>' + esc(v.canal) + (meta ? ' · ' + esc(meta) : '') + '</span></div></button>';
    }
    function rejilla(titulo, videos, extra) {
      if (!videos.length) return '<div class="yt-sub"><h2>' + esc(titulo) + '</h2>' + (extra || '') + '</div><p class="yt-nota">No hay videos aquí.</p>';
      return '<div class="yt-sub"><h2>' + esc(titulo) + '</h2>' + (extra || '') + '</div><div class="yt-rejilla">' + videos.map(tarjeta).join('') + '</div>' +
        (estado.siguiente != null ? '<button data-foco class="yt-mas" data-accion="mas">Ver más</button>' : '');
    }

    // ---------------------------------------------------------- vistas
    function alCargar(url, pintar, timeoutMs) {
      var vista = estado.vista;
      return pedir(url, { timeoutMs: timeoutMs }).then(function (r) { if (estado.vista === vista) pintar(r); });
    }
    function cargarNovedades() {
      return alCargar(API + 'novedades', function (r) {
        estado.siguiente = null;
        var parcial = r.parcial ? '<div class="yt-incompleto"><p role="status">Algunos canales no respondieron. Estas son las novedades disponibles.</p>' +
          '<button data-foco data-accion="reintentar-novedades">Reintentar</button></div>' : '';
        cuerpo.innerHTML = rejilla('Novedades de tus canales', r.videos, parcial);
      }, 45000);
    }
    function pintarPortada(r) {
      var v = r.destacado;
      if (v) estado.videos[v.id] = v;
      cuerpo.innerHTML = (v ? ui.hero(v, r.continuar, duracion) : '') +
        (r.parcial ? '<p class="yt-incompleto">Algunos canales no respondieron. <button data-foco data-accion="reintentar">Reintentar</button></p>' : '') +
        r.filas.map(function (f) { return ui.carrusel(f, tarjeta); }).join('') +
        (!v ? '<p class="yt-nota">Todavía no hay videos para esta selección. Revisa tus canales o el historial.</p>' : '') +
        '<p class="yt-origen">Selección y progreso de Tezcatl · Videos de YouTube</p>';
      if (v) cuenta.consultar(v.id);
      actualizarFlechas();
    }
    function actualizarFlechas() {
      Array.prototype.forEach.call(cuerpo.querySelectorAll('.yt-carrusel'), function (c) {
        c.parentNode.classList.toggle('completa', c.scrollWidth <= c.clientWidth + 1);
      });
    }
    window.addEventListener('resize', actualizarFlechas);
    function portada() {
      var ruta = API + 'portada?pantalla=' + encodeURIComponent(pantalla);
      var vista = estado.vista, local = false, lista = false;
      if (!estado.info.conectado || !pestanasPermitidas().novedades) return alCargar(ruta + '&local=1', pintarPortada);
      var primer = alCargar(ruta + '&local=1', function (r) {
        if (lista || !r.destacado) return;
        local = true; pintarPortada(r);
        cuerpo.insertAdjacentHTML('afterbegin', '<p class="yt-cargando">Buscando novedades…</p>');
      }).catch(function () {});
      return alCargar(ruta, function (r) {
        lista = true;
        if (estado.actual || cuerpo.scrollTop > 50) {
          estado.actualizarPortada = true;
          var aviso = cuerpo.querySelector('.yt-cargando');
          if (aviso) aviso.innerHTML = '<button data-foco data-accion="reintentar">Ver novedades</button>';
          return;
        }
        pintarPortada(r);
      }, 48000).catch(function (e) {
        return primer.then(function () {
          if (estado.vista !== vista) return;
          if (!local) throw e;
          var aviso = cuerpo.querySelector('.yt-cargando');
          if (aviso) aviso.innerHTML = 'Sin novedades. <button data-foco data-accion="reintentar">Reintentar</button>';
          refrescarEstado().catch(function () {});
        });
      });
    }
    var vistas = {
      portada: portada,
      novedades: cargarNovedades,
      buscar: function (a) {
        if (!a.q) { nota('Escribe en el buscador para encontrar videos.'); raiz.querySelector('.yt-buscar input').focus(); return Promise.resolve(); }
        return alCargar(API + 'buscar?q=' + encodeURIComponent(a.q), function (r) { estado.siguiente = r.siguiente; cuerpo.innerHTML = rejilla('Resultados: ' + a.q, r.videos); });
      },
      suscripciones: function () {
        return alCargar(API + 'suscripciones?todas=1', function (r) {
          var html = r.canales.map(function (c) { return '<button data-foco class="yt-canal" data-canal="' + esc(c.id) + '" data-nombre="' + esc(c.titulo) + '"><img alt="" src="' + esc(c.miniatura || '') + '"><span>' + esc(c.titulo) + '</span></button>'; }).join('');
          cuerpo.innerHTML = '<div class="yt-sub"><h2>Suscripciones (' + r.canales.length + ')</h2></div><div class="yt-canales">' + html + '</div>';
        });
      },
      canal: function (a) {
        return alCargar(API + 'canal/' + a.id, function (r) { estado.siguiente = r.siguiente; cuerpo.innerHTML = rejilla(a.nombre || 'Canal', r.videos, '<button data-foco data-accion="volver">← Volver</button>'); });
      },
      listas: function () {
        return alCargar(API + 'listas', function (r) {
          var html = r.listas.map(function (l) {
            var icono = l.id === 'megusta' ? ui.icono('like') : l.id === 'vertarde' ? ui.icono('abrir') : '';
            var sub = l.cantidad != null ? l.cantidad + ' videos' : l.id === 'megusta' ? 'Sus «Me gusta»' : l.id === 'vertarde' ? 'Su «Ver más tarde»' : '';
            return '<button data-foco class="yt-tarjeta" data-lista="' + esc(l.id) + '" data-nombre="' + esc(l.titulo) + '"><div class="yt-mini" style="background-image:url(\'' + esc(l.miniatura) + '\')">' + (icono ? '<span class="fuera">' + icono + '</span>' : '') + '</div><div class="yt-info"><b>' + esc(l.titulo) + '</b><span>' + esc(sub) + '</span></div></button>';
          }).join('');
          cuerpo.innerHTML = '<div class="yt-sub"><h2>Mis listas</h2></div><div class="yt-rejilla">' + html + '</div>';
        });
      },
      lista: function (a) {
        return alCargar(API + 'lista/' + a.id, function (r) { estado.siguiente = r.siguiente; cuerpo.innerHTML = rejilla(a.nombre || 'Lista', r.videos, '<button data-foco data-accion="volver">← Volver</button>'); });
      },
      historial: function (a) {
        var f = a.filtro || 'todos';
        return alCargar(API + 'historial?filtro=' + f + '&por=48&pagina=' + (a.pagina || 0), function (r) {
          var botones = ['todos', 'empezados', 'tezcatl'].map(function (x) { return '<button data-foco data-filtro="' + x + '" class="' + (x === f ? 'activo primario' : '') + '">' + { todos: 'Todo', empezados: 'Sin terminar', tezcatl: 'Visto aquí' }[x] + '</button>'; }).join('');
          var ultima = estado.info && estado.info.ultimaImportacion ? '<span class="yt-nota" style="padding:0">Takeout: ' + esc(hace(estado.info.ultimaImportacion.en)) + '</span>' : '';
          estado.siguiente = (a.pagina || 0) * 48 + r.videos.length < r.total ? (a.pagina || 0) + 1 : null;
          cuerpo.innerHTML = rejilla('Historial (' + r.total + ')', r.videos, botones + ultima);
        });
      }
    };
    var conCuenta = { novedades: 1, suscripciones: 1, canal: 1, listas: 1, lista: 1 };
    function mostrarError(e) {
      estado.necesitaReintento = true;
      nota(esc(e.name === 'TypeError' ? 'No se pudo conectar con Tezcatl.' : e.message) +
        ' <button data-foco data-accion="reintentar">Reintentar</button>');
    }
    function ir(tipo, args, apilar) {
      if (apilar && estado.vista) estado.pila.push(estado.vista);
      var vista = estado.vista = { tipo: tipo, args: args || {} };
      estado.necesitaReintento = false;
      marcarPestana({ canal: 'suscripciones', lista: 'listas', buscar: '' }[tipo] != null ? { canal: 'suscripciones', lista: 'listas', buscar: '' }[tipo] : tipo);
      cuerpo.scrollTop = 0;
      cuerpo.innerHTML = '<div class="yt-espera" role="status" aria-label="Cargando"><div></div><div></div><div></div></div>';
      var pideCuenta = conCuenta[tipo] || tipo === 'buscar';
      var info = pideCuenta && (!estado.info || !estado.info.conectado) ? refrescarEstado() : Promise.resolve(estado.info || {});
      return info.then(function (i) {
        if (estado.vista !== vista) return;
        if (conCuenta[tipo] && !i.conectado) return nota(sinCuenta());
        if (tipo === 'buscar' && !i.conectado && !i.clavePublica) return nota(sinCuenta());
        return vistas[tipo](vista.args).then(function () {
          if (estado.vista !== vista) return;
          if (estado.actual || vista.tipo === 'portada' && cuerpo.scrollTop > 50) return;
          cuerpo.scrollTop = 0;
          var p = cuerpo.querySelector('[data-video],[data-canal],[data-lista],[data-accion="reintentar-novedades"]');
          if (op.remoto && p) p.focus();
        });
      }).catch(function (e) {
        if (estado.vista !== vista) return;
        mostrarError(e);
        if (pideCuenta && estado.info) refrescarEstado().catch(function () {});
      });
    }
    function inicioElegido(i) {
      var p = (i.ajustes && i.ajustes.pestanas) || {};
      var ok = function (k) { return PESTANAS.indexOf(k) !== -1 && p[k] !== false; };
      if (op.inicio && ok(op.inicio)) return op.inicio;
      if (i.ajustes && i.ajustes.inicio && ok(i.ajustes.inicio)) return i.ajustes.inicio;
      var pref = 'portada';
      if (ok(pref)) return pref;
      return PESTANAS.filter(ok)[0] || 'historial';
    }
    function iniciarVista() {
      estado.necesitaReintento = false;
      nota('Cargando…');
      return refrescarEstado().then(function (i) {
        if (!estado.vista) return ir(inicioElegido(i), {});
      }).catch(function (e) { if (!estado.vista) mostrarError(e); });
    }
    function reintentar() {
      var vista = estado.vista;
      if (vista) return ir(vista.tipo, vista.args);
      return iniciarVista();
    }
    function reintentarNovedades(boton) {
      var vista = estado.vista;
      boton.disabled = true; boton.textContent = 'Reintentando…';
      cargarNovedades().then(function () {
        if (estado.vista !== vista || !op.remoto) return;
        var p = cuerpo.querySelector('[data-accion="reintentar-novedades"],[data-video]');
        if (p) p.focus();
      }).catch(function () {
        if (estado.vista !== vista) return;
        boton.disabled = false; boton.textContent = 'Reintentar';
        cuerpo.querySelector('.yt-incompleto p').textContent = 'No se pudieron actualizar las novedades. Puede seguir usando los videos disponibles.';
        if (op.remoto) boton.focus();
      });
    }
    function mas() {
      var v = estado.vista; if (!v || estado.siguiente == null) return;
      var boton = cuerpo.querySelector('.yt-mas');
      if (boton) { if (boton.disabled) return; boton.disabled = true; boton.textContent = 'Cargando…'; }
      var u = v.tipo === 'historial' ? API + 'historial?filtro=' + (v.args.filtro || 'todos') + '&por=48&pagina=' + estado.siguiente
        : v.tipo === 'buscar' ? API + 'buscar?q=' + encodeURIComponent(v.args.q) + '&pagina=' + estado.siguiente
        : v.tipo === 'canal' ? API + 'canal/' + v.args.id + '?pagina=' + estado.siguiente
        : API + 'lista/' + v.args.id + '?pagina=' + estado.siguiente;
      pedir(u).then(function (r) {
        if (estado.vista !== v) return;
        if (v.tipo === 'historial') estado.siguiente = estado.siguiente * 48 + r.videos.length < r.total ? estado.siguiente + 1 : null;
        else estado.siguiente = r.siguiente;
        var rej = cuerpo.querySelector('.yt-rejilla');
        var antes = rej.children.length;
        rej.insertAdjacentHTML('beforeend', r.videos.map(tarjeta).join(''));
        if (boton) { if (estado.siguiente == null) boton.remove(); else { boton.disabled = false; boton.textContent = 'Ver más'; } }
        if (rej.children[antes]) rej.children[antes].focus();
      }).catch(function (e) { if (boton) { boton.disabled = false; boton.textContent = e.message; } });
    }

    // ---------------------------------------------------------- reproductor
    function guardar(final) {
      var p = estado.reproductor, v = estado.actual;
      if (!p || !v || !p.getCurrentTime || !estado.iniciado) return;
      var seg = p.getCurrentTime() || 0, dur = p.getDuration() || v.duracion || 0;
      if (!final && Math.abs(seg - estado.guardado) < 3) return;
      estado.guardado = seg;
      v.progreso = { segundos: seg, duracion: dur, terminado: dur > 0 && seg / dur > 0.92 };
      estado.ultimoGuardado = pedir(API + 'visto', { cuerpo: { id: v.id, titulo: v.titulo, canal: v.canal, canalId: v.canalId, segundos: seg, duracion: dur, pantalla: pantalla, embebible: true } }).catch(function () { cuenta.avisar('No se pudo guardar el avance en el PC.', true); });
    }
    function abrirFuera(v) {
      var p = v.progreso || v;
      var url = 'https://www.youtube.com/watch?v=' + v.id + (p.segundos > 30 && !p.terminado ? '&t=' + Math.floor(p.segundos) + 's' : '');
      var a = document.createElement('a'); a.href = url; a.target = '_blank'; a.rel = 'noopener';
      document.body.appendChild(a); a.click(); a.remove();
    }
    function noSePuede(v, titulo, detalle, temporal) {
      var aviso = rep.querySelector('.yt-aviso');
      var retry = aviso.querySelector('[data-accion="reintentar-video"]');
      var fuera = aviso.querySelector('[data-accion="abrir-fuera"]');
      aviso.querySelector('b').textContent = titulo || 'Este video no se puede ver dentro de Tezcatl';
      aviso.querySelector('span').textContent = detalle || 'Su dueño solo permite verlo en YouTube.';
      retry.classList.toggle('oculto', !temporal);
      fuera.classList.toggle('primario', !temporal);
      aviso.style.backgroundImage = 'url(\'' + v.miniatura + '\')';
      aviso.classList.add('visible');
      (temporal ? retry : fuera).focus();
      if (!titulo) {
        v.embebible = false;
        pedir(API + 'visto', { cuerpo: { id: v.id, titulo: v.titulo, canal: v.canal, canalId: v.canalId, embebible: false, sinVista: true } }).catch(function () {});
      }
    }
    function desmontarReproductor() {
      estado.intentoVideo = null;
      clearTimeout(estado.plazoVideo);
      clearInterval(estado.temporizador);
      var p = estado.reproductor; estado.reproductor = null;
      try { if (p) p.destroy(); } catch (e) {}
    }
    function abrirVideo(v) {
      if (typeof v === 'string') v = estado.videos[v] || { id: v, titulo: '', canal: '', miniatura: 'https://i.ytimg.com/vi/' + v + '/mqdefault.jpg' };
      if (v.embebible === false || cuenta.fuera()) { cerrarVideo(); return abrirFuera(v); }
      cerrarVideo();
      rep.classList.remove('mini');
      estado.actual = v; estado.guardado = 0; estado.iniciado = false;
      rep.querySelector('.yt-cuenta').innerHTML = ui.acciones(v.id, true); cuenta.consultar(v.id);
      rep.querySelector('.t b').textContent = v.titulo || 'YouTube';
      rep.querySelector('.t span').textContent = v.canal || '';
      rep.querySelector('.yt-aviso').classList.remove('visible');
      rep.classList.add('abierto');
      document.body.setAttribute('data-sin-reposo', '');
      var p = v.progreso || (v.segundos ? { segundos: v.segundos, terminado: v.terminado } : null);
      var inicio = p && !p.terminado && p.segundos > 30 ? Math.floor(p.segundos - 3) : 0;
      var caja = rep.querySelector('.yt-pantalla');
      var lugar = document.createElement('div'); lugar.className = 'yt-video';
      var anterior = caja.querySelector('.yt-video, iframe');
      if (anterior) caja.replaceChild(lugar, anterior);
      else caja.insertBefore(lugar, caja.querySelector('.yt-aviso'));
      estado.intentoVideo = lugar;
      function falloTemporal(titulo) {
        if (estado.intentoVideo !== lugar) return;
        desmontarReproductor();
        noSePuede(v, titulo, 'Puede volver a intentar la reproducción desde aquí.', true);
      }
      cargarApi().then(function (YT) {
        if (estado.intentoVideo !== lugar) return;
        estado.plazoVideo = setTimeout(function () { falloTemporal('El video tardó demasiado en cargar.'); }, 15000);
        var registrado = false;
        estado.reproductor = new YT.Player(lugar, {
          videoId: v.id, width: '100%', height: '100%',
          playerVars: { autoplay: 1, start: inicio, rel: 0, playsinline: 1, modestbranding: 1, origin: location.origin, hl: 'es' },
          events: {
            onReady: function (e) {
              if (estado.intentoVideo !== lugar) return;
              clearTimeout(estado.plazoVideo);
              if (op.silencio) e.target.mute();
              e.target.playVideo();
              var b = rep.querySelector('[data-accion="pausa"]'); if (op.remoto && b) b.focus();
            },
            onStateChange: function (e) {
              if (estado.intentoVideo !== lugar) return;
              if (e.data === YT.PlayerState.PLAYING && !registrado) { registrado = true; estado.iniciado = true; guardar(true); }
              if (e.data === YT.PlayerState.PAUSED || e.data === YT.PlayerState.ENDED) guardar(true);
            },
            // 101/150: el dueño no permite incrustarlo. 153: falta el Referer (configuración de la página).
            onError: function (e) {
              if (estado.intentoVideo !== lugar) return;
              clearTimeout(estado.plazoVideo);
              if (e.data === 101 || e.data === 150) noSePuede(v);
              else if (e.data === 100) noSePuede(v, 'Este video ya no existe o es privado.', ' ');
              else if (e.data === 5) falloTemporal('YouTube no pudo cargar este video.');
              else noSePuede(v, 'YouTube no pudo reproducir este video aquí (código ' + e.data + ').', 'Puede intentarlo en YouTube.');
            }
          }
        });
        estado.temporizador = setInterval(function () { if (estado.reproductor && estado.reproductor.getPlayerState && estado.reproductor.getPlayerState() === 1) guardar(false); }, 15000);
      }).catch(function () { falloTemporal('El reproductor de YouTube no respondió.'); });
    }
    function cerrarVideo() {
      if (!estado.actual) return;
      guardar(true);
      desmontarReproductor();
      var v = estado.actual;
      estado.actual = null;
      rep.classList.remove('abierto'); rep.classList.remove('mini');
      document.body.removeAttribute('data-sin-reposo');
      // Se repinta la tarjeta para mostrar el progreso nuevo.
      var selector = '[data-video="' + v.id + '"]';
      Array.prototype.forEach.call(cuerpo.querySelectorAll('.yt-tarjeta' + selector), function (t) {
        t.insertAdjacentHTML('afterend', tarjeta(v)); t.remove();
      });
      var t = cuerpo.querySelector(selector); if (t) t.focus();
      if (estado.vista && estado.vista.tipo === 'portada' && (estado.iniciado || estado.actualizarPortada)) {
        estado.actualizarPortada = false;
        Promise.resolve(estado.ultimoGuardado).then(function () { if (!estado.actual && estado.vista.tipo === 'portada') ir('portada'); });
      }
    }
    function saltar(s) { var p = estado.reproductor; if (p && p.getCurrentTime) p.seekTo(Math.max(0, p.getCurrentTime() + s), true); }
    function pausa() { var p = estado.reproductor; if (!p || !p.getPlayerState) return; if (p.getPlayerState() === 1) p.pauseVideo(); else p.playVideo(); }

    // ---------------------------------------------------------- eventos
    raiz.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b || !raiz.contains(b)) return;
      var accion = b.getAttribute('data-accion');
      if (accion === 'menu') { raiz.classList.toggle('menu'); if (raiz.classList.contains('menu')) raiz.querySelector('[data-pest]').focus(); return; }
      raiz.classList.remove('menu');
      if (cuenta.actuar(b, accion)) return;
      if (accion === 'gustan') return ir('lista', { id: 'megusta', nombre: 'Me gusta' }, true);
      if (accion === 'todas') return ir('novedades', {}, true);
      if (accion === 'siguiente' || accion === 'anterior') {
        var carrusel = b.closest('.yt-fila').querySelector('.yt-carrusel');
        carrusel.scrollLeft += (accion === 'siguiente' ? 1 : -1) * carrusel.clientWidth; return;
      }
      if (b.getAttribute('data-lista') === 'vertarde') return window.open('https://www.youtube.com/playlist?list=WL', '_blank', 'noopener');
      if (b.hasAttribute('data-pest')) { estado.pila = []; return ir(b.getAttribute('data-pest'), {}); }
      if (b.hasAttribute('data-video')) return abrirVideo(b.getAttribute('data-video'));
      if (b.hasAttribute('data-canal')) return ir('canal', { id: b.getAttribute('data-canal'), nombre: b.getAttribute('data-nombre') }, true);
      if (b.hasAttribute('data-lista')) return ir('lista', { id: b.getAttribute('data-lista'), nombre: b.getAttribute('data-nombre') }, true);
      if (b.hasAttribute('data-filtro')) return ir('historial', { filtro: b.getAttribute('data-filtro') });
      var a = b.getAttribute('data-accion');
      if (a === 'mas') mas();
      else if (a === 'reintentar') reintentar();
      else if (a === 'reintentar-novedades') reintentarNovedades(b);
      else if (a === 'reintentar-video' && estado.actual) abrirVideo(estado.actual);
      else if (a === 'volver') volver();
      else if (a === 'cerrar') cerrarVideo();
      else if (a === 'atras') saltar(-15);
      else if (a === 'adelante') saltar(15);
      else if (a === 'pausa') pausa();
      else if (a === 'achicar') achicar(true);
      else if (a === 'agrandar') achicar(false);
      else if (a === 'abrir-fuera' && estado.actual) { var v = estado.actual; guardar(true); if (estado.reproductor && estado.reproductor.pauseVideo) estado.reproductor.pauseVideo(); abrirFuera(v); }
    });
    raiz.querySelector('.yt-buscar').addEventListener('submit', function (e) {
      e.preventDefault();
      var q = raiz.querySelector('.yt-buscar input').value.trim();
      if (q) { raiz.querySelector('.yt-buscar input').blur(); estado.pila = []; ir('buscar', { q: q }); }
    });
    // Volver: cierra el video, luego regresa de canal/lista a la vista anterior. Devuelve false si no había a dónde.
    // Ventanita (C8, aprobado el 8 dic 2026): el video sigue abajo a la derecha mientras se navega por YouTube.
    function achicar(si) {
      if (!estado.actual) return;
      rep.classList.toggle('mini', !!si);
      var b = rep.querySelector(si ? '[data-accion="agrandar"]' : '[data-accion="pausa"]'); if (b) b.focus();
    }
    function volver() {
      if (cuenta.cerrar()) return true;
      if (raiz.classList.contains('menu')) { raiz.classList.remove('menu'); raiz.querySelector('[data-accion="menu"]').focus(); return true; }
      // Atrás con el video grande lo achica; con la ventanita, sigue regresando por canales y listas.
      if (estado.actual && !rep.classList.contains('mini')) { achicar(true); return true; }
      if (estado.pila.length) { var v = estado.pila.pop(); estado.vista = null; ir(v.tipo, v.args); return true; }
      return false;
    }
    document.addEventListener('keydown', function (e) {
      var k = e.key;
      if (k === 'MediaPlayPause' || k === 'MediaPlay' || k === 'MediaPause') { pausa(); e.preventDefault(); }
      else if (k === 'MediaFastForward' || k === 'MediaTrackNext') { saltar(15); e.preventDefault(); }
      else if (k === 'MediaRewind' || k === 'MediaTrackPrevious') { saltar(-15); e.preventDefault(); }
      else if (k === 'Escape' || k === 'GoBack' || k === 'BrowserBack' || (k === 'Backspace' && !/INPUT|TEXTAREA/.test(e.target.tagName))) {
        if (volver()) { e.preventDefault(); e.stopImmediatePropagation(); }
        else if (window.parent !== window) { window.parent.postMessage({ tezcatl: 'youtube-volver' }, location.origin); e.preventDefault(); e.stopImmediatePropagation(); }
      }
    }, true);
    window.addEventListener('pagehide', function () { guardar(true); });
    raiz.addEventListener('error', function (e) {
      if (e.target.tagName === 'IMG' && !e.target.hasAttribute('data-respaldo')) {
        e.target.setAttribute('data-respaldo', ''); e.target.src = '/t/coleccion/icon.svg';
      }
    }, true);

    // ---------------------------------------------------------- arranque
    function siNecesitaReintento() { if (estado.necesitaReintento) reintentar(); }
    window.addEventListener('focus', function () { if (estado.info) refrescarEstado().catch(function () {}); });
    window.addEventListener('online', siNecesitaReintento);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) siNecesitaReintento(); });
    iniciarVista();
    setInterval(function () { refrescarEstado().catch(function () {}); }, 10 * 60000);
    return { abrirVideo: abrirVideo, cerrarVideo: cerrarVideo, volver: volver, ir: ir };
  }

  window.TezcatlYouTube = { montar: montar };
})();
