// Una sesión temporal compartida de Videoteca. Las posiciones se miden en el reloj del servidor.
export function crearSesionVideo({ videos, ahora = Date.now, caducidadMs = 15000 }) {
  let estado = null;
  const retiradas = new Set();
  function actual() {
    const t = ahora();
    if (estado && t - estado.recibidoEn > caducidadMs) estado = null;
    return { serverTime: t, sesion: estado ? { ...estado, cola: estado.cola.slice() } : null };
  }
  async function aplicar(p) {
    actual();
    if (!p || !/^[\w-]{8,100}$/.test(String(p.sesion || ''))) throw Error('Sesión inválida.');
    const sesion = String(p.sesion), seq = Number(p.seq), t = ahora();
    if (!Number.isSafeInteger(seq) || seq < 1) throw Error('Secuencia inválida.');
    if (p.accion === 'cerrar') {
      if (estado && estado.sesion === sesion && seq > estado.seq) estado = null;
      return actual();
    }
    if (p.accion !== 'iniciar' && p.accion !== 'actualizar') throw Error('Acción inválida.');
    if (p.accion === 'actualizar' && (!estado || estado.sesion !== sesion || seq <= estado.seq)) return actual();
    if (p.accion === 'iniciar' && retiradas.has(sesion)) return actual();
    if (p.accion === 'iniciar' && estado && estado.sesion === sesion && seq <= estado.seq) return actual();
    if (p.accion === 'iniciar' && estado && estado.sesion !== sesion) { retiradas.add(estado.sesion); if (retiradas.size > 128) retiradas.delete(retiradas.values().next().value); }
    const ids = new Set((await videos()).map(v => String(v.id))), id = String(p.video || ''), posicion = Number(p.posicion);
    if (!ids.has(id) || !Number.isFinite(posicion) || posicion < 0 || posicion > 864000) throw Error('Video o posición inválidos.');
    const cola = Array.isArray(p.cola) ? p.cola.map(String).filter(x => ids.has(x)).slice(0, 200) : [id];
    estado = { sesion, seq, video:id, cola:cola.includes(id) ? cola : [id], posicion, pausado: !!p.pausado,
      pantalla:String(p.pantalla || '').slice(0,40), recibidoEn:t };
    return actual();
  }
  return { actual, aplicar };
}
