import { randomBytes, randomInt } from 'node:crypto';
import { realpath, stat } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import path from 'node:path';

// El vínculo es particular de esta pestaña. No publica una lista de pantallas ni
// permite mandar texto libre, URL, llamadas al sistema o acciones de otras apps.
const ORDENES = new Set([
  'arriba', 'abajo', 'izquierda', 'derecha', 'aceptar', 'volver', 'inicio', 'pausa',
  'nesfliz', 'youtube', 'musica', 'arcade', 'alfred', 'ventana', 'paisaje', 'reloj',
  'rutina', 'negro', 'normal', 'tenue', 'calida', 'minima', 'videos',
  'min0', 'min10', 'min15', 'min30', 'min45', 'min60', 'min90', 'min120'
]);
const clave = () => randomBytes(24).toString('hex');
export function crearMando({ cuerpo, json, ahora = Date.now }) {
  const salas = new Map(), intentos = new Map();
  function terminar(s) {
    s.responder?.();
    salas.delete(s.tv);
  }
  return async function mando(req, res, accion) {
    const error = (codigo, texto) => json(res, codigo, { error: texto });
    if (req.method !== 'POST' || !/^application\/json\b/i.test(req.headers['content-type'] || '')) return error(415, 'Se requiere POST con JSON.');
    if (req.headers.origin && new URL(req.headers.origin).host !== req.headers.host) return error(403, 'Origen no permitido.');
    const b = await cuerpo(req, 1024), t = ahora();
    if (!b || typeof b !== 'object') return error(400, 'Petición inválida.');
    for (const s of salas.values()) {
      if (t > s.vence || (!s.movil && t > s.caduca)) terminar(s);
    }
    for (const [ip, reg] of intentos) if (reg.hasta < t) intentos.delete(ip);
    const todas = [...salas.values()];
    if (accion === 'crear') {
      if (salas.has(b.tv)) terminar(salas.get(b.tv));
      if (salas.size >= 16) return error(429, 'Espera un momento para pedir un código nuevo.');
      let codigo;
      do { codigo = String(randomInt(100000, 1000000)); } while (todas.some(s => s.codigo === codigo));
      const tv = clave();
      salas.set(tv, { tv, codigo, caduca: t + 180000, vence: t + 12 * 3600000, cola: [], ultima: t });
      return json(res, 200, { tv, codigo });
    }
    if (accion === 'vincular') {
      const ip = req.socket.remoteAddress;
      const reg = intentos.get(ip) || { n: 0, hasta: t + 60000 };
      intentos.set(ip, reg);
      if (++reg.n > 6) return error(429, 'Espera un minuto e intenta de nuevo.');
      const s = todas.find(s => s.codigo && s.codigo === b.codigo && s.caduca >= t);
      if (!s) return error(403, 'Revisa el código o pide otro en la pantalla.');
      intentos.delete(ip);
      s.codigo = null;
      s.movil = clave();
      s.responder?.();
      return json(res, 200, { movil: s.movil });
    }
    const s = accion === 'esperar' || accion === 'cerrar' ? salas.get(b.tv) : todas.find(s => s.movil && s.movil === b.movil);
    if (!s) return error(401, 'Vuelve a vincular desde la pantalla.');
    if (accion === 'cerrar' || accion === 'salir') {
      terminar(s);
      return json(res, 200, { ok: true });
    }
    // Una sola espera por proyector. Los toques viejos se descartan si se cae la red.
    if (accion === 'esperar') {
      s.ultima = t;
      s.responder?.();
      const responder = () => {
        limpiar();
        const ordenes = s.cola.splice(0).filter(x => ahora() - x.t < 3500).map(x => x.orden);
        json(res, 200, { vinculado: !!s.movil, ordenes });
      };
      const limpiar = () => {
        clearTimeout(reloj);
        if (s.responder === responder) s.responder = null;
        res.off('close', limpiar);
      };
      const reloj = setTimeout(responder, 15000);
      res.once('close', limpiar);
      s.responder = responder;
      if (s.cola.length || !!s.movil !== !!b.vinculado) responder();
      return;
    }
    if (accion === 'estado') return json(res, 200, { activa: t - s.ultima < 22000 });
    if (accion !== 'orden' || !ORDENES.has(b.orden)) return error(400, 'Orden desconocida.');
    if (t - s.ultima >= 22000) return error(409, 'Abre TVHabitacion en el proyector.');
    if (s.cola.length >= 12) return error(429, 'Espera a que responda la pantalla.');
    s.cola.push({ orden: b.orden, t });
    s.responder?.();
    return json(res, 200, { ok: true });
  };
}

// OwnArcade funciona como sitio estático. Leer solo los recursos del menú y los
// juegos, sin iniciar otro servidor, publicar la carpeta completa o copiar partidas.
const tipos = {
  html:'text/html; charset=utf-8', htm:'text/html; charset=utf-8', js:'text/javascript; charset=utf-8',
  css:'text/css; charset=utf-8', png:'image/png', jpg:'image/jpeg', gif:'image/gif', svg:'image/svg+xml',
  ico:'image/x-icon', json:'application/json', webmanifest:'application/manifest+json',
  woff:'font/woff', ttf:'font/ttf', eot:'application/vnd.ms-fontobject', mp3:'audio/mpeg'
};
export async function servirArcade(req, res, ruta, raiz) {
  function falta() {
    res.writeHead(404, { 'Content-Type':'text/plain; charset=utf-8' });
    res.end('No se encontró este recurso de OwnArcade. Vuelve al inicio.');
  }
  if (!['GET', 'HEAD'].includes(req.method)) return falta();
  try {
    const archivo = decodeURIComponent(ruta || 'index.html');
    if (!['index.html','icono.svg'].includes(archivo) && !archivo.startsWith('juegos/')) return falta();
    if (archivo.split('/').some(p => !p || p.startsWith('.') || /[\\:\x00]/.test(p))) return falta();
    const tipo = tipos[path.extname(archivo).slice(1).toLowerCase()];
    if (typeof tipo !== 'string') return falta();
    const destino = await realpath(path.join(raiz, archivo));
    if (destino !== path.join(await realpath(raiz), archivo)) return falta();
    if (!(await stat(destino)).isFile()) return falta();
    res.writeHead(200, { 'Content-Type':tipo, 'Cache-Control':'no-cache', 'X-Content-Type-Options':'nosniff',
      'Content-Security-Policy':"default-src 'self' data: blob:; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; connect-src 'none'; frame-ancestors 'self'; form-action 'none'; base-uri 'none'" });
    if (req.method === 'HEAD') return res.end();
    createReadStream(destino).on('error', () => res.destroy()).pipe(res);
  } catch { falta(); }
}
