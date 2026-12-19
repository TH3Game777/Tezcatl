// TVGym · lógica de la pantalla del gimnasio.
// - Izquierda: replica en vivo el entrenamiento que corre en Ocelotl en el celular (SSE /entrenamiento/api/live/events).
// - Derecha: Cimarrón real dentro de un iframe del mismo origen, con una capa CSS de "gimnasio".
// - Campana de fin de descanso en la TV, bajando la música mientras suena.
(function () {
  'use strict';

  var $ = function (id) {
    return document.getElementById(id);
  };
  var BELL_URL = '/entrenamiento/assets/boxing-round-end-bell.mp3';
  var state = {
    view: null,
    offset: 0,
    restSeen: null,
    bellArmed: false,
    restDoneUntil: 0,
    lastRun: null,
    lastRunLoadedAt: 0,
    library: false,
    unlocked: false,
    linkOk: false
  };

  function serverNow() {
    return Date.now() + state.offset;
  }
  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function clock(ms) {
    var s = Math.max(0, Math.floor(ms / 1000)),
      h = Math.floor(s / 3600),
      m = Math.floor((s % 3600) / 60),
      sec = s % 60;
    return (h ? h + ':' + String(m).padStart(2, '0') : String(m)) + ':' + String(sec).padStart(2, '0');
  }
  function countdown(ms) {
    var s = Math.max(0, Math.ceil(ms / 1000));
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  }

  // ------------------------------------------------------------------ conexión en vivo
  var source = null,
    pollTimer = 0;
  function setLink(ok, text) {
    state.linkOk = ok;
    if (ok && state.view && state.view.active && state.view.stale) {
      ok = false;
      text = 'Señal antigua · Esperando al celular';
    }
    var node = $('trLink');
    node.className = 'tr-link ' + (ok ? 'ok' : 'bad');
    node.textContent = text;
  }
  function connectLive() {
    if (!window.EventSource) return startPolling();
    try {
      source = new EventSource('/entrenamiento/api/live/events');
    } catch (_) {
      return startPolling();
    }
    state.lastEventAt = Date.now();
    source.addEventListener('live', function (event) {
      state.lastEventAt = Date.now();
      try {
        apply(JSON.parse(event.data));
      } catch (error) {
        if (window.console) console.error('TVGym: no se pudo aplicar el estado en vivo', error);
      }
    });
    source.addEventListener('ping', function (event) {
      state.lastEventAt = Date.now();
      try {
        state.offset = JSON.parse(event.data).serverNow - Date.now();
      } catch (_) {}
    });
    source.onopen = function () {
      state.lastEventAt = Date.now();
      setLink(true, 'En vivo con Ocelotl');
    };
    source.onerror = function () {
      setLink(false, 'Reconectando con Ocelotl…');
    };
  }
  // Respaldo permanente: el canal en vivo del Fire TV a veces se queda callado sin dar error
  // (la TV solo se ponía al día al recargar). Cada 2 s se consulta el estado y solo se aplica si cambió;
  // si el canal no da señales (el servidor envía un aviso cada 15 s), se vuelve a abrir.
  function startPolling() {
    if (pollTimer) return;
    pollTimer = setInterval(function () {
      poll();
      if (source && Date.now() - (state.lastEventAt || 0) > 40000) {
        try {
          source.close();
        } catch (_) {}
        source = null;
        connectLive();
      }
    }, 2000);
    poll();
  }
  function stopPolling() {
    clearInterval(pollTimer);
    pollTimer = 0;
  }
  function poll() {
    if (state.pollBusy) return;
    state.pollBusy = true;
    var previous = state.view;
    fetch('/entrenamiento/api/live', { cache: 'no-store' })
      .then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      })
      .then(function (view) {
        if (previous !== state.view) return;
        setLink(true, 'En vivo con Ocelotl');
        var known = state.view;
        if (known && view && known.rev === view.rev && known.active === view.active && known.stale === view.stale) return;
        apply(view);
      })
      .catch(function () {
        if (previous === state.view) setLink(false, 'Sin conexión con Ocelotl');
      }).finally(function () { state.pollBusy = false; });
  }

  function apply(view) {
    if (!view || typeof view.active !== 'boolean' || (view.active && !view.live)) return;
    if (view.serverNow) state.offset = view.serverNow - Date.now();
    var before = state.view && state.view.live;
    var prevLive = state.view && state.view.active ? state.view.live : null;
    state.view = view;
    setLink(true, 'En vivo con Ocelotl');
    var live = view && view.active ? view.live : null;
    // Al terminar una rutina de fuerza queda el resumen en pantalla hasta la siguiente sesión (máx. 3 h).
    if (live) state.summary = null;
    else if (prevLive && prevLive.type !== 'Cardio' && (prevLive.exercises || []).some(function (e) {
      return (e.sets || []).some(function (x) { return x.done; });
    })) state.summary = { live: prevLive, endedAt: serverNow() };
    watchRest(before && before.rest, live && live.rest);
    setBasicMusic(!!(live && live.type === 'Cardio'));
    render();
  }

  // ------------------------------------------------------------------ campana
  var bell = null,
    bellContext = null,
    bellBuffer = null;
  function primeBell() {
    if (!bell) {
      bell = new Audio(BELL_URL);
      bell.preload = 'auto';
    }
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (AC && !bellContext) {
        bellContext = new AC();
        fetch(BELL_URL)
          .then(function (r) {
            return r.arrayBuffer();
          })
          .then(function (data) {
            return new Promise(function (resolve, reject) {
              bellContext.decodeAudioData(data, resolve, reject);
            });
          })
          .then(function (buffer) {
            bellBuffer = buffer;
          })
          .catch(function () {});
      }
      if (bellContext && bellContext.state === 'suspended') bellContext.resume();
    } catch (_) {}
  }
  // Orden (pendiente "la campana suena en el celular y no en la TV", 2026-11-24):
  // 1) un <audio> creado DENTRO del iframe de Cimarrón: ese documento ya reproduce música, así que el Fire TV
  //    no le bloquea el sonido; 2) Web Audio de esta página (reanudándolo si se durmió); 3) <audio> de esta página.
  // Si todo falla, vuelve a aparecer «🔔 Activar sonido» para que una pulsación lo desbloquee.
  var frameBell = null;
  function frameBellElement() {
    var w = frameWin();
    if (!w || !w.Audio) return null;
    if (!frameBell || frameBell.__win !== w) {
      try {
        frameBell = new w.Audio(BELL_URL);
        frameBell.preload = 'auto';
        frameBell.__win = w;
      } catch (_) {
        frameBell = null;
      }
    }
    return frameBell;
  }
  function soundBlocked() {
    state.unlocked = false;
    $('btnSound').hidden = false;
  }
  function ringBell() {
    duckMusic(3800);
    try {
      if (bellContext && bellContext.state === 'suspended') bellContext.resume();
    } catch (_) {}
    var el = frameBellElement();
    if (el) {
      try {
        el.currentTime = 0;
        var p = el.play();
        if (p && p.catch) p.catch(ringBellHere);
        return;
      } catch (_) {}
    }
    ringBellHere();
  }
  function ringBellHere() {
    try {
      if (bellContext && bellBuffer && bellContext.state === 'running') {
        var node = bellContext.createBufferSource();
        node.buffer = bellBuffer;
        node.connect(bellContext.destination);
        node.start(0);
        return;
      }
    } catch (_) {}
    try {
      if (!bell) bell = new Audio(BELL_URL);
      bell.currentTime = 0;
      var p = bell.play();
      if (p && p.catch) p.catch(soundBlocked);
    } catch (_) {
      soundBlocked();
    }
  }
  // El descanso "suena" una sola vez: al llegar a cero en la TV, o si el celular lo cierra justo a tiempo.
  function watchRest(previous, rest) {
    if (rest && rest.running && rest.endsAt) {
      if (rest.endsAt - serverNow() > 1500) state.bellArmed = true;
      state.restSeen = rest;
      return;
    }
    if (previous && previous.running && state.bellArmed) {
      var left = (previous.endsAt || 0) - serverNow();
      state.bellArmed = false;
      if (left <= 2500) {
        ringBell();
        state.restDoneUntil = Date.now() + 2500;
      }
    }
    state.restSeen = rest || null;
  }
  function tickRest() {
    var rest = state.restSeen;
    if (rest && rest.running && state.bellArmed && rest.endsAt - serverNow() <= 0) {
      state.bellArmed = false;
      ringBell();
      state.restDoneUntil = Date.now() + 2500;
    }
    renderRest();
  }

  // ------------------------------------------------------------------ Cimarrón (iframe)
  var frame = $('cimarron'),
    duckTimer = 0,
    duckSaved = null;
  function frameDoc() {
    try {
      return frame.contentDocument;
    } catch (_) {
      return null;
    }
  }
  function frameWin() {
    try {
      return frame.contentWindow;
    } catch (_) {
      return null;
    }
  }
  function frameEl(id) {
    var d = frameDoc();
    return d ? d.getElementById(id) : null;
  }
  function duckMusic(ms) {
    var media = [frameEl('ndAudio'), frameEl('npVideoElement')].filter(Boolean);
    if (!media.length) return;
    if (!duckSaved)
      duckSaved = media.map(function (m) {
        return [m, m.volume];
      });
    media.forEach(function (m) {
      m.volume = Math.min(m.volume, 0.25);
    });
    clearTimeout(duckTimer);
    duckTimer = setTimeout(function () {
      (duckSaved || []).forEach(function (pair) {
        pair[0].volume = pair[1];
      });
      duckSaved = null;
    }, ms);
  }
  function setBasicMusic(basic) {
    var d = frameDoc();
    if (d && d.documentElement) d.documentElement.classList.toggle('tvgym-basic', basic);
  }
  // Cimarrón conserva la sesión por origen. La nota de reproducción puede quedar desactualizada.
  function needsMusicLogin() {
    var w = frameWin(), player = w && w.personalMusicPlayer;
    if (player && typeof player.isConnected === 'function') return !player.isConnected();
    var note = frameEl('ndPlaybackNote');
    return !!note && /Conecta Navidrome/i.test(note.textContent || '');
  }
  function musicLoginHint() {
    if (frame.hidden || Date.now() < (state.noticeUntil || 0)) return;
    var hint = $('musicHint');
    hint.hidden = state.library || !needsMusicLogin();
    if (!hint.hidden) hint.textContent = 'Abre “♫ Biblioteca” y conecta Navidrome en esta dirección de Gimnasio.';
  }
  function setLibrary(on) {
    if (on && frame.hidden) return;
    state.library = on;
    $('tv').classList.toggle('library', on);
    var d = frameDoc();
    if (d && d.documentElement) d.documentElement.classList.toggle('tvgym-library', on);
    $('btnLibrary').textContent = on ? '✕ Volver al gym' : '♫ Biblioteca';
    var dialog = frameEl('ndDialog');
    if (!on) {
      if (dialog && dialog.open) dialog.close();
      musicLoginHint();
      focusPlayer();
      return;
    }
    $('musicHint').hidden = true;
    // Abrir el formulario del propio reproductor sin acceder a sus datos de sesión.
    var w = frameWin(), player = w && w.personalMusicPlayer;
    if (dialog && !dialog.open && player && typeof player.open === 'function' && needsMusicLogin()) {
      player.open();
      var user = frameEl('ndUsername');
      // Esperar a que termine el cambio de tamaño del marco y el evento de menú.
      requestAnimationFrame(function () {
        if (!dialog.open || !user || !state.library) return;
        if (window.__tvnav) window.__tvnav.focus(user);
        else user.focus();
      });
    }
  }
  function focusPlayer() {
    var play = frameEl('npPlay');
    if (!play && state.unlocked) $('btnInicio').focus();
    if (play && window.__tvnav) window.__tvnav.focus(play);
    else if (play) {
      try {
        frame.focus();
        play.focus();
      } catch (_) {}
    }
  }
  function lower(value) {
    return String(value || '')
      .trim()
      .toLowerCase();
  }
  // Clave de catálogo de la canción que suena. Igual que Cimarrón (videoAssignmentForTrack): por clave,
  // por id de Navidrome o por título + artista, porque el evento a veces llega sin clave.
  function currentSongKey(eventKey) {
    var w = frameWin(),
      bridge = w && w.__musicCatalogBridge,
      catalog = bridge && bridge.getCatalog ? bridge.getCatalog() : null,
      songs = (catalog && catalog.songs) || [],
      info = null;
    try {
      info = w.personalMusicPlayer && w.personalMusicPlayer.currentTrackInfo ? w.personalMusicPlayer.currentTrackInfo() : null;
    } catch (_) {}
    info = info || {};
    var key = String(eventKey || info.key || info.catalogKey || '');
    if (key && catalog && catalog.manual && catalog.manual[key]) return key;
    var song =
      (key &&
        songs.find(function (s) {
          return String(s.key) === key;
        })) ||
      (info.id &&
        songs.find(function (s) {
          return String(s.navidromeId || '') === String(info.id);
        })) ||
      (info.title &&
        songs.find(function (s) {
          return lower(s.title) === lower(info.title) && lower(s.artist) === lower(info.artist);
        }));
    return song ? String(song.key) : key;
  }
  function videoClipsFor(key) {
    var w = frameWin(),
      bridge = w && w.__musicCatalogBridge,
      catalog = bridge && bridge.getCatalog ? bridge.getCatalog() : null,
      list = catalog && catalog.manual && key ? catalog.manual[key] : null;
    return Array.isArray(list)
      ? list.filter(function (v) {
          return v && (typeof v === 'string' || v.path || v.name || v.handleKey);
        })
      : [];
  }
  function showNotice(text, ms) {
    var hint = $('musicHint');
    state.noticeUntil = Date.now() + (ms || 6000);
    hint.textContent = text;
    hint.hidden = false;
    setTimeout(function () {
      if (Date.now() >= state.noticeUntil) hint.hidden = true;
    }, (ms || 6000) + 50);
  }
  // Preferencia: video si la canción lo tiene; si no, queda la letra (o la animación de las instrumentales).
  // Antes de abrirlo se comprueba que el archivo exista en el disco de videos: si falta, la música sigue
  // con la letra en vez de quedarse en silencio con un video roto.
  var trackToken = 0;
  function onTrack(event) {
    var token = ++trackToken,
      eventKey = event && event.detail ? String(event.detail.key || '') : '';
    var dialog = frameEl('npVideoDialog');
    if (dialog && dialog.open && !state.library) dialog.close();
    setTimeout(function () {
      if (token !== trackToken) return;
      var dlg = frameEl('npVideoDialog'),
        button = frameEl('npVideo');
      if (!dlg || !button || dlg.open || state.library) return;
      var key = currentSongKey(eventKey);
      if (!videoClipsFor(key).length) return;
      fetch('/api/video?key=' + encodeURIComponent(key) + '&index=0', { method: 'HEAD', cache: 'no-store' })
        .then(function (r) {
          if (token !== trackToken || state.library) return;
          var current = frameEl('npVideoDialog');
          if (!current || current.open) return;
          if (r.ok) button.click();
          else showNotice('El video de esta canción no está en el disco de videos (revisa su asociación en Cimarrón). Sigue con la letra.', 8000);
        })
        .catch(function () {});
    }, 900);
  }
  // Fondo del escenario de la letra: la portada de la canción, oscurecida (sin desenfoque, que pesa en el Fire TV).
  function updateStageBackdrop() {
    var d = frameDoc(),
      stage = d && d.querySelector('.np-lyrics'),
      art = frameEl('npArtwork');
    if (!stage) return;
    var layer = d.getElementById('tvgymBackdrop');
    if (!layer) {
      layer = d.createElement('div');
      layer.id = 'tvgymBackdrop';
      stage.insertBefore(layer, stage.firstChild);
    }
    var src = art && !art.hidden && art.getAttribute('src') ? art.src : '';
    if (layer.dataset.src !== src) {
      layer.dataset.src = src;
      layer.style.backgroundImage = src ? 'url("' + src.replace(/"/g, '%22') + '")' : 'none';
    }
  }
  // ---- Una sola reproducción y un solo juego de botones (27 nov 2026) ----
  // Cuando la canción tiene videoclip, el video (con su sonido) reemplaza al audio: nunca suenan los dos.
  // Los botones de la música de Cimarrón manejan entonces el video; el video no muestra controles propios.
  function videoActive() {
    var dlg = frameEl('npVideoDialog'),
      video = frameEl('npVideoElement');
    return !!(dlg && dlg.open && video && video.getAttribute('src'));
  }
  function silenceSongAudio(d) {
    var list = d.querySelectorAll('audio');
    for (var i = 0; i < list.length; i++) if (!list[i].paused) list[i].pause();
  }
  function formatTime(seconds) {
    seconds = Math.max(0, Math.floor(seconds || 0));
    return String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0');
  }
  function installSingleTransport(w, d) {
    if (d.__tvgymTransport) return;
    d.__tvgymTransport = true;
    // Si arranca algún audio mientras el video suena (mezcla entre canciones, botón ▶…), se calla.
    d.addEventListener(
      'playing',
      function (event) {
        var target = event.target,
          video = frameEl('npVideoElement');
        if (state.library || !videoActive()) return;
        if (target && target.tagName === 'AUDIO' && video && !video.paused) target.pause();
        if (target === video) {
          silenceSongAudio(d);
          video.controls = false;
          video.removeAttribute('controls');
        }
      },
      true
    );
    // Los botones de siempre, aplicados al video cuando está abierto.
    d.addEventListener(
      'click',
      function (event) {
        if (state.library || !videoActive()) return;
        var button = event.target && event.target.closest ? event.target.closest('button') : null,
          video = frameEl('npVideoElement'),
          dlg = frameEl('npVideoDialog');
        if (!button || !video) return;
        if (button.id === 'npPlay') {
          event.preventDefault();
          event.stopImmediatePropagation();
          silenceSongAudio(d);
          var p = video.play();
          if (p && p.catch) p.catch(function () {});
        } else if (button.id === 'npPause') {
          event.preventDefault();
          event.stopImmediatePropagation();
          video.pause();
        } else if (button.id === 'npStop') {
          // Detener: se cierra el video y Cimarrón detiene la canción como siempre.
          video.pause();
          if (dlg.open) dlg.close();
        }
        // Anterior/siguiente los resuelve Cimarrón: al cambiar de canción se abre el video de la nueva.
      },
      true
    );
    // La barra de tiempo muestra (y mueve) el video mientras está abierto.
    var seek = d.getElementById('npSeek');
    if (seek) {
      ['input', 'change'].forEach(function (type) {
        seek.addEventListener(
          type,
          function (event) {
            if (state.library || !videoActive()) return;
            event.preventDefault();
            event.stopImmediatePropagation();
            var video = frameEl('npVideoElement'),
              length = Number(video && video.duration);
            if (video && length > 0 && Number.isFinite(length)) {
              try {
                video.currentTime = (Number(seek.value) / 1000) * length;
              } catch (_) {}
            }
          },
          true
        );
      });
    }
    var video = d.getElementById('npVideoElement');
    if (video) {
      video.controls = false;
      video.removeAttribute('controls');
      video.addEventListener('timeupdate', function () {
        if (state.library || !videoActive()) return;
        var length = Number(video.duration),
          t = Number(video.currentTime) || 0,
          elapsed = d.getElementById('npElapsed'),
          total = d.getElementById('npDuration'),
          bar = d.getElementById('npSeek');
        if (!(length > 0 && Number.isFinite(length))) length = 0;
        if (bar && d.activeElement !== bar) bar.value = length ? String(Math.round((t / length) * 1000)) : '0';
        if (elapsed) elapsed.textContent = formatTime(t);
        if (total) total.textContent = length ? '-' + formatTime(length - t) : '--:--';
      });
    }
  }
  // Si el video falla al cargar, se cierra y la canción sigue sonando con la letra.
  function watchVideoErrors() {
    var video = frameEl('npVideoElement');
    if (!video || video.__tvgymWatched) return;
    video.__tvgymWatched = true;
    video.addEventListener('error', function () {
      if (state.library) return;
      setTimeout(function () {
        var dlg = frameEl('npVideoDialog'),
          audio = frameEl('ndAudio');
        if (!dlg || !dlg.open) return;
        var retry = frameEl('npVideoRetry');
        if (retry && !retry.hidden) {
          dlg.close();
          showNotice('No se pudo cargar el video; sigue la canción con la letra.', 6000);
          if (audio && audio.paused && audio.src) clickFrame('npPlay');
        }
      }, 1500);
    });
  }
  function setupFrame() {
    var w = frameWin(),
      d = frameDoc();
    if (!w || !d || !d.documentElement) return;
    if (d.URL === 'about:blank') return;
    if (d.contentType !== 'text/html') {
      sinMusica('Cimarrón no está disponible.');
      return;
    }
    d.documentElement.classList.add('tvgym-mode');
    setBasicMusic(!!(state.view && state.view.active && state.view.live.type === 'Cardio'));
    if (!d.getElementById('tvgymCss')) {
      var link = d.createElement('link');
      link.id = 'tvgymCss';
      link.rel = 'stylesheet';
      link.href = '/tvgym/cimarron-tv.css?v=10';
      // El iframe sigue oculto hasta que carga la capa de TVGym: así no asoma la interfaz completa de Cimarrón.
      link.onload = link.onerror = function () { frame.classList.add('listo'); };
      d.head.appendChild(link);
      setTimeout(function () { frame.classList.add('listo'); }, 4000);
    } else frame.classList.add('listo');
    // El video se abre como ventana modal en Cimarrón; aquí va incrustado y sin bloquear los controles.
    try {
      var proto = w.HTMLDialogElement.prototype;
      if (!proto.__tvgymPatched) {
        var original = proto.showModal;
        proto.showModal = function () {
          if (this.id === 'npVideoDialog' && !state.library) {
            if (!this.open) this.show();
            return;
          }
          return original.apply(this, arguments);
        };
        proto.__tvgymPatched = true;
      }
    } catch (_) {}
    w.addEventListener('personal-music-track', onTrack);
    installSingleTransport(w, d);
    d.addEventListener('keydown', onKey, true);
    d.addEventListener('pointerdown', unlock, true);
    if (state.configured) frameBellElement();
    setTimeout(function () {
      if (state.unlocked && !state.library && (!window.__tvnav || !window.__tvnav.current())) focusPlayer();
    }, 1500);
    musicLoginHint();
    var watch = setInterval(function () {
      watchVideoErrors();
      updateStageBackdrop();
      musicLoginHint();
    }, 3000);
    frame.addEventListener('load', function () {
      clearInterval(watch);
    }, { once: true });
  }
  frame.addEventListener('load', setupFrame);

  // ------------------------------------------------------------------ control remoto del Fire TV
  function clickFrame(id) {
    var node = frameEl(id);
    if (node && !node.disabled) node.click();
  }
  function onKey(event) {
    if (!$('unlock').hidden) {
      if (event.key === 'Enter' || event.keyCode === 13 || event.keyCode === 23) {
        // El primer OK solo habilita el sonido. No pulsar el nuevo control enfocado.
        event.preventDefault();
        event.stopPropagation();
        unlock();
      }
      return;
    }
    if (!state.unlocked) unlock();
    var key = event.key,
      code = event.keyCode;
    var back = key === 'Escape' || key === 'GoBack' || key === 'BrowserBack';
    var login = frameEl('ndDialog');
    if (login && login.open) {
      if (back) {
        event.preventDefault();
        event.stopPropagation();
        login.close();
        if (state.library && window.__tvnav) window.__tvnav.focus($('btnLibrary'));
      }
      return;
    }
    // R, U, Y y Z comparten códigos con teclas del mando en algunos navegadores.
    if (event.isComposing || (!back && event.target && (event.target.isContentEditable ||
        /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName)))) return;
    var playing = (frameEl('npPlayer') || { classList: { contains: function () { return false; } } }).classList.contains('is-playing');
    if (key === 'MediaPlayPause' || code === 179 || code === 85) {
      event.preventDefault();
      var video = frameEl('npVideoElement'),
        dlg = frameEl('npVideoDialog');
      if (dlg && dlg.open && video && video.src) {
        if (video.paused) video.play();
        else video.pause();
      } else clickFrame(playing ? 'npPause' : 'npPlay');
    } else if (key === 'MediaTrackNext' || key === 'MediaFastForward' || code === 228 || code === 90) {
      event.preventDefault();
      clickFrame('npNext');
    } else if (key === 'MediaTrackPrevious' || key === 'MediaRewind' || code === 227 || code === 89) {
      event.preventDefault();
      clickFrame('npPrev');
    } else if (key === 'ContextMenu' || code === 82 || code === 93) {
      event.preventDefault();
      setLibrary(!state.library);
    } else if (back && state.library) {
      event.preventDefault();
      setLibrary(false);
    }
  }
  document.addEventListener('keydown', onKey, true);

  function unlock() {
    if (state.unlocked) return;
    state.unlocked = true;
    $('unlock').hidden = true;
    $('btnSound').hidden = true;
    if (state.configured) primeBell();
    focusPlayer();
  }
  $('unlock').addEventListener('click', unlock);
  $('btnEmpezar').focus();
  $('btnInicio').addEventListener('click', function () { window.location.assign('/'); });
  $('btnSound').addEventListener('click', function () {
    unlock();
    ringBell();
  });
  $('btnLibrary').addEventListener('click', function () {
    unlock();
    setLibrary(!state.library);
  });
  $('btnDj').addEventListener('click', function () {
    unlock();
    var w = frameWin();
    if (w && w.personalMusicPlayer && w.personalMusicPlayer.playRandom) w.personalMusicPlayer.playRandom();
    else clickFrame('brandRandomPlay');
  });

  // Datos de la última carrera, sin descargar el historial al televisor.
  function shortDate(value) {
    var d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? value + 'T12:00:00' : value);
    if (isNaN(d)) return String(value || '');
    return d.toLocaleDateString('es-CO', { day: 'numeric', month: 'short' });
  }
  function seconds(value) {
    if (typeof value === 'number') return value;
    var parts = String(value || '').split(':').map(Number);
    if (parts.some(isNaN) || !parts.length) return 0;
    return parts.reduce(function (t, p) {
      return t * 60 + p;
    }, 0);
  }
  function loadLastRun() {
    if (Date.now() - state.lastRunLoadedAt < 10 * 60 * 1000) return;
    state.lastRunLoadedAt = Date.now();
    fetch('/tvgym/ultima-carrera', { cache: 'no-store' })
      .then(function (r) {
        if (!r.ok) throw new Error('Carrera no disponible');
        return r.json();
      })
      .then(function (data) {
        var run = data.ultima;
        if (run) run.pace = run.km && run.secs ? run.secs / run.km : 0;
        state.lastRun = run || { none: true };
        render();
      })
      .catch(function () {
        state.lastRun = { error: true };
        state.lastRunLoadedAt = Date.now() - 9 * 60 * 1000;
        render();
      });
  }

  // ------------------------------------------------------------------ pintar
  var TRACKS = {
    weighted: ['kg', 'reps'],
    bodyweight_weighted: ['kg extra', 'reps'],
    bodyweight_assisted: ['kg asist.', 'reps'],
    bodyweight: ['kg corp.', 'reps'],
    time: ['tiempo', ''],
    distance_time: ['km', 'tiempo'],
    floors_duration: ['pisos', 'tiempo'],
    steps_duration: ['pasos', 'tiempo'],
    short_distance_weight: ['metros', 'kg']
  };
  function columns(track) {
    return TRACKS[track] || ['reps', ''];
  }

  function render() {
    var view = state.view,
      live = view && view.active ? view.live : null,
      body = $('trBody');
    if (!live && state.summary && serverNow() - state.summary.endedAt < 3 * 3600 * 1000) {
      $('trTitle').textContent = 'Resumen';
      $('trClock').textContent = '';
      $('rest').hidden = true;
      $('tv').classList.remove('resting');
      state.bodySignature = '';
      setUpNext('');
      renderSummary(state.summary, body);
      return;
    }
    if (!live) {
      $('trTitle').textContent = 'Gimnasio';
      $('trClock').textContent = '';
      body.innerHTML =
        '<div class="idle"><img src="/tvgym/icon.svg" alt=""><strong>Esperando entrenamiento</strong><p>Inicia una rutina en Ocelotl en tu celular y aparecerá aquí.</p></div>';
      $('rest').hidden = true;
      $('tv').classList.remove('resting');
      state.bodySignature = '';
      setUpNext('');
      // báscula retirada de la TV (2026-11-24)
      return;
    }
    $('trTitle').textContent = live.name || (live.type === 'Cardio' ? 'Running' : 'Entrenamiento');
    // Solo se reconstruye el panel (con su mapa muscular, caro de pintar) si cambió su contenido;
    // los tiempos (descanso, relojes) se actualizan aparte.
    var signature = JSON.stringify([live.type, live.name, live.current, live.exercises, live.cardio, live.muscleKey,
      live.prepClock && live.prepClock.target, state.lastRun]);
    if (signature !== state.bodySignature) {
      state.bodySignature = signature;
      if (live.type === 'Cardio') {
        setUpNext('');
        renderRun(live, body);
      }
      else renderStrength(live, body);
    }
    state.restTimeText = '';
    renderRest();
    tickClock();
    // báscula retirada de la TV (2026-11-24)
  }

  function nextPending(list, from) {
    for (var i = Math.max(0, from); i < list.length; i++) {
      var sets = list[i].sets || [];
      for (var j = 0; j < sets.length; j++) if (!sets[j].done) return { i: i, j: j };
    }
    return null;
  }

  // Resumen de la rutina terminada (pedido de la nota TVgym, aprobado el 8 dic 2026).
  function renderSummary(summary, body) {
    var live = summary.live, list = live.exercises || [], total = 0, done = 0;
    var rows = list.map(function (e) {
      var sets = e.sets || [], hechas = sets.filter(function (x) { return x.done && !x.warmup; });
      total += sets.length;
      done += sets.filter(function (x) { return x.done; }).length;
      var mejor = hechas.length ? hechas[hechas.length - 1] : null;
      return '<tr class="' + (hechas.length ? 'done' : '') + '"><td>' + esc(e.name) + '</td><td>' + hechas.length + ' / ' + sets.filter(function (x) { return !x.warmup; }).length + '</td><td>' +
        (mejor ? esc([mejor.a, mejor.b].filter(Boolean).join(' × ')) : '–') + '</td></tr>';
    }).join('');
    var dura = live.startedAt ? clock(summary.endedAt - live.startedAt) : '';
    body.innerHTML = '<div class="resumen"><h2>' + esc(live.name || 'Rutina') + ' · terminada</h2>' +
      '<p class="resumen-datos">' + (dura ? '<span>⏱ ' + dura + '</span>' : '') + '<span>✓ ' + done + ' de ' + total + ' series</span><span>' + list.length + ' ejercicios</span></p>' +
      '<table class="st-sets"><thead><tr><th>Ejercicio</th><th>Series</th><th>Última</th></tr></thead><tbody>' + rows + '</tbody></table></div>';
  }

  function renderStrength(live, body) {
    var list = live.exercises || [],
      c = Math.max(0, Math.min(list.length - 1, Number(live.current) || 0)),
      ex = list[c];
    // Ejercicio terminado: la TV pasa sola al siguiente con series pendientes, sin esperar al celular.
    if (ex && (ex.sets || []).length && (ex.sets || []).every(function (x) { return x.done; })) {
      var sig = nextPending(list, c + 1);
      if (sig) { c = sig.i; ex = list[c]; }
    }
    if (!ex) {
      body.innerHTML = '<div class="idle"><strong>Rutina sin ejercicios</strong><p>Agrega ejercicios en el celular.</p></div>';
      return;
    }
    var total = 0,
      done = 0;
    list.forEach(function (e) {
      (e.sets || []).forEach(function (s) {
        total++;
        if (s.done) done++;
      });
    });
    var cols = columns(ex.track),
      sets = ex.sets || [],
      pending = -1;
    for (var k = 0; k < sets.length; k++)
      if (!sets[k].done) {
        pending = k;
        break;
      }
    var start = Math.max(0, Math.min(pending < 0 ? sets.length - 6 : pending - 2, sets.length - 6)),
      shown = sets.slice(start, start + 6);
    var rows = shown
      .map(function (s, n) {
        var idx = start + n;
        return (
          '<tr class="' + (s.done ? 'done ' : '') + (idx === pending ? 'next ' : '') + (s.warmup ? 'warm' : '') + '">' +
          '<td class="n">' + (idx + 1) + '</td>' +
          '<td>' + (s.timing || s.counting ? '<span class="live-clock' + (s.counting ? ' down' : '') + '" data-i="' + c + '" data-j="' + idx + '">' + (s.counting ? '' : '0:00') + '</span>' : esc(s.a || '–')) + '</td>' +
          (cols[1] ? '<td>' + esc(s.b || '–') + '</td>' : '') +
          '<td>' + esc(s.rpe || '') + '</td>' +
          '<td class="ok">' + (s.done ? '✓' : idx === pending ? '▶' : '') + '</td></tr>'
        );
      })
      .join('');
    if (sets.length > 6) rows += '<tr class="more"><td colspan="5">' + sets.length + ' series en total</td></tr>';
    var tags = '<span>Ejercicio ' + (c + 1) + ' de ' + list.length + '</span>';
    if (ex.supersetGroup) {
      var members = list.filter(function (e) {
        return e.supersetGroup === ex.supersetGroup;
      });
      tags += '<span class="ss">Superserie · ' + members.length + '</span>';
    }
    if (ex.rest) tags += '<span>Descanso ' + countdown(ex.rest * 1000) + '</span>';
    var muscles = '';
    if (ex.primary && ex.primary.length) muscles += '<b>' + esc(ex.primary.join(', ')) + '</b>';
    if (ex.secondary && ex.secondary.length) muscles += (muscles ? ' · ' : '') + esc(ex.secondary.join(', '));
    var map = '';
    if (live.muscle && (live.muscle.front || live.muscle.back)) {
      map =
        '<figure class="side">' + fixAssets(live.muscle.front) + '<figcaption>Frente</figcaption></figure>' +
        '<figure class="side">' + fixAssets(live.muscle.back) + '<figcaption>Espalda</figcaption></figure>';
    }
    var upcoming = list
      .slice(c + 1, c + 6)
      .map(function (e, n) {
        var left = (e.sets || []).filter(function (s) {
          return !s.done;
        }).length;
        return (
          '<li class="' + (n === 0 ? 'first' : '') + '"><span class="up-n">' + (c + n + 2) + '</span><span class="up-name">' + esc(e.name) +
          '</span><span class="up-sets">' + (left ? left + (left === 1 ? ' serie' : ' series') : '✓') + '</span></li>'
        );
      })
      .join('');
    var demo = hevyDemo(ex);
    // Reparto (sin espacios muertos): arriba el ejercicio; a la izquierda la ejecución (Hevy) y las series;
    // a la derecha el mapa muscular y lo que sigue. Sin video de Hevy, las series ocupan toda la columna.
    body.innerHTML =
      '<div class="st2' + (demo ? '' : ' no-demo') + '">' +
      '<header class="st2-head"><div class="st-tags">' + tags + '<span class="st2-count">' + done + ' / ' + total + ' series</span></div>' +
      '<h2 class="st2-name">' + esc(ex.name) + '</h2>' +
      (muscles ? '<div class="st-muscles">' + muscles + '</div>' : '') +
      '<div class="bar"><i style="width:' + (total ? Math.round((done / total) * 100) : 0) + '%"></i></div></header>' +
      '<div class="st2-left">' +
      (demo ? '<div class="st2-demo" id="demoSlot"></div>' : '') +
      '<table class="st-sets"><thead><tr><th>Serie</th><th>' + esc(cols[0]) + '</th>' + (cols[1] ? '<th>' + esc(cols[1]) + '</th>' : '') + '<th>RPE</th><th></th></tr></thead><tbody>' + rows + '</tbody></table>' +
      (ex.note ? '<div class="st-note">' + esc(ex.note) + '</div>' : '') +
      '</div>' +
      '<div class="st2-right">' +
      '<div class="st2-map">' + map + '</div>' +
      '</div>' +
      '</div>';
    // Los próximos ejercicios van en la franja libre bajo los controles de la música (pedido 26 nov 2026).
    setUpNext(upcoming ? '<h3>Próximos ejercicios</h3><ol>' + upcoming + '</ol>' : '<h3>Próximos ejercicios</h3><p><b>Último ejercicio</b> de la rutina</p>');
    mountDemo(demo);
  }
  function setUpNext(html) {
    var box = $('upNext');
    if (!box) return;
    box.hidden = !html;
    if (box.dataset.html !== (html || '')) {
      box.dataset.html = html || '';
      box.innerHTML = html || '';
    }
  }

  // ---- Video de ejecución de Hevy (se guarda en el PC la primera vez) ----
  var hevyIndex = null,
    hevyLoading = false,
    demoVideo = null;
  function loadHevyIndex() {
    if (hevyIndex || hevyLoading) return;
    hevyLoading = true;
    fetch('/entrenamiento/data/hevy-exercises.json', { cache: 'no-store' })
      .then(function (r) {
        return r.ok ? r.json() : null;
      })
      .then(function (data) {
        var list = (data && (data.exercise_templates || data)) || [],
          byId = {},
          byTitle = {};
        (Array.isArray(list) ? list : []).forEach(function (t) {
          if (!t || !t.thumbnail_url) return;
          byId[t.id] = t.thumbnail_url;
          byTitle[lower(t.title)] = t.thumbnail_url;
        });
        hevyIndex = { byId: byId, byTitle: byTitle };
        state.bodySignature = '';
        render();
      })
      .catch(function () {})
      .finally(function () {
        hevyLoading = false;
      });
  }
  function hevyDemo(ex) {
    if (!hevyIndex) {
      loadHevyIndex();
      return null;
    }
    var thumb = (ex.hevyId && hevyIndex.byId[ex.hevyId]) || hevyIndex.byTitle[lower(ex.hevyTitle)] || hevyIndex.byTitle[lower(ex.name)];
    if (!thumb) return null;
    var file = String(thumb).split('/').pop(),
      pattern = /_thumbnail_?@\dx\.(jpg|png)$/;
    if (!pattern.test(file)) return null;
    return { video: '/tvgym/hevy/' + encodeURIComponent(file.replace(pattern, '.mp4')), poster: '/tvgym/hevy/' + encodeURIComponent(file) };
  }
  function showDemoImage(slot, src) {
    if (demoVideo && demoVideo.parentNode) demoVideo.parentNode.removeChild(demoVideo);
    var poster = new Image();
    poster.alt = '';
    poster.onerror = function () {
      if (slot.isConnected && poster.parentNode === slot) {
        slot.closest('.st2').classList.add('no-demo');
        slot.remove();
      }
    };
    slot.textContent = '';
    slot.appendChild(poster);
    poster.src = src;
  }
  function mountDemo(demo) {
    var slot = $('demoSlot');
    if (!demo || !slot) {
      if (demoVideo) demoVideo.pause();
      return;
    }
    if (!demoVideo) {
      demoVideo = document.createElement('video');
      demoVideo.muted = true;
      demoVideo.loop = true;
      demoVideo.autoplay = true;
      demoVideo.playsInline = true;
      demoVideo.setAttribute('playsinline', '');
      demoVideo.preload = 'auto';
      // Hevy no tiene video de todos los ejercicios: entonces queda su imagen de la ejecución.
      demoVideo.addEventListener('error', function () {
        demoVideo.dataset.failed = demoVideo.dataset.src || '';
        var current = $('demoSlot');
        if (current && demoVideo.parentNode === current) showDemoImage(current, demoVideo.poster);
      });
    }
    if (demoVideo.dataset.src !== demo.video) {
      demoVideo.dataset.src = demo.video;
      demoVideo.poster = demo.poster;
      demoVideo.src = demo.video;
    } else if (demoVideo.dataset.failed === demo.video) {
      return showDemoImage(slot, demo.poster);
    }
    slot.appendChild(demoVideo);
    var p = demoVideo.play();
    if (p && p.catch) p.catch(function () {});
  }
  // Reconstruir únicamente la figura permitida. No insertar HTML de la sesión en el tablero.
  function fixAssets(html) {
    var template = document.createElement('template');
    template.innerHTML = String(html || '');
    var container = document.createElement('div');
    function draw(parent, node) {
      var tag = node.localName;
      if (['div', 'img', 'svg', 'g', 'polygon'].indexOf(tag) < 0) return;
      var el = tag === 'div' || tag === 'img' ? document.createElement(tag)
        : document.createElementNS('http://www.w3.org/2000/svg', tag);
      var cls = node.getAttribute('class') || '';
      if (/^[a-zA-Z0-9 _-]*$/.test(cls)) el.setAttribute('class',cls);
      if (tag === 'img') {
        var src = node.getAttribute('src') || '';
        if (!/^assets\/muscle-map-(front|back)\.png$/.test(src)) return;
        el.src = '/entrenamiento/' + src;
        el.alt = '';
      }
      if (tag === 'svg' || tag === 'polygon') {
        var key = tag === 'svg' ? 'viewBox' : 'points';
        var value = node.getAttribute(key) || '';
        if (!/^[\s,\d.eE+-]+$/.test(value)) return;
        el.setAttribute(key, value);
      }
      var style = node.getAttribute('style') || '';
      var ratio = /aspect-ratio:\s*1000\s*\/\s*(2000|2200)/.exec(style);
      if (ratio) el.style.aspectRatio = '1000/' + ratio[1];
      var level = /--history-muscle-level:\s*([0-9.]+)/.exec(style);
      if (level) el.style.setProperty('--history-muscle-level', level[1]);
      parent.appendChild(el);
      Array.prototype.forEach.call(node.children, function (child) { draw(el, child); });
    }
    Array.prototype.forEach.call(template.content.children, function (node) { draw(container, node); });
    return container.innerHTML;
  }

  function renderRun(live, body) {
    loadLastRun();
    var cardio = live.cardio || {},
      prep = live.prepClock || {},
      phaseNames = { warmup: 'Calentamiento', stretching: 'Estiramiento', activity: 'Carrera' },
      phase = phaseNames[prep.target] || (cardio.activity === 'running' ? 'Carrera' : 'Cardio');
    var km = parseFloat(String(cardio.distance || '').replace(',', '.')) || 0,
      secs = seconds(cardio.time),
      pace = km && secs ? clock((secs / km) * 1000) + ' /km' : '–';
    function list(items, empty) {
      if (!items || !items.length) return '<p class="run-empty">' + empty + '</p>';
      return '<ul class="run-list">' + items.map(function (it) {
        return '<li class="' + (it.done ? 'done' : '') + '">' + esc(it.name) + '</li>';
      }).join('') + '</ul>';
    }
    var last = state.lastRun,
      lastHtml = !last
        ? '<p class="run-empty">Buscando el último registro…</p>'
        : last.error ? '<p class="run-empty">Última carrera no disponible.</p>'
        : last.none
          ? '<p class="run-empty">Aún no hay carreras registradas.</p>'
          : '<div class="run-stats"><div>Fecha<b>' + esc(shortDate(last.date)) + '</b></div><div>Distancia<b>' +
            (last.km ? last.km.toLocaleString('es-CO', { maximumFractionDigits: 2 }) + ' km' : '–') + '</b></div><div>Ritmo<b>' +
            (last.pace ? clock(last.pace * 1000) : '–') + '</b></div><div>Tiempo<b>' + (last.secs ? clock(last.secs * 1000) : '–') +
            '</b></div><div>Desnivel<b>' + (last.ascent ? Math.round(last.ascent) + ' m' : '–') + '</b></div></div>';
    body.innerHTML =
      '<div class="run">' +
      '<section class="run-box run-hero"><h3>' + esc(phase) + '</h3><div class="big" id="runClock">' +
      (prep.startedAt || prep.elapsedMs ? clock(prepElapsed(prep)) : clock(serverNow() - (live.startedAt || serverNow()))) +
      '</div><div class="run-stats"><div>Distancia<b>' + (km ? km.toLocaleString('es-CO') + ' km' : '–') + '</b></div><div>Tiempo<b>' +
      esc(cardio.time || '–') + '</b></div><div>Ritmo<b>' + pace + '</b></div></div></section>' +
      '<section class="run-box"><h3>Calentamiento</h3>' + list(cardio.warmup, 'Sin ejercicios de calentamiento.') +
      (cardio.stretching && cardio.stretching.length ? '<h3 style="margin-top:2vh">Estiramiento</h3>' + list(cardio.stretching, '') : '') +
      '</section>' +
      '<section class="run-box"><h3>Última carrera</h3>' + lastHtml + '</section>' +
      '</div>';
  }
  function prepElapsed(prep) {
    return prep.running && prep.startedAt ? serverNow() - prep.startedAt : Number(prep.elapsedMs) || 0;
  }

  function renderRest() {
    var panel = $('rest'),
      live = state.view && state.view.active ? state.view.live : null,
      rest = live && live.rest;
    var now = serverNow(),
      showing = false,
      remaining = 0,
      duration = rest ? Number(rest.duration) * 1000 || 1 : 1;
    // El Fire TV es justo de potencia: aquí solo se toca el DOM cuando cambia algo visible
    // (una vez por segundo como mucho), para no quitarle tiempo al video de Cimarrón.
    var mode = '';
    if (rest && rest.running && rest.endsAt) {
      remaining = rest.endsAt - now;
      showing = true;
      mode = remaining <= 0 ? 'done' : remaining <= 5000 ? 'ending' : '';
    } else if (rest && !rest.running && Number(rest.pausedRemaining) > 0) {
      remaining = Number(rest.pausedRemaining);
      showing = true;
      mode = 'paused';
    } else if (Date.now() < state.restDoneUntil) {
      showing = true;
      mode = 'done';
    }
    var hidden = !showing || !live || live.type === 'Cardio';
    if (panel.hidden !== hidden) {
      panel.hidden = hidden;
      $('tv').classList.toggle('resting', !hidden);
      if (demoVideo) {
        if (!hidden) demoVideo.pause();
        else {
          var resume = demoVideo.play();
          if (resume && resume.catch) resume.catch(function () {});
        }
      }
    }
    if (hidden) return;
    if (panel.dataset.mode !== mode) {
      panel.classList.remove('ending', 'paused', 'done');
      if (mode) panel.classList.add(mode);
      panel.dataset.mode = mode;
    }
    var timeText = remaining > 0 ? countdown(remaining) : '¡Ya!';
    if (timeText === state.restTimeText) return;
    state.restTimeText = timeText;
    $('restTime').textContent = timeText;
    var fraction = Math.max(0, Math.min(1, remaining / duration));
    $('restBar').setAttribute('stroke-dashoffset', (282.74 * (1 - fraction)).toFixed(1));
    var list = live.exercises || [],
      next = nextPending(list, 0),
      text = '';
    if (next) {
      var ex = list[next.i];
      text = 'Siguiente: <b>' + esc(ex.name) + '</b> · serie ' + (next.j + 1);
      var s = ex.sets[next.j];
      if (s && (s.a || s.b)) {
        var cols = columns(ex.track);
        text += ' · ' + esc(s.a || '–') + ' ' + esc(cols[0]) + (cols[1] ? ' × ' + esc(s.b || '–') + ' ' + esc(cols[1]) : '');
      }
    } else text = '<b>Última serie terminada</b>';
    text = (mode === 'paused' ? 'En pausa · ' : '') + text;
    if (text !== state.restAfterText) {
      state.restAfterText = text;
      $('restAfter').innerHTML = text;
    }
  }

  function tickClock() {
    var live = state.view && state.view.active ? state.view.live : null;
    var now = new Date();
    $('trWall').textContent = (now.getHours() < 10 ? '0' : '') + now.getHours() + ':' + (now.getMinutes() < 10 ? '0' : '') + now.getMinutes();
    if (!live && state.summary && serverNow() - state.summary.endedAt >= 3 * 3600 * 1000) {
      state.summary = null;
      render();
    }
    if (!live) return;
    $('trClock').textContent = live.startedAt ? clock(serverNow() - live.startedAt) : '';
    tickSetClocks(live);
    var runClock = $('runClock');
    if (runClock) {
      var prep = live.prepClock || {};
      runClock.textContent = prep.startedAt || prep.elapsedMs ? clock(prepElapsed(prep)) : clock(serverNow() - (live.startedAt || serverNow()));
    }
  }

  // Cronómetro y cuenta regresiva de la serie en marcha: la TV los calcula sola desde la hora de inicio/fin
  // (antes dependían de que el celular enviara cada segundo y se detenían con Ocelotl en segundo plano).
  function tickSetClocks(live) {
    var nodes = document.querySelectorAll('.live-clock'),
      now = serverNow();
    for (var n = 0; n < nodes.length; n++) {
      var node = nodes[n],
        i = Number(node.dataset.i),
        j = Number(node.dataset.j),
        text = '';
      if (node.classList.contains('down')) {
        var item = (live.countdowns || []).filter(function (x) {
          return x.index === i && x.setIndex === j;
        })[0];
        if (!item) continue;
        var left = item.endsAt - now;
        text = left > 0 ? countdown(left) : '¡Ya!';
        var bellKey = i + ':' + j + ':' + Math.round(item.endsAt / 5000);
        if (left <= 0 && left > -4000 && state.countdownBell !== bellKey) {
          state.countdownBell = bellKey;
          ringBell();
        }
      } else if (live.timer && live.timer.index === i && live.timer.setIndex === j && live.timer.startedAt) {
        text = clock(now - live.timer.startedAt);
      } else continue;
      if (node.textContent !== text) node.textContent = text;
    }
  }

  setInterval(tickRest, 250);
  setInterval(tickClock, 1000);
  render();
  tickClock();
  function sinMusica(text) {
    $('music').classList.add('sin-musica');
    frame.hidden = true;
    $('btnLibrary').hidden = $('btnDj').hidden = true;
    $('musicHint').textContent = text;
    $('musicHint').hidden = false;
  }
  fetch('/tvgym/health', {cache:'no-store'})
    .then(function (r) { return r.json(); })
    .then(function (config) {
      if (config.cimarronConfigurado) {
        var font = document.createElement('style');
        font.textContent = "@font-face {\n  font-family: 'Cimarron LCD';\n  src: url('/app/fuentes-letra/share-tech-mono.woff2') format('woff2');\n  font-display: swap;\n}";
        document.head.appendChild(font);
        frame.src = frame.dataset.src;
      }
      else sinMusica('Cimarrón pendiente de configuración');
      state.configured = config.ocelotlConfigurado;
      if (state.configured) {
        if (state.unlocked) primeBell();
        connectLive();
        startPolling();
      } else {
        setLink(false, 'Ocelotl pendiente de configuración');
        $('trBody').querySelector('strong').textContent = 'Ocelotl sin configurar';
        $('trBody').querySelector('p').textContent = 'Configura la conexión en el PC para ver aquí la rutina del celular.';
      }
    })
    .catch(function () {
      sinMusica('No se pudo abrir Cimarrón.');
      setLink(false, 'No se pudo abrir Gimnasio. Vuelve a entrar desde Tezcatl.');
    });
  window.__tvgym = { state: state, apply: apply, ringBell: ringBell, songKey: currentSongKey, clips: videoClipsFor, notice: showNotice };
})();
