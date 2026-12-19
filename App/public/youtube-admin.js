/* Tezcatl · administración de YouTube (PC). */
(function () {
  var API = '/t/api/youtube/admin';
  var PESTANAS = ['novedades', 'suscripciones', 'listas', 'historial', 'buscar'];
  var PANTALLAS = ['cocina', 'comedor', 'sala', 'tvsnes', 'tvviejo', 'tvhabitacion', 'pc'];
  var NOM = { novedades: 'Novedades', suscripciones: 'Suscripciones', listas: 'Listas', historial: 'Historial', buscar: 'Buscar' };
  var NOM_PANT = { cocina: 'Cocina', comedor: 'Comedor', sala: 'Sala', tvsnes: 'TV SNES', tvviejo: 'TV viejo', tvhabitacion: 'Habitación', pc: 'PC' };

  var form = document.getElementById('form');
  var chips = document.getElementById('pestanas');
  var porPantalla = document.getElementById('porPantalla');
  var mensaje = document.getElementById('estado');

  function chip(pest, on) {
    return '<label class="chip"><input type="checkbox" data-pest="' + pest + '"' + (on ? ' checked' : '') + '> ' + NOM[pest] + '</label>';
  }
  PESTANAS.forEach(function (p) { chips.insertAdjacentHTML('beforeend', chip(p, true)); });
  PANTALLAS.forEach(function (pant) {
    var fila = document.createElement('div');
    fila.className = 'pantalla';
    fila.innerHTML = '<span class="np">' + NOM_PANT[pant] + '</span>';
    PESTANAS.forEach(function (p) { fila.insertAdjacentHTML('beforeend', chip(pant + ':' + p, true)); });
    porPantalla.appendChild(fila);
  });

  // Al cambiar una pestaña global, actualiza las pantallas que aún heredaban el valor anterior.
  chips.addEventListener('change', function (evento) {
    var global = evento.target, clave = global.getAttribute('data-pest');
    if (PESTANAS.indexOf(clave) < 0) return;
    PANTALLAS.forEach(function (pant) {
      var opcion = porPantalla.querySelector('input[data-pest="' + pant + ':' + clave + '"]');
      if (opcion && opcion.checked !== global.checked) opcion.checked = global.checked;
    });
  });

  function pintar(a) {
    a = a || {};
    var g = a.pestanas || {};
    Array.prototype.forEach.call(chips.querySelectorAll('input[data-pest]'), function (b) {
      b.checked = g[b.getAttribute('data-pest')] !== false;
    });
    var pp = a.pestanasPantalla || {};
    PANTALLAS.forEach(function (pant) {
      var sobre = pp[pant] || {};
      PESTANAS.forEach(function (p) {
        var el = porPantalla.querySelector('input[data-pest="' + pant + ':' + p + '"]');
        if (el) el.checked = (sobre[p] !== undefined ? sobre[p] : g[p]) !== false;
      });
    });
    form.safeSearch.value = a.safeSearch || 'none';
    form.region.value = a.region || 'CO';
    form.idioma.value = a.idioma || 'es';
    form.novedadesMinimo.value = a.novedadesMinimo == null ? 180 : a.novedadesMinimo;
    form.ocultarMusica.checked = a.ocultarMusica !== false;
    form.ocultarNoEmbebible.checked = !!a.ocultarNoEmbebible;
    form.inicio.value = a.inicio || '';
    form.canales.value = (a.bloqueados && a.bloqueados.canales || []).join('\n');
    form.palabras.value = (a.bloqueados && a.bloqueados.palabras || []).join('\n');
  }

  var botonForm = form.querySelector('button[type="submit"]');
  botonForm.disabled = true;
  Tezcatl.pedir(API).then(function (r) { pintar(r.ajustes); botonForm.disabled = false; }, function (e) { mensaje.textContent = 'No se pudo cargar: ' + e.message; });

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var g = {};
    Array.prototype.forEach.call(chips.querySelectorAll('input[data-pest]'), function (b) { g[b.getAttribute('data-pest')] = b.checked; });
    var pp = {};
    PANTALLAS.forEach(function (pant) {
      var t = {};
      PESTANAS.forEach(function (p) {
        var el = porPantalla.querySelector('input[data-pest="' + pant + ':' + p + '"]');
        if (el && el.checked !== g[p]) t[p] = el.checked;
      });
      pp[pant] = t;
    });
    var cuerpo = {
      pestanas: g,
      pestanasPantalla: pp,
      inicio: form.inicio.value.trim(),
      safeSearch: form.safeSearch.value,
      region: form.region.value.trim(),
      idioma: form.idioma.value.trim(),
      novedadesMinimo: Number(form.novedadesMinimo.value),
      ocultarMusica: form.ocultarMusica.checked,
      ocultarNoEmbebible: form.ocultarNoEmbebible.checked,
      bloqueados: {
        canales: form.canales.value.split('\n').map(function (s) { return s.trim(); }).filter(Boolean),
        palabras: form.palabras.value.split('\n').map(function (s) { return s.trim(); }).filter(Boolean)
      }
    };
    var boton = form.querySelector('button[type="submit"]');
    boton.disabled = true; boton.textContent = 'Guardando…';
    Tezcatl.pedir(API, { cuerpo: cuerpo }).then(function (r) {
      pintar(r.ajustes); mensaje.textContent = 'Guardado. Las pantallas lo toman al recargar o en su refresco (máx. 10 min).';
    }, function (err) {
      mensaje.textContent = 'Error: ' + err.message;
    }).finally(function () { boton.disabled = false; boton.textContent = 'Guardar'; });
  });
})();

