/* Interfaz de Colección. Los iconos de navegación se dibujan aquí y funcionan sin red. */
(function () {
  'use strict';
  var esc = Tezcatl.esc, pedir = Tezcatl.pedir, API = '/t/api/youtube/';
  var trazos = {
    portada: 'M3 10 12 3l9 7v11h-6v-7H9v7H3Z',
    novedades: 'M2 5h20v14H2z M9 9l6 3-6 3Z',
    suscripciones: 'M3 8h18v13H3z M5 5h14 M8 2h8 M10 12l4 2-4 2Z',
    historial: 'M3 5v5h5 M3 10a9 9 0 1 1 1 7 M12 7v6l4 2',
    listas: 'M3 5h16 M3 11h9 M3 17h7 M16 12l6 4-6 4Z',
    buscar: 'M17 17l5 5 M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0',
    menu: 'M3 6h18M3 12h18M3 18h18',
    continuar: 'M6 3l14 9-14 9Z',
    like: 'M7 10v11H3V10ZM7 10l5-7c2 0 3 1 2 5l-.3 2H20q2 0 1 4l-2 6q-.3 1-2 1H7',
    guardar: 'M5 4q0-1 1-1h12q1 0 1 1v17l-7-5-7 5Z',
    siguiente: 'M9 5l7 7-7 7', anterior: 'M15 5l-7 7 7 7',
    abrir: 'M10 5H4v15h15v-6 M12 12l9-9 M14 3h7v7',
    ajustes: 'M3 7h5m5 0h8M3 17h10m5 0h3M13 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0M18 17a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0',
    cerrar: 'M5 5l14 14M5 19 19 5', pantalla: 'M2 4h20v13H2zM8 21h8M12 17v4'
  };
  function icono(n) {
    return '<svg class="yt-ico ' + n + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + trazos[n === 'dislike' ? 'like' : n] + '"/></svg>';
  }
  function boton(a, titulo, glifo, mas) {
    return '<button data-foco type="button" data-accion="' + a + '" aria-label="' + esc(titulo) + '" title="' + esc(titulo) + '" ' + (mas || '') + '>' + icono(glifo || a) + '</button>';
  }
  function cabecera(pantalla) {
    var nombres = { sala: 'Sala', cocina: 'Cocina', comedor: 'Comedor', tvsnes: 'TV SNES', tvviejo: 'TV', tvhabitacion: 'Habitación', pc: 'PC' };
    var tabs = { portada: 'Inicio', novedades: 'Novedades', suscripciones: 'Suscripciones', listas: 'Mis listas', historial: 'Historial' };
    return '<aside class="yt-barra"><div class="yt-marca"><img width="40" height="40" src="/t/coleccion/icon.svg" alt=""><div><strong>Tezcatl</strong><small>Videos</small></div></div>' +
      '<nav aria-label="Biblioteca">' + Object.keys(tabs).map(function (k) {
        return '<button data-foco data-pest="' + k + '">' + icono(k) + tabs[k] + '</button>';
      }).join('') + '<button data-foco data-accion="gustan">' + icono('like') + 'Me gusta</button></nav>' +
      '<div class="yt-pie"><button data-foco data-accion="opciones">' + icono('ajustes') + 'Preferencias</button>' +
      '<a class="yt-fuente" href="https://www.youtube.com/" target="_blank" rel="noopener" data-foco><img src="/t/coleccion/youtube-22.png" height="22" alt="">YouTube' + icono('abrir') + '</a></div></aside>' +
      '<div class="yt-main"><header class="yt-cab">' + boton('menu', 'Menú') +
      '<div class="yt-titulo"><small>Mi colección</small><h1></h1></div>' +
      '<form class="yt-buscar">' + icono('buscar') + '<input data-foco type="search" enterkeyhint="search" placeholder="Buscar en YouTube" aria-label="Buscar en YouTube"><button data-foco aria-label="Buscar">' + icono('siguiente') + '</button></form>' +
      '<span class="yt-equipo">' + icono('pantalla') + esc(nombres[pantalla] || 'PC') + '</span>' +
      '<button data-foco class="yt-avatar" data-accion="opciones" aria-label="Preferencias de reproducción">M</button></header>' +
      '<div class="yt-alerta oculto"></div><main class="yt-cuerpo"></main></div>';
  }
  function acciones(id, compactas) {
    var etiqueta = compactas ? '' : '<span>Me gusta</span>';
    return '<div class="yt-acciones" data-para="' + esc(id) + '">' +
      '<button data-foco data-accion="like" aria-label="Me gusta" title="Me gusta" aria-pressed="false">' + icono('like') + etiqueta + '</button>' +
      boton('dislike', 'No me gusta', null, 'aria-pressed="false"') +
      '<button data-foco data-accion="guardar" aria-label="Guardar en una lista" title="Guardar en una lista">' + icono('guardar') + (compactas ? '' : '<span>Guardar</span>') + '</button></div>';
  }
  function hero(v, continuar, duracion) {
    var p = v.progreso || v, seg = Math.round(p.segundos || 0), dur = p.duracion || v.duracion;
    var progreso = continuar && dur ? '<div class="yt-tiempo"><progress value="' + seg + '" max="' + dur + '"></progress>' + duracion(seg) + ' / ' + duracion(dur) + '</div>' : '';
    return '<article class="yt-hero"><div class="yt-foto"><img alt="" src="' + esc(v.portada || 'https://i.ytimg.com/vi/' + v.id + '/hqdefault.jpg') + '"></div>' +
      '<div class="yt-resumen"><small>' + (continuar ? 'Continuar viendo' : v.ultimaVez ? 'Volver a ver' : 'Destacado') + '</small>' +
      '<h2 title="' + esc(v.titulo) + '">' + esc(v.titulo) + '</h2><p>' + esc(v.canal || 'YouTube') +
      (!continuar && dur ? ' · ' + duracion(dur) : '') + '</p>' + progreso +
      '<div class="yt-fila-acciones"><button data-foco class="primario" data-video="' + esc(v.id) + '">' +
      icono(v.embebible === false ? 'abrir' : 'continuar') + (v.embebible === false ? 'YouTube' : continuar ? 'Continuar' : 'Reproducir') + '</button>' + acciones(v.id, false) + '</div></div></article>';
  }
  function carrusel(fila, tarjeta) {
    return '<section class="yt-fila" data-fila="' + esc(fila.id) + '"><div class="yt-sub"><h2>' + esc(fila.titulo) + '</h2>' +
      (fila.id === 'novedades' ? '<button data-foco data-accion="todas">Ver todo</button>' : '') +
      boton('anterior', 'Anteriores') + boton('siguiente', 'Siguientes') + '</div>' +
      '<div class="yt-carrusel">' + fila.videos.map(tarjeta).join('') + '</div></section>';
  }
  function cuenta(raiz, estado, pantalla, refrescar) {
    var modal = raiz.querySelector('.yt-dialogo'), mensaje = raiz.querySelector('.yt-mensaje');
    var valoraciones = {}, ocupados = {}, previo, aviso, peticion = 0;
    var clave = 'tezcatl.reproducirFuera.' + pantalla;
    function fuera() { try { return localStorage.getItem(clave) === '1'; } catch (_) { return false; } }
    function avisar(texto, mal) {
      clearTimeout(aviso); mensaje.textContent = texto; mensaje.className = 'yt-mensaje' + (mal ? ' error' : '');
      aviso = setTimeout(function () { mensaje.classList.add('oculto'); }, 4000);
    }
    function cerrar() {
      if (modal.classList.contains('oculto')) return false;
      peticion++; modal.classList.add('oculto'); modal.innerHTML = '';
      if (previo && previo.isConnected) previo.focus();
      return true;
    }
    function mostrar(titulo, html) {
      if (modal.classList.contains('oculto')) previo = document.activeElement;
      peticion++;
      modal.innerHTML = '<div role="dialog" aria-modal="true" aria-labelledby="yt-asunto"><div class="yt-sub"><h2 id="yt-asunto">' + esc(titulo) + '</h2>' +
        boton('salir', 'Cerrar', 'cerrar') + '</div>' + html + '</div>';
      modal.classList.remove('oculto'); modal.querySelector('button').focus();
    }
    function opciones() {
      var i = estado.info || {}, enlace = (i.enlaceConectar || 'http://127.0.0.1:4195/t/api/youtube/conectar') + '?editar=1';
      mostrar('Preferencias', '<h3>Mi cuenta de YouTube</h3>' +
        (!i.edicion ? '<p>Para valorar y guardar videos, autoriza la edición desde el PC. Google solicita un permiso más amplio que estas dos acciones.</p>' +
          (i.pc ? '<a href="' + esc(enlace) + '" target="_blank" rel="noopener" data-foco>Autorizar en Google ↗</a>' : '<p>Abre en el PC<br>' + esc(enlace) + '</p>') :
          !i.vinculada ? '<p>En el PC abre los ajustes y genera un código para esta pantalla.</p>' : '<p>Puedes valorar y guardar videos desde esta pantalla.</p>') +
        (!i.pc && !i.vinculada && i.edicion ? '<p>http://127.0.0.1:4195/t/youtube-admin.html</p><form data-alta="vincular"><input required name="codigo" maxlength="6" inputmode="numeric" pattern="[0-9]{6}" aria-label="Código" placeholder="Código de 6 cifras" data-foco><button data-foco>Vincular</button></form>' : '') +
        (i.pc ? '<p><a data-foco href="/t/youtube-admin.html" target="_blank" rel="noopener">Administrar contenido y pantallas ↗</a></p>' : '') +
        '<button data-foco data-accion="revisar">Actualizar conexión</button><h3>Reproducción en esta pantalla</h3>' +
        '<p>Tezcatl guarda el progreso del reproductor integrado en el PC. Para usar el historial de Google, abre los videos en YouTube con tu sesión iniciada y el historial activo. Así el avance solo se registra allí.</p>' +
        '<button data-foco data-accion="modo" aria-pressed="' + fuera() + '">Abrir siempre en YouTube · ' + (fuera() ? 'Sí' : 'No') + '</button>' +
        '<p><a href="https://www.youtube.com/feed/history" target="_blank" rel="noopener" data-foco>Historial de YouTube ↗</a> · <a href="https://www.youtube.com/t/terms" target="_blank" rel="noopener" data-foco>Condiciones de YouTube</a></p>');
    }
    function pintar(id) {
      var r = valoraciones[id];
      Array.prototype.forEach.call(raiz.querySelectorAll('[data-para="' + id + '"] [aria-pressed]'), function (b) {
        var like = b.getAttribute('data-accion') === 'like', marcado = r === b.getAttribute('data-accion');
        b.setAttribute('aria-pressed', String(marcado));
        b.disabled = !!ocupados[id];
        b.title = (marcado ? 'Quitar «' : '') + (like ? 'Me gusta' : 'No me gusta') + (marcado ? '»' : '');
        b.setAttribute('aria-label', b.title);
      });
    }
    function consultar(id) {
      if (!id || !estado.info || !estado.info.conectado) return;
      if (valoraciones[id]) return pintar(id);
      pedir(API + 'valoracion?id=' + id).then(function (r) {
        if (!valoraciones[id] && !ocupados[id]) { valoraciones[id] = r.valoracion; pintar(id); }
      }).catch(function () {});
    }
    function guardar(id) {
      mostrar('Guardar en YouTube', '<p>Cargando listas…</p>');
      var n = peticion;
      pedir(API + 'listas').then(function (r) {
        if (peticion !== n) return;
        var listas = r.listas.filter(function (l) { return l.id !== 'megusta' && l.id !== 'vertarde'; });
        mostrar('Guardar en YouTube', '<p>' + esc(estado.videos[id].titulo) + '</p>' +
          '<div class="yt-destinos">' + listas.map(function (l) { return '<button data-foco data-destino="' + esc(l.id) + '" data-id="' + id + '">' + icono('guardar') + esc(l.titulo) + '</button>'; }).join('') +
          '</div><h3>Crear lista privada</h3><form data-alta="crear-lista" data-id="' + id + '"><input data-foco required name="titulo" maxlength="100" aria-label="Nombre de la lista" placeholder="Nombre de la lista"><button data-foco>Crear lista</button></form>');
      }).catch(function (e) { if (peticion === n) { cerrar(); avisar(e.message, true); } });
    }
    modal.addEventListener('submit', function (e) {
      e.preventDefault();
      var f = e.target, a = f.getAttribute('data-alta'), btn = f.querySelector('button'), n = peticion;
      if (btn.disabled) return;
      btn.disabled = true;
      var datos = a === 'vincular' ? { codigo: f.elements.codigo.value, pantalla: pantalla } : { titulo: f.elements.titulo.value.trim() };
      pedir(API + a, { cuerpo: datos }).then(function (r) {
        if (a === 'vincular') return refrescar().then(function () { if (peticion === n) opciones(); avisar('Pantalla vinculada'); });
        if (peticion !== n) return;
        mostrar('Lista privada creada', '<p>' + esc(r.lista.titulo) + '</p><button data-foco data-destino="' + esc(r.lista.id) + '" data-id="' + f.getAttribute('data-id') + '">Guardar el video en esta lista</button>');
      }).catch(function (err) { avisar(err.message, true); btn.disabled = false; });
    });
    modal.addEventListener('click', function (e) { if (e.target === modal) cerrar(); });
    document.addEventListener('keydown', function (e) {
      if (modal.classList.contains('oculto') || !/^(Tab|ArrowUp|ArrowDown|ArrowLeft|ArrowRight)$/.test(e.key)) return;
      e.stopImmediatePropagation();
      if (e.target.tagName === 'INPUT' && /Left|Right/.test(e.key)) return;
      e.preventDefault();
      var items = Array.prototype.slice.call(modal.querySelectorAll('[data-foco]:not(:disabled)'));
      var d = e.shiftKey || /Up|Left/.test(e.key) ? -1 : 1;
      items[(items.indexOf(document.activeElement) + d + items.length) % items.length].focus();
    }, true);
    function actuar(b, a) {
      var destino = b.getAttribute('data-destino'), cont = b.closest('[data-para]');
      var id = cont ? cont.getAttribute('data-para') : b.getAttribute('data-id');
      if (a === 'salir') { cerrar(); return true; }
      if (a === 'opciones') { opciones(); return true; }
      if (a === 'revisar') { refrescar().then(opciones).catch(function (e) { avisar(e.message, true); }); return true; }
      if (a === 'modo') {
        try { localStorage.setItem(clave, fuera() ? '0' : '1'); opciones(); } catch (_) { avisar('El navegador no permite guardar preferencias.', true); }
        return true;
      }
      if (!destino && ['like', 'dislike', 'guardar'].indexOf(a) < 0) return false;
      if (!estado.info || !estado.info.edicion || !estado.info.vinculada) { opciones(); return true; }
      if (destino) {
        var n = peticion;
        b.disabled = true;
        pedir(API + 'guardar', { cuerpo: { id: id, lista: destino } }).then(function (r) {
          if (peticion === n) cerrar();
          avisar(r.existia ? 'El video ya estaba en la lista' : 'Video guardado en YouTube');
        }).catch(function (e) { b.disabled = false; avisar(e.message, true); });
      } else if (a === 'guardar') guardar(id);
      else if (!ocupados[id]) {
        ocupados[id] = true; pintar(id);
        var nueva = valoraciones[id] === a ? 'none' : a;
        pedir(API + 'valorar', { cuerpo: { id: id, valoracion: nueva } }).then(function (r) {
          valoraciones[id] = r.valoracion;
          avisar(nueva === 'none' ? 'Valoración retirada' : 'Valoración guardada en YouTube');
        }).catch(function (e) { avisar(e.message, true); }).then(function () { delete ocupados[id]; pintar(id); });
      }
      return true;
    }
    return { actuar: actuar, consultar: consultar, cerrar: cerrar, fuera: fuera, avisar: avisar };
  }
  window.ColeccionVideo = { cabecera: cabecera, hero: hero, carrusel: carrusel, acciones: acciones, cuenta: cuenta, icono: icono };
})();
