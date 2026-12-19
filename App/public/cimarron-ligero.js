(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var audio = $('audio'), lista = [], indice = -1, consulta = '', offset = 0, solicitud = 0;
  function estado(texto) { $('estado').textContent = texto; }
  function sesion() {
    try {
      var s = JSON.parse(localStorage.getItem('navidromePlayerRememberV1') || 'null') || JSON.parse(sessionStorage.getItem('navidromePlayerSessionV1') || 'null');
      return s && s.auth && s.auth.token && s.auth.salt && s.username ? s : null;
    } catch (e) { return null; }
  }
  function url(metodo, params) {
    var s = sesion();
    if (!s) throw new Error('No hay una sesión guardada de Cimarrón en este navegador.');
    // El puente de Tezcatl reenvía /rest al mismo servidor de música; nunca usa un origen guardado distinto.
    var u = new URL('/rest/' + metodo + '.view', location.origin);
    var datos = { u: s.username, t: s.auth.token, s: s.auth.salt, v: '1.16.1', c: 'TezcatlLigero', f: 'json' };
    Object.keys(params || {}).forEach(function (k) { datos[k] = params[k]; });
    Object.keys(datos).forEach(function (k) { u.searchParams.set(k, String(datos[k])); });
    return u.toString();
  }
  function buscar(mas) {
    if (!mas) { consulta = $('consulta').value.trim(); offset = 0; lista = []; $('resultados').textContent = ''; }
    if (!consulta) return;
    var actual = ++solicitud; $('mas').hidden = true; estado('Buscando…');
    var destino;
    try { destino = url('search3', { query: consulta, songCount: 30, songOffset: offset, albumCount: 0, artistCount: 0 }); }
    catch (e) { estado(e.message); return; }
    fetch(destino, { cache: 'no-store' }).then(function (r) { if (!r.ok) throw Error('No se pudo consultar la biblioteca.'); return r.json(); }).then(function (d) {
      if (actual !== solicitud) return;
      var respuesta = d['subsonic-response'];
      if (!respuesta || respuesta.status !== 'ok') throw Error('La sesión no es válida o Navidrome no responde.');
      var canciones = (respuesta.searchResult3 || {}).song || [];
      if (!Array.isArray(canciones)) canciones = [canciones];
      canciones.forEach(function (c) {
        var n = lista.length; lista.push(c);
        var b = document.createElement('button'), titulo = document.createElement('span'), artista = document.createElement('small');
        b.type = 'button'; titulo.textContent = c.title || 'Sin título'; artista.textContent = c.artist || 'Artista desconocido';
        b.appendChild(titulo); b.appendChild(artista); b.onclick = function () { reproducir(n); }; $('resultados').appendChild(b);
      });
      offset += canciones.length; $('mas').hidden = canciones.length < 30;
      estado(lista.length ? 'Elige una canción para escucharla aquí.' : 'No se encontraron canciones.');
    }).catch(function () { if (actual === solicitud) estado('No se pudo cargar la biblioteca. Comprueba la conexión y la sesión.'); });
  }
  function reproducir(n) {
    if (n < 0 || n >= lista.length) return;
    var pista = lista[n]; indice = n;
    try { audio.src = url('stream', { id: pista.id, format: 'mp3', maxBitRate: 192 }); }
    catch (e) { estado(e.message); return; }
    $('pista').textContent = (pista.title || 'Sin título') + ' · ' + (pista.artist || 'Artista desconocido');
    estado('Formato solicitado: MP3.');
    var intento = audio.play(); if (intento && intento.catch) intento.catch(function () { estado('Toca Reproducir para habilitar el sonido.'); });
  }
  $('buscar').onsubmit = function (e) { e.preventDefault(); buscar(false); };
  $('mas').onclick = function () { buscar(true); };
  $('anterior').onclick = function () { reproducir(indice - 1); };
  $('siguiente').onclick = function () { reproducir(indice + 1); };
  $('pausa').onclick = function () { if (audio.paused) { var p = audio.play(); if (p && p.catch) p.catch(function () { estado('No se pudo iniciar el audio.'); }); } else audio.pause(); };
  audio.onplay = function () { $('pausa').textContent = '⏸ Pausar'; };
  audio.onpause = function () { $('pausa').textContent = '▶ Reproducir'; };
  audio.onended = function () { if (indice + 1 < lista.length) reproducir(indice + 1); else estado('Terminó la lista de resultados.'); };
  audio.onerror = function () { if (audio.getAttribute('src')) estado('No se pudo reproducir el audio MP3 en este dispositivo.'); };
  estado(sesion() ? 'Sesión disponible. Busca una canción.' : 'No hay una sesión guardada de Cimarrón en este navegador.');
}());
