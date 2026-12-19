// Nesfliz · sesión global autoritativa (arquitectura §4).
// Una única sesión de video mantenida por el servidor y usada por todas las pantallas,
// incluso si sus rutas de entrega difieren. La posición se calcula desde un reloj
// MONOTÓNICO del servidor y un instante de referencia; un ancla de pared la restaura
// tras un reinicio. El servidor ordena los mandos y publica la revisión resultante.
//
// Diferencias con video-sesion.mjs (el coordinador de Videoteca):
// - Persistido y sin caducidad; no hay pantalla «dueña».
// - `revision` global + idempotencia por `cmdId`.
// - Posición con reloj monotónico (no con `recibidoEn` de pared).
export function crearSesionNesfliz(opciones = {}) {
  const {
    guardar = null,     // (estado|null) => void — persistencia atómica (escribe solo el estado)
    cargar = null,      // () => estado|null — carga inicial
    ahoraMonotonic = () => Number(process.hrtime.bigint() / 1000000n),
    ahoraPared = () => Date.now(),
    maxCmdIds = 256
  } = opciones;

  let estado = null;
  const aplicados = new Set(); // cmdIds ya aplicados (idempotencia, acotado)

  function cargarInicial() {
    if (!cargar) return;
    try {
      const e = cargar();
      if (e && e.sesion && Number.isFinite(Number(e.posicionMs)) && Number.isFinite(Number(e.refWallMs))) {
        const t = ahoraMonotonic();
        // Reancla el reloj monotónico (que parte de cero tras un reinicio) con el de pared.
        estado = {
          sesion: String(e.sesion),
          revision: Number(e.revision) || 0,
          itemId: String(e.itemId || ''),
          cola: Array.isArray(e.cola) ? e.cola.map(String) : [],
          colaIndex: Number(e.colaIndex) || 0,
          posicionMs: Math.max(0, Number(e.posicionMs) || 0),
          pausado: !!e.pausado,
          refMonotonicMs: t - Math.max(0, ahoraPared() - Number(e.refWallMs)),
          refWallMs: Number(e.refWallMs),
          iniciadaPor: String(e.iniciadaPor || ''),
          actualizada: String(e.actualizada || '')
        };
      }
    } catch { /* estado corrupto → sesión vacía */ }
  }

  // Posición efectiva en el instante monotónico t.
  function posicionEfectiva(t) {
    if (!estado) return 0;
    return Math.max(0, estado.posicionMs + (estado.pausado ? 0 : (t - estado.refMonotonicMs)));
  }

  // Estado público que se devuelve a las pantallas.
  function publico(t) {
    return {
      serverMonotonic: t,
      revision: estado ? estado.revision : 0,
      sesion: estado ? estado.sesion : null,
      itemId: estado ? estado.itemId : '',
      cola: estado ? estado.cola.slice() : [],
      colaIndex: estado ? estado.colaIndex : 0,
      posicionMs: estado ? estado.posicionMs : 0,
      pausado: estado ? !!estado.pausado : false,
      refMonotonicMs: estado ? estado.refMonotonicMs : 0,
      posicionEfectiva: posicionEfectiva(t),
      iniciadaPor: estado ? estado.iniciadaPor : ''
    };
  }

  function persistir() {
    if (!guardar) return;
    if (!estado) { guardar(null); return; }
    const t = ahoraMonotonic();
    // Congela la posición efectiva y guarda el ancla de pared para restaurar tras reinicio.
    guardar({ ...estado, posicionMs: posicionEfectiva(t), refMonotonicMs: t, refWallMs: ahoraPared() });
  }

  const ACCIONES = ['reproducir', 'play', 'pause', 'toggle', 'seek', 'siguiente', 'anterior', 'detener'];

  function mandar(cmd = {}) {
    const t = ahoraMonotonic();
    const cmdId = String(cmd.cmdId || '');
    if (!cmdId) throw new Error('Falta el identificador del mando (cmdId).');
    if (aplicados.has(cmdId)) return publico(t); // idempotente: mando ya aplicado
    const accion = cmd.accion;
    if (!ACCIONES.includes(accion)) throw new Error('Acción no válida.');

    if (accion === 'detener') {
      estado = null;
    } else if (accion === 'reproducir') {
      const itemId = String(cmd.itemId || '');
      if (!itemId) throw new Error('Falta el título (itemId).');
      const cola = (Array.isArray(cmd.cola) && cmd.cola.length ? cmd.cola : [itemId]).map(String);
      const colaFinal = cola.includes(itemId) ? cola : [itemId, ...cola];
      estado = {
        sesion: estado ? estado.sesion : 'nf-' + ahoraPared().toString(36) + '-' + Math.random().toString(36).slice(2, 8),
        revision: (estado ? estado.revision : 0) + 1,
        itemId,
        cola: colaFinal,
        colaIndex: Math.max(0, colaFinal.indexOf(itemId)),
        posicionMs: Math.max(0, Number(cmd.posicionMs) || 0),
        pausado: !!cmd.pausado,
        refMonotonicMs: t,
        refWallMs: ahoraPared(),
        iniciadaPor: String(cmd.pantalla || ''),
        actualizada: new Date(ahoraPared()).toISOString()
      };
    } else {
      if (!estado) throw new Error('No hay nada en reproducción.');
      const p = posicionEfectiva(t);
      if (accion === 'play') { estado.posicionMs = p; estado.refMonotonicMs = t; estado.pausado = false; }
      else if (accion === 'pause') { estado.posicionMs = p; estado.refMonotonicMs = t; estado.pausado = true; }
      else if (accion === 'toggle') { estado.posicionMs = p; estado.refMonotonicMs = t; estado.pausado = !estado.pausado; }
      else if (accion === 'seek') {
        const pos = Number(cmd.posicionMs);
        if (!Number.isFinite(pos) || pos < 0) throw new Error('Posición no válida.');
        estado.posicionMs = pos; estado.refMonotonicMs = t;
      } else if (accion === 'siguiente' || accion === 'anterior') {
        if (!estado.cola.length) throw new Error('La cola está vacía.');
        const idx = Math.min(Math.max(0, estado.colaIndex + (accion === 'siguiente' ? 1 : -1)), estado.cola.length - 1);
        estado.colaIndex = idx;
        estado.itemId = estado.cola[idx];
        estado.posicionMs = 0; estado.refMonotonicMs = t;
      }
      estado.revision = estado.revision + 1;
      estado.actualizada = new Date(ahoraPared()).toISOString();
    }

    aplicados.add(cmdId);
    if (aplicados.size > maxCmdIds) aplicados.delete(aplicados.values().next().value);
    persistir();
    return publico(t);
  }

  cargarInicial();

  return { mandar, estado: () => publico(ahoraMonotonic()), posicionEfectiva };
}