(function () {
  var api = '/t/api/youtube/', pedir = Tezcatl.pedir;
  var sel = document.getElementById('seleccion'), campos = sel.elements;
  var resultado = document.getElementById('resultado'), par = document.getElementById('par');
  var revision, caduca;
  function error(e) { resultado.textContent = e.message; }
  pedir(api + 'estado').then(function (r) {
    document.getElementById('conexion').textContent = r.edicion ? 'Edición autorizada' : r.conectado ? 'Conectado en modo de lectura' : 'Cuenta sin conectar';
  }).catch(error);
  document.getElementById('codigo').onclick = function () {
    pedir(api + 'codigo', { cuerpo: {} }).then(function (r) {
      par.textContent = 'Código de un solo uso · ' + r.codigo + ' · Válido por 5 minutos';
      clearTimeout(caduca); caduca = setTimeout(function () { par.textContent = 'El código venció.'; }, 300000);
    }).catch(function (e) { par.textContent = e.message; });
  };
  document.getElementById('revocar').onclick = function () {
    if (confirm('¿Retirar el permiso de edición de todas las pantallas vinculadas?')) pedir(api + 'revocar', { cuerpo: {} }).then(function () {
      clearTimeout(caduca); par.textContent = 'Pantallas desvinculadas.';
    }).catch(function (e) { par.textContent = e.message; });
  };
  function rellenar(r) {
    var p = r.preferencias; revision = r.revision;
    campos.nombre.value = p.nombre; campos.minutosLargos.value = p.minutosLargos;
    campos.ocultarTerminados.checked = p.ocultarTerminados;
    ['favoritos', 'intereses', 'excluir'].forEach(function (k) { campos[k].value = p[k].join('\n'); });
    campos.temas.value = p.temas.map(function (t) { return t.titulo + ' = ' + t.palabras.join(', '); }).join('\n');
    campos.aplicar.disabled = campos.exportar.disabled = false;
  }
  function lineas(campo) { return campo.value.split(/\r?\n/).map(function (s) { return s.trim(); }).filter(Boolean); }
  function leer() {
    return { nombre: campos.nombre.value, minutosLargos: Number(campos.minutosLargos.value), ocultarTerminados: campos.ocultarTerminados.checked,
      favoritos: lineas(campos.favoritos), intereses: lineas(campos.intereses), excluir: lineas(campos.excluir),
      temas: lineas(campos.temas).map(function (s) {
        var i = s.indexOf('=');
        return { titulo: i < 1 ? '' : s.slice(0, i).trim(), palabras: s.slice(i + 1).split(',').map(function (v) { return v.trim(); }).filter(Boolean) };
      }) };
  }
  pedir(api + 'preferencias').then(rellenar, error);
  function enviar(aplicar) {
    campos.aplicar.disabled = campos.exportar.disabled = true;
    pedir(api + 'preferencias', { cuerpo: { revision: revision, cambios: leer(), aplicar: aplicar } }).then(function (r) {
      if (aplicar) { rellenar(r); resultado.textContent = 'Selección guardada. Recarga la portada para verla.'; return; }
      var a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([JSON.stringify({ revision: revision, cambios: r.preferencias }, null, 2)], { type: 'application/json' }));
      a.download = 'seleccion-tezcatl.json'; a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 3000);
      resultado.textContent = 'Selección exportada sin modificar la portada.';
    }).catch(error).finally(function () { campos.aplicar.disabled = campos.exportar.disabled = false; });
  }
  sel.onsubmit = function (e) { e.preventDefault(); enviar(true); };
  campos.exportar.onclick = function () { enviar(false); };
})();
