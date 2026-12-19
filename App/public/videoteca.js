/* Tezcatl · Videoteca: los videos de la colección propia con portada destacada y filas, al estilo de las plataformas.
   Uso: TezcatlVideoteca.montar(elemento, { pantalla: 'comedor' })
   - Pestañas: Música (por artista) y Videoteca (Series, Películas, Conciertos… según la primera carpeta).
   - Filas: Seguir viendo, Favoritos, cada lista de reproducción, Al azar, Agregados hace poco, una por categoría o artista.
   - Miniaturas: si un video no tiene, se saca un cuadro del propio video aquí y se sube al servidor (una vez).
   - Carátulas y sinopsis de TMDB cuando hay clave (config.videoteca.tmdb). */
(function () {
  var $ = Tezcatl.$, pedir = Tezcatl.pedir, esc = Tezcatl.esc;
  var API = '/t/api/videoteca/';

  function natural(a, b) { return String(a).localeCompare(String(b), 'es', { numeric: true, sensitivity: 'base' }); }
  function bonito(t) { return String(t || '').replace(/[._]+/g, ' ').replace(/\s+/g, ' ').trim(); }
  function barajar(l) { l = l.slice(); for (var i = l.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var x = l[i]; l[i] = l[j]; l[j] = x; } return l; }
  function tono(t) { var h = 0; for (var i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) % 360; return h; }
  function iniciales(t) { return bonito(t).split(' ').filter(Boolean).slice(0, 2).map(function (p) { return p.charAt(0).toUpperCase(); }).join(''); }
  function duracion(s) { s = Math.round(s || 0); if (s < 60) return s + ' s'; var h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return h ? h + ' h ' + m + ' min' : m + ' min'; }
  function avance(v) { return v.visto && v.visto.duracion ? Math.min(100, Math.round(v.visto.segundos / v.visto.duracion * 100)) : 0; }

  function montar(raiz, opciones) {
    opciones = opciones || {};
    var pantalla = opciones.pantalla || '';
    var enCapa = window.parent && window.parent !== window;
    var st = { tab: 'videoteca', buscar: '', cat: null, videos: [], porId: {}, items: {}, meta: {}, favoritos: [], listas: [], disponible: true, cargado: false };
    try { st.tab = localStorage.getItem('vt-tab') || 'videoteca'; } catch (e) {}

    raiz.className = 'vt';
    raiz.innerHTML =
      '<header class="vt-barra"><span class="vt-marca">Videoteca</span>' +
      '<nav class="vt-tabs"><button data-tab="videoteca">🎬 Videoteca</button><button data-tab="musica">🎵 Música</button></nav>' +
      '<label class="vt-buscar">🔎<input type="search" placeholder="Buscar" enterkeyhint="search"></label>' +
      '<button class="vt-boton" data-azar>🔀 Al azar</button>' + (enCapa ? '<button class="vt-boton" data-volver>✕ Volver</button>' : '') + '</header>' +
      '<main class="vt-cuerpo"></main>' +
      '<div class="vt-capa" data-capa="ficha"><div class="vt-ficha"></div></div>' +
      '<div class="vt-capa" data-capa="listas"><div class="vt-dialogo"></div></div>' +
      // Sin el botón de imagen en imagen del navegador: dejaba dos reproducciones y perdía la cola.
      // En su lugar, «Achicar» deja el video en una ventanita dentro de la Videoteca para seguir navegando.
      '<div class="vt-rep"><video controls playsinline preload="auto" disablepictureinpicture controlslist="nodownload noremoteplayback"></video><div class="vt-rep-barra"><button class="vt-boton" data-rep-cerrar>✕ Cerrar</button><b></b><small class="vt-calidad"></small><button class="vt-boton" data-rep-mini title="Seguir viendo mientras navega">▭ Achicar</button><button class="vt-boton" data-rep-grande title="Volver al video con sus controles">⤢ Agrandar</button><button class="vt-boton" data-rep-sig>⏭ Siguiente</button></div></div>' +
      '<div class="vt-aviso"></div>';
    var cuerpo = $('.vt-cuerpo', raiz), capaFicha = $('[data-capa="ficha"]', raiz), ficha = $('.vt-ficha', raiz);
    var capaListas = $('[data-capa="listas"]', raiz), dialogo = $('.vt-dialogo', raiz);
    var rep = $('.vt-rep', raiz), video = $('video', rep), repTitulo = $('.vt-rep-barra b', rep), calidad = $('.vt-calidad', rep);

    function aviso(t) { var a = $('.vt-aviso', raiz); a.textContent = t; a.classList.add('ver'); clearTimeout(aviso.t); aviso.t = setTimeout(function () { a.classList.remove('ver'); }, 2600); }

    // ---------------------------------------------------------- datos
    function armar(d) {
      st.disponible = d.disponible !== false; st.meta = d.meta || {}; st.favoritos = d.favoritos || []; st.listas = d.listas || [];
      st.videos = d.videos || []; st.porId = {}; st.items = {};
      st.videos.forEach(function (v) {
        st.porId[v.id] = v;
        // Un video también es un elemento por sí solo (para favoritos y listas).
        st.items['v:' + v.id] = { clave: 'v:' + v.id, tipo: 'video', nombre: bonito(v.titulo), grupo: v.grupo, videos: [v] };
        var k = v.clave;
        if (k && k.indexOf('v:') !== 0) {
          var it = st.items[k] || (st.items[k] = { clave: k, tipo: v.grupo === 'musica' ? 'artista' : 'titulo', grupo: v.grupo, categoria: v.categoria || '',
            nombre: v.grupo === 'musica' ? bonito(v.artista) : v.nombreTitulo || bonito(v.coleccion), anio: v.anioTitulo || null, videos: [] });
          it.videos.push(v);
        } else if (k) { var s1 = st.items[k]; s1.tipo = 'titulo'; s1.categoria = v.categoria || ''; s1.nombre = v.nombreTitulo || s1.nombre; s1.anio = v.anioTitulo || null; }
      });
      Object.keys(st.items).forEach(function (k) {
        var it = st.items[k];
        it.videos.sort(function (a, b) { return natural(a.temporada || a.subcarpeta || '', b.temporada || b.subcarpeta || '') || natural(a.titulo, b.titulo); });
        it.agregado = Math.max.apply(null, it.videos.map(function (v) { return v.agregado || 0; }));
        var m = st.meta[k]; if (m) it.meta = m;
      });
      st.cargado = true;
    }
    function cargar() {
      return pedir(API + 'catalogo').then(function (d) { armar(d); pintar(); }).catch(function (e) {
        cuerpo.innerHTML = '<div class="vt-vacio">No se pudo leer la videoteca: ' + esc(e.message) + '</div>';
      });
    }
    function delGrupo(g, tipos) { return Object.keys(st.items).map(function (k) { return st.items[k]; }).filter(function (it) { return it.grupo === g && tipos.indexOf(it.tipo) >= 0; }); }
    // Elementos que se muestran como «títulos» en cada pestaña.
    function titulos() { return st.tab === 'musica' ? delGrupo('musica', ['artista']) : delGrupo('otros', ['titulo']).filter(function (it) { return it.tipo === 'titulo' && (it.clave.indexOf('c:') === 0 || it.videos[0].clave === it.clave); }); }
    function videosTab() { var g = st.tab === 'musica' ? 'musica' : 'otros'; return st.videos.filter(function (v) { return v.grupo === g; }); }
    function itemDe(clave) { return st.items[clave] || null; }
    function enTab(it) { return it && it.grupo === (st.tab === 'musica' ? 'musica' : 'otros'); }
    function esFav(clave) { return st.favoritos.indexOf(clave) >= 0; }
    function imagenDe(it) { return it.meta && it.meta.fondo ? it.meta.fondo : null; }
    function primerVideo(it) {
      // El que sigue: el primero sin terminar después del último visto; si no, el primero.
      var vs = it.videos, ultimo = -1, fecha = '';
      vs.forEach(function (v, i) { if (v.visto && v.visto.en > fecha) { fecha = v.visto.en; ultimo = i; } });
      if (ultimo < 0) return vs[0];
      if (!vs[ultimo].visto.terminado) return vs[ultimo];
      return vs[ultimo + 1] || vs[0];
    }

    // ---------------------------------------------------------- tarjetas
    function imgVideo(v) { return v.mini ? '<img loading="lazy" alt="" src="' + API + 'mini/' + v.id + '">' : ''; }
    function ph(nombre) { var h = tono(nombre); return '<span class="vt-ph" style="background:linear-gradient(135deg,hsl(' + h + ',45%,28%),hsl(' + ((h + 50) % 360) + ',55%,14%))">' + esc(iniciales(nombre)) + '</span>'; }
    function tarjetaVideo(v, extra) {
      var it = itemDe(v.clave), sub = v.grupo === 'musica' ? bonito(v.artista) : (it && it.clave.indexOf('c:') === 0 ? it.nombre + (v.temporada ? ' · ' + v.temporada : '') : v.categoria);
      return '<button class="vt-tarjeta video' + (extra || '') + '" data-video="' + v.id + '"' + (v.mini ? '' : ' data-sin-mini="' + v.id + '"') + '>' + ph(v.titulo) + imgVideo(v) +
        (esFav('v:' + v.id) ? '<span class="vt-fav">★</span>' : '') +
        (v.compatible === false ? '<span class="vt-codec" title="Requiere transcodificar">' + esc((v.codec || 'códec').toUpperCase()) + '</span>' : '') +
        '<span class="vt-nom">' + esc(bonito(v.titulo)) + '<small>' + esc(sub || '') + '</small></span>' +
        (avance(v) ? '<span class="vt-prog" style="width:' + avance(v) + '%"></span>' : '') + '</button>';
    }
    function tarjetaItem(it, extra) {
      if (it.tipo === 'video') return tarjetaVideo(it.videos[0], extra);
      var v = it.videos[0], fondo = imagenDe(it);
      var img = fondo ? '<img loading="lazy" alt="" src="' + esc(fondo) + '">' : imgVideo(v);
      var sub = it.tipo === 'artista' ? it.videos.length + (it.videos.length === 1 ? ' video' : ' videos')
        : (it.meta && it.meta.anio || it.anio ? (it.meta && it.meta.anio || it.anio) + ' · ' : '') + (it.videos.length > 1 ? it.videos.length + ' videos' : it.categoria);
      return '<button class="vt-tarjeta ' + (it.tipo === 'artista' ? 'artista' : 'video') + (extra || '') + '" data-item="' + esc(it.clave) + '"' +
        (fondo || v.mini ? '' : ' data-sin-mini="' + v.id + '"') + '>' + ph(it.nombre) + img +
        (esFav(it.clave) ? '<span class="vt-fav">★</span>' : '') +
        '<span class="vt-nom">' + esc(it.meta && it.meta.nombre ? it.meta.nombre : it.nombre) + '<small>' + esc(sub) + '</small></span></button>';
    }
    function fila(titulo, html, cuenta, extra) {
      if (!html) return '';
      return '<section class="vt-fila"><h2>' + esc(titulo) + (cuenta ? '<small>' + cuenta + '</small>' : '') + (extra || '') + '</h2><div class="vt-carril">' + html + '</div></section>';
    }

    // ---------------------------------------------------------- portada y filas
    var heroLista = [], heroI = 0, heroReloj = null;
    function pintarHero() {
      var it = heroLista[heroI % heroLista.length], h = $('.vt-hero', cuerpo);
      if (!it || !h) return;
      var v = primerVideo(it), fondo = imagenDe(it) || (v.mini ? API + 'mini/' + v.id : '');
      h.style.backgroundImage = fondo ? 'url("' + fondo + '")' : 'linear-gradient(135deg,hsl(' + tono(it.nombre) + ',40%,24%),#08090c)';
      var meta = [];
      if (it.meta && it.meta.anio || it.anio) meta.push(it.meta && it.meta.anio || it.anio);
      if (it.meta && it.meta.nota) meta.push('★ ' + it.meta.nota);
      meta.push(it.tipo === 'artista' ? 'Música' : it.categoria || 'Video');
      if (it.videos.length > 1) meta.push(it.videos.length + ' videos');
      var sinopsis = it.meta && it.meta.sinopsis ? it.meta.sinopsis : it.tipo === 'artista' ? 'Videos de ' + it.nombre + ' en su colección.' : '';
      $('.vt-hero-info', h).innerHTML = '<h1>' + esc(it.meta && it.meta.nombre ? it.meta.nombre : it.nombre) + '</h1><div class="vt-meta">' + esc(meta.join(' · ')) + '</div>' +
        (sinopsis ? '<p>' + esc(sinopsis) + '</p>' : '') +
        '<div class="vt-acciones"><button class="vt-boton blanco" data-play-item="' + esc(it.clave) + '">▶ ' + (avance(v) && !v.visto.terminado ? 'Continuar' : 'Reproducir') + '</button>' +
        '<button class="vt-boton" data-item="' + esc(it.clave) + '">ⓘ Más info</button>' +
        '<button class="vt-boton" data-fav="' + esc(it.clave) + '">' + (esFav(it.clave) ? '★ En favoritos' : '☆ Favorito') + '</button></div>';
    }
    function pintar() {
      [].forEach.call($('.vt-tabs', raiz).children, function (b) { b.classList.toggle('activo', b.getAttribute('data-tab') === st.tab); });
      clearInterval(heroReloj);
      if (!st.disponible) {
        cuerpo.innerHTML = '<div class="vt-vacio">⚠ No se detecta el disco duro de los videos.<br>Revise en el servidor que el disco esté conectado y encendido; cuando vuelva, toque «Al azar» o abra de nuevo la Videoteca.</div>';
        return;
      }
      var tit = titulos(), vids = videosTab();
      if (!vids.length) { cuerpo.innerHTML = '<div class="vt-vacio">Aún no hay videos en ' + (st.tab === 'musica' ? 'la carpeta Música' : 'la videoteca') + '.</div>'; return; }
      if (st.buscar) return pintarBusqueda();
      if (st.cat) return pintarCategoria();
      var html = '<section class="vt-hero"><div class="vt-hero-info"></div></section>';
      // Seguir viendo: videos empezados y sin terminar, el más reciente primero.
      var seguir = vids.filter(function (v) { return v.visto && !v.visto.terminado && v.visto.segundos > 20; })
        .sort(function (a, b) { return a.visto.en < b.visto.en ? 1 : -1; }).slice(0, 20);
      html += fila('Seguir viendo', seguir.map(function (v) { return tarjetaVideo(v, ' ancha'); }).join(''));
      var favs = st.favoritos.map(itemDe).filter(enTab);
      html += fila('★ Favoritos', favs.map(function (it) { return tarjetaItem(it); }).join(''), favs.length);
      st.listas.forEach(function (l) {
        var its = l.items.map(itemDe).filter(enTab);
        if (its.length) html += fila('☰ ' + l.nombre, its.map(function (it) { return tarjetaItem(it); }).join(''), its.length, ' <button class="vt-boton vt-chico" data-lista-play="' + esc(l.id) + '">▶ Reproducir</button><button class="vt-boton vt-chico" data-lista-borrar="' + esc(l.id) + '">🗑 Borrar lista</button>');
      });
      if (st.tab === 'musica') {
        html += fila('🔀 Al azar', barajar(vids).slice(0, 16).map(function (v) { return tarjetaVideo(v); }).join(''));
        html += fila('Agregados hace poco', vids.slice().sort(function (a, b) { return b.agregado - a.agregado; }).slice(0, 16).map(function (v) { return tarjetaVideo(v); }).join(''));
        var artistas = tit.slice().sort(function (a, b) { return natural(a.nombre, b.nombre); });
        html += '<section class="vt-fila"><h2>Artistas<small>' + artistas.length + '</small></h2><div class="vt-rejilla">' + artistas.map(function (it) { return tarjetaItem(it); }).join('') + '</div></section>';
      } else {
        html += fila('🔀 Al azar', barajar(tit).slice(0, 14).map(function (it) { return tarjetaItem(it); }).join(''));
        html += fila('Agregados hace poco', tit.slice().sort(function (a, b) { return b.agregado - a.agregado; }).slice(0, 14).map(function (it) { return tarjetaItem(it); }).join(''));
        var cats = {};
        tit.forEach(function (it) { (cats[it.categoria] = cats[it.categoria] || []).push(it); });
        Object.keys(cats).sort(natural).forEach(function (c) {
          var l = cats[c].sort(function (a, b) { return natural(a.nombre, b.nombre); });
          html += fila(bonito(c), l.slice(0, 30).map(function (it) { return tarjetaItem(it); }).join(''), l.length,
            l.length > 6 ? ' <button class="vt-boton vt-chico" data-cat="' + esc(c) + '">Ver todo ›</button>' : '');
        });
      }
      cuerpo.innerHTML = html;
      // Portada: favoritos y lo agregado hace poco, en orden al azar; cambia cada 15 s.
      var base = favs.filter(function (it) { return it.tipo !== 'video'; }).concat(tit.slice().sort(function (a, b) { return b.agregado - a.agregado; }).slice(0, 6));
      heroLista = barajar(base.filter(function (it, i) { return base.indexOf(it) === i; })).slice(0, 6);
      if (!heroLista.length) heroLista = barajar(tit).slice(0, 6);
      heroI = 0; pintarHero();
      heroReloj = setInterval(function () { if (!capaFicha.classList.contains('abierta') && !rep.classList.contains('abierto')) { heroI++; pintarHero(); } }, 15000);
      vigilarMinis();
    }
    function pintarBusqueda() {
      var q = st.buscar.toLowerCase();
      var its = titulos().filter(function (it) { return (it.nombre + ' ' + (it.meta && it.meta.nombre || '')).toLowerCase().indexOf(q) >= 0; });
      var vs = videosTab().filter(function (v) { return bonito(v.titulo).toLowerCase().indexOf(q) >= 0; }).slice(0, 60);
      cuerpo.innerHTML = '<div style="height:58px"></div>' +
        (its.length ? '<section class="vt-fila"><h2>' + (st.tab === 'musica' ? 'Artistas' : 'Títulos') + '<small>' + its.length + '</small></h2><div class="vt-rejilla">' + its.map(function (it) { return tarjetaItem(it); }).join('') + '</div></section>' : '') +
        (vs.length ? '<section class="vt-fila"><h2>Videos<small>' + vs.length + '</small></h2><div class="vt-rejilla">' + vs.map(function (v) { return tarjetaVideo(v); }).join('') + '</div></section>' : '') +
        (its.length || vs.length ? '' : '<div class="vt-vacio">Nada con «' + esc(st.buscar) + '».</div>');
      vigilarMinis();
    }
    function pintarCategoria() {
      var l = titulos().filter(function (it) { return it.categoria === st.cat; }).sort(function (a, b) { return natural(a.nombre, b.nombre); });
      cuerpo.innerHTML = '<div style="height:58px"></div><section class="vt-fila"><h2><button class="vt-boton" data-cat-salir>‹ Inicio</button> ' + esc(bonito(st.cat)) + '<small>' + l.length + '</small></h2><div class="vt-rejilla">' +
        l.map(function (it) { return tarjetaItem(it); }).join('') + '</div></section>';
      vigilarMinis();
    }

    // ---------------------------------------------------------- ficha (detalle del título, artista o video)
    var fichaClave = null, fichaGrupo = null;
    function abrirFicha(clave, grupo) {
      var it = itemDe(clave); if (!it) return;
      fichaClave = clave;
      var grupos = [];
      it.videos.forEach(function (v) { var g = (it.tipo === 'artista' ? v.subcarpeta : v.temporada) || ''; if (grupos.indexOf(g) < 0) grupos.push(g); });
      grupos.sort(natural);
      fichaGrupo = grupo != null && grupos.indexOf(grupo) >= 0 ? grupo : (function () { var p = primerVideo(it); return (it.tipo === 'artista' ? p.subcarpeta : p.temporada) || ''; })();
      var v = primerVideo(it), fondo = imagenDe(it) || (v.mini ? API + 'mini/' + v.id : '');
      var meta = [];
      if (it.meta && it.meta.anio || it.anio) meta.push(it.meta && it.meta.anio || it.anio);
      if (it.meta && it.meta.nota) meta.push('★ ' + it.meta.nota);
      meta.push(it.tipo === 'artista' ? 'Música' : bonito(it.categoria || v.categoria || ''));
      meta.push(it.videos.length + (it.videos.length === 1 ? ' video' : ' videos'));
      var lista = it.videos.filter(function (x) { return ((it.tipo === 'artista' ? x.subcarpeta : x.temporada) || '') === fichaGrupo; });
      ficha.innerHTML = '<button class="vt-cerrar" data-cerrar-ficha>✕</button>' +
        '<div class="vt-ficha-fondo" style="' + (fondo ? 'background-image:url(&quot;' + esc(fondo) + '&quot;)' : 'background:linear-gradient(135deg,hsl(' + tono(it.nombre) + ',40%,24%),#121318)') + '"><div>' +
        '<h1>' + esc(it.meta && it.meta.nombre ? it.meta.nombre : it.nombre) + '</h1><div class="vt-meta" style="color:#c9ccd4">' + esc(meta.join(' · ')) + '</div></div></div>' +
        '<div class="vt-ficha-cuerpo"><div class="vt-acciones" style="margin:8px 0 14px">' +
        '<button class="vt-boton blanco" data-play-item="' + esc(it.clave) + '">▶ ' + (avance(v) && !v.visto.terminado ? 'Continuar · ' + esc(bonito(v.titulo)) : it.videos.length > 1 ? 'Reproducir todo' : 'Reproducir') + '</button>' +
        (it.videos.length > 1 ? '<button class="vt-boton" data-play-azar="' + esc(it.clave) + '">🔀 Al azar</button>' : '') +
        '<button class="vt-boton" data-fav="' + esc(it.clave) + '">' + (esFav(it.clave) ? '★ En favoritos' : '☆ Favorito') + '</button>' +
        '<button class="vt-boton" data-a-lista="' + esc(it.clave) + '">＋ Lista</button></div>' +
        (it.meta && it.meta.sinopsis ? '<p>' + esc(it.meta.sinopsis) + '</p>' : '') +
        (grupos.length > 1 ? '<div class="vt-temporadas">' + grupos.map(function (g) { return '<button data-grupo="' + esc(g) + '" class="' + (g === fichaGrupo ? 'activo' : '') + '">' + esc(g || (it.tipo === 'artista' ? 'Sueltos' : 'Principal')) + '</button>'; }).join('') + '</div>' : '') +
        lista.map(function (x, i) {
          return '<button class="vt-ep" data-ep="' + x.id + '"><span class="n">' + (i + 1) + '</span><span class="im"' + (x.mini ? '' : ' data-sin-mini="' + x.id + '"') + '>' + ph(x.titulo) + imgVideo(x) +
            (avance(x) ? '<span class="vt-prog" style="width:' + avance(x) + '%"></span>' : '') + '</span><span><b>' + esc(bonito(x.titulo)) + '</b><small>' +
            (x.visto && x.visto.terminado ? '✓ Visto' : x.visto && x.visto.duracion ? 'Va en ' + duracion(x.visto.segundos) + ' de ' + duracion(x.visto.duracion) : '') + (x.compatible === false ? ' · ' + esc((x.codec || 'códec').toUpperCase()) + ' sin transcodificar' : '') + '</small></span></button>';
        }).join('') + '</div>';
      capaFicha.classList.add('abierta');
      vigilarMinis(ficha);
    }
    function cerrarFicha() { capaFicha.classList.remove('abierta'); fichaClave = null; }

    // ---------------------------------------------------------- favoritos y listas
    function favorito(clave) {
      var si = !esFav(clave);
      pedir(API + 'favorito', { cuerpo: { clave: clave, si: si } }).then(function (d) {
        st.favoritos = d.favoritos; st.listas = d.listas;
        aviso(si ? '★ Agregado a favoritos' : 'Quitado de favoritos');
        refrescar();
      }).catch(function (e) { aviso(e.message); });
    }
    function listas(cuerpoPedido, texto) {
      return pedir(API + 'listas', { cuerpo: cuerpoPedido }).then(function (d) { st.favoritos = d.favoritos; st.listas = d.listas; if (texto) aviso(texto); refrescar(); return d; })
        .catch(function (e) { aviso(e.message); });
    }
    var dialogoClave = null;
    function abrirListas(clave) {
      dialogoClave = clave;
      var it = itemDe(clave);
      dialogo.innerHTML = '<h3>Agregar «' + esc(it ? it.nombre : '') + '» a una lista</h3>' +
        st.listas.map(function (l) { var ya = l.items.indexOf(clave) >= 0; return '<button class="vt-op" data-lista="' + esc(l.id) + '"><span>' + esc(l.nombre) + ' <small style="color:#9a9ea8">' + l.items.length + '</small></span><span>' + (ya ? '✓' : '＋') + '</span></button>'; }).join('') +
        (st.listas.length ? '' : '<p style="color:#a9adb8">Todavía no hay listas. Cree la primera:</p>') +
        '<div class="vt-nueva"><input placeholder="Nombre de la lista nueva" maxlength="60"><button class="vt-boton oro" data-lista-nueva>Crear</button></div>' +
        '<div style="text-align:right;margin-top:12px"><button class="vt-boton" data-cerrar-listas>Listo</button></div>';
      capaListas.classList.add('abierta');
    }
    function refrescar() {
      if (capaListas.classList.contains('abierta') && dialogoClave) abrirListas(dialogoClave);
      if (fichaClave) abrirFicha(fichaClave, fichaGrupo);
      var y = raiz.scrollTop, h = heroI;
      if (!rep.classList.contains('abierto') || rep.classList.contains('mini')) { pintar(); heroI = h; pintarHero(); raiz.scrollTop = y; }
    }

    // ---------------------------------------------------------- reproductor (con cola)
    var cola = [], colaI = 0, ultimoGuardado = 0;
    // El equipo que inicia una reproducción coordina la misma sesión en las demás pantallas abiertas.
    var sesionPropia = '', sesionSiguiendo = '', ignorarSesion = '', secuencia = 0, iniciadoEn = 0, bloqueadoAuto = false, sincronizando = false, relojServidor = 0, sondeoOcupado = false;
    function nuevaSesion() { return 'vt-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2); }
    function publicar(accion, posicionInicial) {
      if (!sesionPropia) return;
      var v = cola[colaI], data = { accion: accion, sesion: sesionPropia, seq: ++secuencia };
      if (accion !== 'cerrar') {
        if (!v) return;
        data.video = v.id; data.cola = cola.map(function(x){return x.id;}); data.posicion = Math.max(0, Number(posicionInicial === undefined ? video.currentTime : posicionInicial) || 0);
        data.pausado = !!video.paused; data.pantalla = pantalla;
      }
      pedir('/t/api/videoteca-sesion', { cuerpo: data, timeoutMs: 5000 }).catch(function(){});
    }
    function posicionRemota(s, ahoraServidor) { return Math.max(0, Number(s.posicion)||0) + (s.pausado ? 0 : Math.max(0,ahoraServidor-Number(s.recibidoEn||ahoraServidor))/1000); }
    function aplicarSesion(s, serverTime) {
      if (!st.cargado || !s || !st.porId[s.video] || s.sesion === ignorarSesion) return;
      if (s.sesion === sesionPropia) return;
      if (sesionPropia && Date.now()-iniciadoEn < 3000) return;
      sesionPropia = ''; sesionSiguiendo = s.sesion;
      var deseado=posicionRemota(s,serverTime), v=cola[colaI];
      if (!rep.classList.contains('abierto') || !v || v.id!==s.video) {
        cola=(s.cola||[]).map(function(id){return st.porId[id];}).filter(Boolean); if(!cola.some(function(x){return x.id===s.video;}))cola=[st.porId[s.video]];
        colaI=Math.max(0,cola.map(function(x){return x.id;}).indexOf(s.video));
        pararMini();rep.classList.add('abierto');bloqueadoAuto=false;tocar(deseado,!!s.pausado);aviso('Sincronizado con '+(s.pantalla||'otra pantalla'));return;
      }
      if (video.readyState>=1 && isFinite(video.currentTime) && Math.abs(video.currentTime-deseado)>1.2) { try {video.currentTime=deseado;}catch(e){} }
      if (s.pausado && !video.paused) video.pause();
      if (!s.pausado && video.paused && !bloqueadoAuto && !video.ended) { var intento=video.play(); if(intento&&intento.catch)intento.catch(function(){bloqueadoAuto=true;aviso('Pulsa reproducir para habilitar el video en esta pantalla.');}); }
    }
    function consultarSesion() {
      if(sondeoOcupado)return;sondeoOcupado=true;var enviado=Date.now();
      pedir('/t/api/videoteca-sesion',{timeoutMs:5000}).then(function(r){
        relojServidor=Number(r.serverTime)-(enviado+Date.now())/2;
        if(r.sesion)aplicarSesion(r.sesion,Date.now()+relojServidor);
        else if(sesionSiguiendo){cerrarRep(true);aviso('La reproducción compartida terminó.');} else if(sesionPropia && Date.now()-iniciadoEn>3000 && rep.classList.contains('abierto')){publicar('iniciar');}
      }).catch(function(){}).then(function(){sondeoOcupado=false;});
    }
    setInterval(function(){if(sesionPropia && rep.classList.contains('abierto'))publicar('actualizar');consultarSesion();},1500);
    document.addEventListener('visibilitychange',function(){if(!document.hidden)consultarSesion();});
    function reproducir(lista, i) {
      cola = lista.filter(Boolean); colaI = i || 0;
      if (!cola.length) return;
      sesionSiguiendo='';ignorarSesion='';sesionPropia=nuevaSesion();secuencia=0;iniciadoEn=Date.now();
      pararMini(); rep.classList.remove('mini'); rep.classList.add('abierto'); tocar();
      var inicial=cola[colaI].visto && !cola[colaI].visto.terminado && cola[colaI].visto.segundos>20 ? cola[colaI].visto.segundos-5 : 0;
      publicar('iniciar',inicial);
    }
    function tocar(posicionCompartida, pausadoCompartido) {
      var v = cola[colaI]; if (!v) return cerrarRep();
      repTitulo.textContent = bonito(v.titulo) + (cola.length > 1 ? '  ·  ' + (colaI + 1) + ' de ' + cola.length : '');
      $('[data-rep-sig]', rep).style.visibility = colaI < cola.length - 1 ? 'visible' : 'hidden';
      video.src = '/t/video/' + v.id;
      var desde = posicionCompartida !== undefined ? posicionCompartida : (v.visto && !v.visto.terminado && v.visto.segundos > 20 ? v.visto.segundos - 5 : 0);
      calidad.textContent = ''; calidad.className = 'vt-calidad';
      video.onloadedmetadata = function () {
        if (desde && desde < video.duration - 10) video.currentTime = desde;
        // Calidad real del archivo (Tezcatl lo manda tal cual, sin recomprimir).
        var lado = Math.min(video.videoWidth, video.videoHeight);
        calidad.textContent = lado ? (lado >= 2000 ? '4K' : lado + 'p') : '';
        if (lado && lado < 700) calidad.className = 'vt-calidad baja';
      };
      video.onerror = function () { aviso('Este video no se puede reproducir en esta pantalla' + (v.codec ? ' (códec ' + v.codec.toUpperCase() + ')' : ' (formato no compatible)') + '; Nesfliz lo transcodificará.'); };
      if (v.compatible === false) aviso('Este video usa ' + (v.codec ? v.codec.toUpperCase() : 'un códec') + ' y todavía no se ve en esta pantalla; Nesfliz lo transcodificará.');
      if (!pausadoCompartido) { var p = video.play(); if (p && p.catch) p.catch(function () { if(sesionSiguiendo){bloqueadoAuto=true;aviso('Pulsa reproducir para habilitar el video en esta pantalla.');} }); }
      ultimoGuardado = Date.now();
    }
    function guardarVisto(final) {
      var v = cola[colaI]; if (sesionSiguiendo || !v || !video.duration || !isFinite(video.duration)) return;
      var seg = final === 'fin' ? video.duration : video.currentTime;
      v.visto = { segundos: Math.round(seg), duracion: Math.round(video.duration), terminado: seg / video.duration > 0.92, en: new Date().toISOString() };
      pedir('/t/api/videos/' + v.id + '/visto', { cuerpo: { segundos: seg, duracion: video.duration, pantalla: pantalla } }).catch(function () {});
    }
    video.addEventListener('timeupdate', function () { if (Date.now() - ultimoGuardado > 15000) { ultimoGuardado = Date.now(); guardarVisto(); } });
    video.addEventListener('pause', function () { guardarVisto(); if(sesionPropia)publicar('actualizar'); });
    video.addEventListener('play', function () { bloqueadoAuto=false; if(sesionPropia)publicar('actualizar'); });
    video.addEventListener('seeked', function () { if(sesionPropia)publicar('actualizar'); });
    // Si la tablet bota muchos cuadros, el video se ve trabado: se avisa en la barra.
    setInterval(function () {
      if (!rep.classList.contains('abierto') || video.paused || !video.getVideoPlaybackQuality) return;
      var q = video.getVideoPlaybackQuality();
      if (q.totalVideoFrames > 150 && q.droppedVideoFrames / q.totalVideoFrames > 0.08) { calidad.textContent = calidad.textContent.replace(/ · .*/, '') + ' · se traba (' + Math.round(q.droppedVideoFrames / q.totalVideoFrames * 100) + '% de cuadros perdidos)'; calidad.className = 'vt-calidad baja'; }
    }, 5000);
    video.addEventListener('ended', function () { if(sesionSiguiendo)return; guardarVisto('fin'); if (colaI < cola.length - 1) { colaI++; tocar(); publicar('actualizar',0); } else cerrarRep(); });
    function cerrarRep(remoto) {
      if (!rep.classList.contains('abierto')) return;
      if(sesionPropia)publicar('cerrar'); if(sesionSiguiendo && !remoto)ignorarSesion=sesionSiguiendo; sesionPropia=''; sesionSiguiendo='';
      guardarVisto(); video.pause(); video.removeAttribute('src'); video.load();
      rep.classList.remove('abierto'); rep.classList.remove('mini');
      setTimeout(siguienteMini, 1500);
      if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(function () {});
      refrescar();
    }
    function playItem(clave, azar) {
      var it = itemDe(clave); if (!it) return;
      if (azar) return reproducir(barajar(it.videos), 0);
      var p = primerVideo(it); reproducir(it.videos, Math.max(0, it.videos.indexOf(p)));
    }
    function alAzar() {
      if (st.tab === 'musica') { reproducir(barajar(videosTab()).slice(0, 200), 0); aviso('🔀 Música al azar'); return; }
      var t = titulos(); if (t.length) abrirFicha(t[Math.floor(Math.random() * t.length)].clave);
    }

    // ---------------------------------------------------------- miniaturas sacadas del propio video
    var pendientes = [], fallidas = {}, trabajando = false, observador = null, finActual = null;
    // Mientras se ve un video no se descargan otros para miniaturas (le quitarían velocidad).
    function pararMini() { if (finActual) finActual(); }
    var capturador = document.createElement('video');
    capturador.muted = true; capturador.preload = 'metadata'; capturador.playsInline = true;
    function vigilarMinis(dentro) {
      if (!('IntersectionObserver' in window)) return;
      if (!observador) observador = new IntersectionObserver(function (es) {
        es.forEach(function (e) { if (!e.isIntersecting) return; var id = e.target.getAttribute('data-sin-mini'); observador.unobserve(e.target); if (id && !fallidas[id] && pendientes.indexOf(id) < 0 && st.porId[id] && !st.porId[id].mini) pendientes.push(id); });
        siguienteMini();
      }, { rootMargin: '200px' });
      [].forEach.call((dentro || raiz).querySelectorAll('[data-sin-mini]'), function (el) { observador.observe(el); });
    }
    function siguienteMini() {
      if (trabajando || !pendientes.length || rep.classList.contains('abierto')) return;
      var id = pendientes.shift(), v = st.porId[id];
      if (!v || v.mini) return siguienteMini();
      trabajando = true; finActual = function () { fin('pausa'); };
      var listo = false;
      function fin(ok) {
        if (listo) return; listo = true; clearTimeout(reloj); finActual = null;
        // Si se pausó para reproducir, el video vuelve a la cola sin marcarse como fallido.
        if (ok === 'pausa') { pendientes.unshift(id); ok = true; }
        capturador.onloadedmetadata = capturador.onseeked = capturador.onerror = null;
        capturador.removeAttribute('src'); capturador.load();
        if (!ok) fallidas[id] = true;
        trabajando = false; setTimeout(siguienteMini, 150);
      }
      var reloj = setTimeout(function () { fin(false); }, 15000);
      capturador.onerror = function () { fin(false); };
      capturador.onloadedmetadata = function () {
        var d = capturador.duration;
        capturador.currentTime = isFinite(d) && d > 0 ? Math.min(Math.max(d * 0.2, 3), 300, d * 0.9) : 3;
      };
      capturador.onseeked = function () {
        try {
          var w = capturador.videoWidth, h = capturador.videoHeight; if (!w || !h) return fin(false);
          var c = document.createElement('canvas'); c.width = 480; c.height = Math.round(480 * h / w);
          c.getContext('2d').drawImage(capturador, 0, 0, c.width, c.height);
          c.toBlob(function (blob) {
            if (!blob) return fin(false);
            fetch(API + 'mini/' + id, { method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body: blob }).then(function (r) {
              if (!r.ok) return fin(false);
              v.mini = true;
              [].forEach.call(raiz.querySelectorAll('[data-sin-mini="' + id + '"]'), function (el) {
                el.removeAttribute('data-sin-mini');
                var img = new Image(); img.alt = ''; img.src = API + 'mini/' + id + '?' + Date.now();
                var antes = el.querySelector('.vt-fav, .vt-nom, .vt-prog'); el.insertBefore(img, antes);
              });
              fin(true);
            }).catch(function () { fin(false); });
          }, 'image/jpeg', 0.72);
        } catch (e) { fin(false); }
      };
      capturador.src = '/t/video/' + id;
    }

    // ---------------------------------------------------------- eventos
    raiz.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b || !raiz.contains(b)) {
        if (e.target === capaFicha) cerrarFicha();
        if (e.target === capaListas) capaListas.classList.remove('abierta');
        return;
      }
      var a;
      if ((a = b.getAttribute('data-tab'))) { st.tab = a; st.cat = null; try { localStorage.setItem('vt-tab', a); } catch (x) {} raiz.scrollTop = 0; pintar(); return; }
      if (b.hasAttribute('data-volver')) return volver();
      if (b.hasAttribute('data-azar')) return alAzar();
      if ((a = b.getAttribute('data-play-item'))) { cerrarFicha(); return playItem(a); }
      if ((a = b.getAttribute('data-play-azar'))) { cerrarFicha(); return playItem(a, true); }
      if ((a = b.getAttribute('data-lista-play'))) {
        var l = st.listas.filter(function (x) { return x.id === a; })[0]; if (!l) return;
        var vs = []; l.items.map(itemDe).filter(enTab).forEach(function (it) { vs = vs.concat(it.videos); });
        return reproducir(vs, 0);
      }
      if ((a = b.getAttribute('data-video'))) {
        var v = st.porId[a], it = itemDe(v.clave);
        // Música: suena de una con el resto del artista en cola. Videoteca: un episodio sigue con los siguientes.
        if (v.grupo === 'musica') {
          var carril = [].map.call(b.parentNode.querySelectorAll('[data-video]'), function (x) { return st.porId[x.getAttribute('data-video')]; });
          return reproducir(carril, carril.indexOf(v));
        }
        if (it && it.videos.length > 1) return reproducir(it.videos, it.videos.indexOf(v));
        return reproducir([v], 0);
      }
      if ((a = b.getAttribute('data-lista-borrar'))) {
        // Dos toques para borrar, por si fue sin querer.
        if (!b.hasAttribute('data-seguro')) { b.setAttribute('data-seguro', ''); b.textContent = '¿Borrar? Toque otra vez'; setTimeout(function () { b.removeAttribute('data-seguro'); b.textContent = '🗑 Borrar lista'; }, 4000); return; }
        return listas({ accion: 'borrar', lista: a }, 'Lista borrada');
      }
      if ((a = b.getAttribute('data-item'))) return abrirFicha(a);
      if ((a = b.getAttribute('data-ep'))) { var itf = itemDe(fichaClave), vv = st.porId[a]; cerrarFicha(); return reproducir(itf.videos, itf.videos.indexOf(vv)); }
      if (b.hasAttribute('data-grupo')) return abrirFicha(fichaClave, b.getAttribute('data-grupo'));
      if (b.hasAttribute('data-cerrar-ficha')) return cerrarFicha();
      if ((a = b.getAttribute('data-fav'))) return favorito(a);
      if ((a = b.getAttribute('data-a-lista'))) return abrirListas(a);
      if ((a = b.getAttribute('data-lista'))) {
        var li = st.listas.filter(function (x) { return x.id === a; })[0]; if (!li) return;
        var ya = li.items.indexOf(dialogoClave) >= 0;
        return listas({ accion: ya ? 'quitar' : 'agregar', lista: a, clave: dialogoClave }, ya ? 'Quitado de «' + li.nombre + '»' : 'Agregado a «' + li.nombre + '»');
      }
      if (b.hasAttribute('data-lista-nueva')) {
        var inp = $('input', dialogo), nombre = inp.value.trim();
        if (!nombre) { inp.focus(); return; }
        return listas({ accion: 'crear', nombre: nombre, clave: dialogoClave }, 'Lista «' + nombre + '» creada');
      }
      if (b.hasAttribute('data-cerrar-listas')) { capaListas.classList.remove('abierta'); dialogoClave = null; return; }
      if ((a = b.getAttribute('data-cat'))) { st.cat = a; raiz.scrollTop = 0; return pintar(); }
      if (b.hasAttribute('data-cat-salir')) { st.cat = null; return pintar(); }
      if (b.hasAttribute('data-rep-cerrar')) return cerrarRep();
      if (b.hasAttribute('data-rep-mini')) return achicarRep(true);
      if (b.hasAttribute('data-rep-grande')) return achicarRep(false);
      if (b.hasAttribute('data-rep-sig')) { guardarVisto(); if (colaI < cola.length - 1) { colaI++; if(sesionSiguiendo){sesionSiguiendo='';sesionPropia=nuevaSesion();secuencia=0;iniciadoEn=Date.now();tocar();publicar('iniciar',0);}else{tocar();publicar('actualizar',0);} } return; }
    });
    var tBuscar = null;
    $('.vt-buscar input', raiz).addEventListener('input', function (e) {
      clearTimeout(tBuscar); var t = e.target.value.trim();
      tBuscar = setTimeout(function () { st.buscar = t; raiz.scrollTop = 0; pintar(); }, 250);
    });
    // Ventanita: el video sigue sonando con su cola mientras se navega; «Agrandar» vuelve a sus controles.
    function achicarRep(si) {
      if (!rep.classList.contains('abierto')) return;
      if (si && document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(function () {});
      rep.classList.toggle('mini', !!si);
      if (si) pintar(); else { var g = $('[data-rep-sig]', rep); if (g) g.focus(); }
    }
    function volver() {
      cerrarRep();
      if (enCapa) window.parent.postMessage({ tezcatl: 'videoteca-volver' }, location.origin);
    }
    // Navegación espacial con control de TV, además del manejo táctil de la tablet.
    document.addEventListener('keydown', function(e){
      var dirs={ArrowLeft:'l',ArrowRight:'r',ArrowUp:'u',ArrowDown:'d'}, dir=dirs[e.key], target=e.target;
      if(!dir || (target && /^(INPUT|TEXTAREA|VIDEO)$/.test(target.tagName)))return;
      var list=[].slice.call(raiz.querySelectorAll('button,input,video')).filter(function(x){return x.offsetParent!==null&&!x.disabled&&x.getClientRects().length;});if(!list.length)return;
      var active=document.activeElement, rect=active&&active.getBoundingClientRect?active.getBoundingClientRect():{left:0,top:0,width:0,height:0};
      var ax=rect.left+rect.width/2,ay=rect.top+rect.height/2,best=null,dist=Infinity;
      list.forEach(function(x){if(x===active)return;var r=x.getBoundingClientRect(),dx=r.left+r.width/2-ax,dy=r.top+r.height/2-ay;if(!(dir==='l'?dx< -4:dir==='r'?dx>4:dir==='u'?dy< -4:dy>4))return;var d=(dir==='l'||dir==='r')?Math.abs(dx)+Math.abs(dy)*2.5:Math.abs(dy)+Math.abs(dx)*2.5;if(d<dist){dist=d;best=x;}});
      if(best){e.preventDefault();e.stopPropagation();best.focus();if(best.scrollIntoView)best.scrollIntoView({block:'nearest',inline:'nearest'});}
    },true);
    // Atrás del control o del teclado: cierra lo de encima; sin nada abierto, vuelve a la vista.
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape' && e.key !== 'Backspace' && e.key !== 'GoBack' && e.key !== 'BrowserBack' && e.keyCode !== 461 && e.keyCode !== 10009) return;
      if (e.key === 'Backspace' && /^(INPUT|TEXTAREA)$/.test((e.target || {}).tagName || '')) return;
      e.preventDefault();
      // Atrás con el video grande lo achica (no lo corta); con la ventanita, sigue cerrando lo demás.
      if (rep.classList.contains('abierto') && !rep.classList.contains('mini')) return achicarRep(true);
      if (capaListas.classList.contains('abierta')) return capaListas.classList.remove('abierta');
      if (capaFicha.classList.contains('abierta')) return cerrarFicha();
      if (st.buscar) { st.buscar = ''; $('.vt-buscar input', raiz).value = ''; return pintar(); }
      if (st.cat) { st.cat = null; return pintar(); }
      volver();
    });

    cuerpo.innerHTML = '<div class="vt-vacio" style="padding-top:80px">Cargando la videoteca…</div>';
    cargar();
    return { recargar: cargar, cerrar: cerrarRep };
  }

  window.TezcatlVideoteca = { montar: montar };
})();
