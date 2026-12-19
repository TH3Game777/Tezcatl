// TVGym · navegación "estilo app" con el control remoto del Fire TV.
// Las flechas mueven un foco visible entre botones (los de TVGym y los del Cimarrón incrustado),
// OK pulsa el botón enfocado. En modo biblioteca se recorre todo Cimarrón.
// No cambia Cimarrón: solo lee sus elementos (mismo origen) y les pone una clase de foco.
(function () {
  'use strict';

  var frame = document.getElementById('cimarron'),
    current = null,
    FOCUS_CLASS = 'tvnav-focus',
    KEYS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Up: 'up', Down: 'down', Left: 'left', Right: 'right' },
    CODES = { 38: 'up', 40: 'down', 37: 'left', 39: 'right', 19: 'up', 20: 'down', 21: 'left', 22: 'right' };

  function library() {
    return !!(window.__tvgym && window.__tvgym.state && window.__tvgym.state.library);
  }
  function frameDoc() {
    try {
      return frame.contentDocument;
    } catch (_) {
      return null;
    }
  }
  function visible(el) {
    if (!el || el.disabled || el.hidden) return false;
    var win = el.ownerDocument.defaultView,
      r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) return false;
    var vw = win.innerWidth,
      vh = win.innerHeight;
    var offscreen = r.right < 0 || r.bottom < 0 || r.left > vw || r.top > vh;
    // En la biblioteca se puede bajar más allá de la pantalla, pero sin revisar las miles de canciones lejanas.
    if (offscreen && !(library() && el.ownerDocument !== document && r.bottom > -vh * 1.5 && r.top < vh * 2.5)) return false;
    // En la biblioteca hay miles de botones: basta con que tengan tamaño (rápido en el Fire TV).
    if (library() && el.ownerDocument !== document) return true;
    var style = win.getComputedStyle(el);
    if (style.visibility === 'hidden' || style.display === 'none' || Number(style.opacity) === 0) return false;
    // Algo encima (p. ej. la capa de desbloqueo) lo tapa: solo cuenta lo que está en pantalla.
    var cx = Math.min(vw - 1, Math.max(0, r.left + r.width / 2)),
      cy = Math.min(vh - 1, Math.max(0, r.top + r.height / 2)),
      hit = el.ownerDocument.elementFromPoint(cx, cy);
    return !hit || hit === el || el.contains(hit) || hit.contains(el) || library();
  }
  var FOCUSABLE = 'button, a[href], input:not([type=hidden]), select, textarea, summary, [tabindex]:not([tabindex="-1"])';
  function candidates() {
    var list = [];
    var d = frameDoc(), login = d && d.getElementById('ndDialog');
    if (login && login.open) {
      var controls = login.querySelectorAll(FOCUSABLE);
      for (var k = 0; k < controls.length; k++) if (visible(controls[k])) list.push(controls[k]);
      return list;
    }
    var tools = document.querySelectorAll('#tools button');
    for (var i = 0; i < tools.length; i++) if (visible(tools[i])) list.push(tools[i]);
    if (d) {
      var scope = library()
        ? d.querySelectorAll(FOCUSABLE)
        : d.querySelectorAll('#npPlayer .np-controls button, #npVideoRetry');
      for (var j = 0; j < scope.length; j++) if (visible(scope[j])) list.push(scope[j]);
    }
    return list;
  }
  // Rectángulo en coordenadas de la TV (los del iframe se desplazan por su posición).
  function rect(el) {
    var r = el.getBoundingClientRect();
    if (el.ownerDocument === document) return r;
    var f = frame.getBoundingClientRect();
    return { left: r.left + f.left, right: r.right + f.left, top: r.top + f.top, bottom: r.bottom + f.top, width: r.width, height: r.height };
  }
  function center(r) {
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }

  function setFocus(el) {
    if (current && current !== el) current.classList.remove(FOCUS_CLASS);
    current = el;
    if (!el) return;
    el.classList.add(FOCUS_CLASS);
    try {
      if (el.ownerDocument !== document && document.activeElement !== frame) frame.focus();
      el.focus({ preventScroll: true });
    } catch (_) {}
    if (library() && el.ownerDocument !== document && el.scrollIntoView) {
      try {
        el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      } catch (_) {
        el.scrollIntoView(false);
      }
    }
  }
  function ensureFocus(list) {
    list = list || candidates();
    if (current && list.indexOf(current) >= 0) return current;
    var d = frameDoc(),
      preferred = d && d.getElementById(library() ? 'btnLibrary' : 'npPlay');
    if (library()) preferred = document.getElementById('btnLibrary');
    setFocus(list.indexOf(preferred) >= 0 ? preferred : list[0] || null);
    return current;
  }

  function move(direction) {
    var list = candidates();
    if (!ensureFocus(list)) return;
    // Avanzar en el orden del formulario. Izquierda y derecha siguen moviendo el cursor.
    if (current.closest('#ndDialog[open]') && (direction === 'up' || direction === 'down')) {
      var next = list.indexOf(current) + (direction === 'down' ? 1 : -1);
      if (list[next]) setFocus(list[next]);
      return;
    }
    var from = rect(current),
      a = center(from),
      best = null,
      bestScore = Infinity;
    list.forEach(function (el) {
      if (el === current) return;
      var r = rect(el),
        b = center(r),
        dx = b.x - a.x,
        dy = b.y - a.y,
        primary,
        side;
      if (direction === 'left') (primary = -dx), (side = Math.abs(dy));
      else if (direction === 'right') (primary = dx), (side = Math.abs(dy));
      else if (direction === 'up') (primary = -dy), (side = Math.abs(dx));
      else (primary = dy), (side = Math.abs(dx));
      if (primary <= 2) return;
      // Más cerca en la dirección pedida y lo más alineado posible.
      var score = primary + side * 2.2;
      if (score < bestScore) {
        bestScore = score;
        best = el;
      }
    });
    if (best) setFocus(best);
  }

  function isTextField(el) {
    return el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) && !/^(button|checkbox|radio|range|submit)$/i.test(el.type || '');
  }
  function onKey(event) {
    var cover = document.getElementById('unlock');
    if (cover && !cover.hidden) return;
    var direction = KEYS[event.key] || CODES[event.keyCode];
    if (event.isComposing) return;
    // Un toque o el teclado en pantalla pueden mover el foco sin pasar por las flechas.
    var active = isTextField(event.target) ? event.target : current;
    if (direction) {
      if (active !== current) setFocus(active);
      // Dentro de un campo de texto, izquierda/derecha mueven el cursor del texto.
      if (isTextField(active) && (direction === 'left' || direction === 'right')) return;
      event.preventDefault();
      event.stopPropagation();
      move(direction);
      return;
    }
    if (event.key === 'Enter' || event.keyCode === 13 || event.keyCode === 23) {
      if (isTextField(event.target) || !ensureFocus() || isTextField(current)) return;
      event.preventDefault();
      event.stopPropagation();
      current.click();
      setTimeout(ensureFocus, 300);
    }
  }
  function attach(doc) {
    if (!doc || doc.__tvnav) return;
    doc.__tvnav = true;
    // En la ventana (antes que tv.js): la primera pulsación solo desbloquea el sonido.
    (doc.defaultView || window).addEventListener('keydown', onKey, true);
  }
  attach(document);
  frame.addEventListener('load', function () {
    current = null;
    attach(frameDoc());
    setTimeout(ensureFocus, 1600);
  });
  if (frameDoc() && frameDoc().readyState === 'complete') attach(frameDoc());
  // Si el botón enfocado desaparece (cambio de modo, video que se abre…), el foco pasa a otro.
  setInterval(function () {
    if (current && candidates().indexOf(current) < 0) {
      current.classList.remove(FOCUS_CLASS);
      current = null;
      ensureFocus();
    }
  }, 1500);
  window.__tvnav = { focus: setFocus, move: move, candidates: candidates, current: function () { return current; } };
})();
