// Nesfliz · memoria de reproducción y calificaciones (11-12-2026, pedido de el usuario).
//
// Dos responsabilidades, sin tocar los originales ni la sesión global:
// 1. Guardar la última posición de cada película/capítulo (por id de Jellyfin) para
//    reanudarla después. Al terminar (créditos o final) se borra: lo terminado no se reanuda.
// 2. Encolar una calificación estilo Netflix al terminar una película, un capítulo, una
//    temporada o una serie/show de comedia. Las respuestas viven en data/nesfliz-calificaciones.json.
//
// Las decisiones de «¿ya terminó?» se concentran aquí (creditosDeDuracion y guardar) para
// poder probarlas sin Jellyfin ni navegador.
import fs from 'node:fs';
import path from 'node:path';

// Duración del «final» que se considera terminado cuando el archivo no trae un capítulo
// de créditos: el último 4 % de la duración, con un mínimo de 45 s y un máximo de 3 min.
export function creditosDeDuracion(duracionMs, capitulos = []) {
  const dur = Math.max(0, Number(duracionMs) || 0);
  if (!dur) return 0;
  const caps = Array.isArray(capitulos) ? capitulos : [];
  const RE = /^(cr[eé]ditos|credits|end credits|t[íi]tulos de cr[eé]dito|outro)\b/i;
  let mejor = 0;
  for (const c of caps) {
    const nombre = String(c && (c.Name || c.name) || '').trim();
    const ticks = Number(c && (c.StartPositionTicks != null ? c.StartPositionTicks : c.startPositionTicks));
    const inicioMs = Number.isFinite(ticks) ? ticks / 10000 : 0;
    // Solo cuenta si está en la segunda mitad: «Créditos de apertura» no termina nada.
    if (nombre && RE.test(nombre) && inicioMs > dur * 0.5) mejor = Math.max(mejor, inicioMs);
  }
  if (mejor > 0) return Math.min(Math.round(mejor), dur);
  const margen = Math.min(180000, Math.max(45000, dur * 0.04));
  return Math.max(0, Math.round(dur - margen));
}

// ---------------------------------------------------------------- marcas de intro y créditos (15-12-2026)
// Jellyfin (10.10+) guarda «segmentos» por título: Intro, Recap, Outro… Solo existen si
// hay un plugin que los detecte (p. ej. Intro Skipper). Mientras no haya segmentos se usan
// los capítulos del archivo (Intro, Opening, Créditos…) y, para los créditos, el margen
// final de creditosDeDuracion. Devuelve:
//   { creditosMs, creditosFuente: 'segmento'|'capitulo'|'estimado', saltos: [{ tipo, inicioMs, finMs }] }
// `saltos` son los tramos que se pueden saltar con un botón (intro y resumen).
const TIPOS_SEGMENTO = { 0: 'Unknown', 1: 'Commercial', 2: 'Preview', 3: 'Recap', 4: 'Outro', 5: 'Intro' };
function tipoSegmento(t) {
  if (typeof t === 'number') return TIPOS_SEGMENTO[t] || '';
  return String(t || '');
}
const RE_INTRO = /^(intro|opening|op\b|apertura|cabecera|cr[eé]ditos de apertura|opening credits|t[íi]tulos de apertura)/i;
const RE_RESUMEN = /^(recap|resumen|previously|anteriormente)/i;

export function marcasDeTitulo({ duracionMs, capitulos = [], segmentos = [] } = {}) {
  const dur = Math.max(0, Number(duracionMs) || 0);
  const msDe = (ticks) => { const n = Number(ticks); return Number.isFinite(n) ? Math.round(n / 10000) : NaN; };
  const saltos = [];
  let creditosSeg = 0;

  for (const s of Array.isArray(segmentos) ? segmentos : []) {
    const tipo = tipoSegmento(s && (s.Type != null ? s.Type : s.type));
    const ini = msDe(s && (s.StartTicks != null ? s.StartTicks : s.startTicks));
    const fin = msDe(s && (s.EndTicks != null ? s.EndTicks : s.endTicks));
    if (!Number.isFinite(ini) || !Number.isFinite(fin) || fin <= ini) continue;
    if (tipo === 'Intro' || tipo === 'Recap') {
      if (fin - ini >= 3000) saltos.push({ tipo: tipo === 'Intro' ? 'intro' : 'resumen', inicioMs: Math.max(0, ini), finMs: dur ? Math.min(fin, dur) : fin });
    } else if (tipo === 'Outro') {
      // Solo cuenta en la segunda mitad (igual que los capítulos de créditos).
      if (!dur || ini > dur * 0.5) creditosSeg = creditosSeg ? Math.min(creditosSeg, ini) : ini;
    }
  }

  // Sin segmentos de intro: capítulos con nombre de intro/resumen (en la primera mitad).
  if (!saltos.length && dur) {
    const caps = (Array.isArray(capitulos) ? capitulos : [])
      .map((c) => ({ nombre: String(c && (c.Name || c.name) || '').trim(), ini: msDe(c && (c.StartPositionTicks != null ? c.StartPositionTicks : c.startPositionTicks)) }))
      .filter((c) => Number.isFinite(c.ini))
      .sort((a, b) => a.ini - b.ini);
    caps.forEach((c, i) => {
      const tipo = RE_INTRO.test(c.nombre) ? 'intro' : RE_RESUMEN.test(c.nombre) ? 'resumen' : '';
      if (!tipo || c.ini > dur * 0.5) return;
      const fin = i + 1 < caps.length ? caps[i + 1].ini : 0;
      // Un tramo saltable razonable: entre 5 s y 5 min.
      if (fin > c.ini + 5000 && fin - c.ini <= 300000) saltos.push({ tipo, inicioMs: c.ini, finMs: fin });
    });
  }
  saltos.sort((a, b) => a.inicioMs - b.inicioMs);

  if (creditosSeg > 0) return { creditosMs: dur ? Math.min(creditosSeg, dur) : creditosSeg, creditosFuente: 'segmento', saltos };
  const porCapitulo = creditosDeDuracion(dur, capitulos);
  const estimado = dur ? Math.max(0, Math.round(dur - Math.min(180000, Math.max(45000, dur * 0.04)))) : 0;
  return { creditosMs: porCapitulo, creditosFuente: porCapitulo && porCapitulo !== estimado ? 'capitulo' : 'estimado', saltos };
}

// Capítulo que sigue a `itemId` en la lista ordenada de la serie (o null si es el último).
export function siguienteDe(eps, itemId) {
  const lista = Array.isArray(eps) ? eps : [];
  const i = lista.findIndex((e) => e && e.Id === itemId);
  if (i < 0 || i + 1 >= lista.length) return null;
  return lista[i + 1];
}

const CAMPOS_META = ['tipo', 'nombre', 'serieId', 'serieNombre', 'temporadaId', 'temporadaNombre'];
const CAMPOS_NUM = ['temporadaNumero', 'episodioNumero', 'duracionMs', 'creditosMs'];
const TIPOS_CON_MEMORIA = new Set(['Movie', 'Episode']);
const VALORES = new Set(['me-gusta', 'no-me-gusta']);
const VIGENCIA_PENDIENTES_MS = 45 * 24 * 60 * 60 * 1000;
const MAX_PENDIENTES = 100;

function leerJson(ruta, defecto) {
  try {
    const v = JSON.parse(fs.readFileSync(ruta, 'utf8'));
    return v && typeof v === 'object' && !Array.isArray(v) ? v : defecto;
  } catch { return defecto; }
}

function escribirJson(ruta, valor) {
  try {
    const tmp = ruta + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(valor));
    fs.renameSync(tmp, ruta);
  } catch { /* si el disco falla, la memoria de la sesión sigue viva */ }
}

function limpiarMeta(m = {}) {
  const n = {};
  for (const k of CAMPOS_META) if (m[k]) n[k] = String(m[k]);
  for (const k of CAMPOS_NUM) if (m[k] != null && Number.isFinite(Number(m[k]))) n[k] = Number(m[k]);
  n.esUltimoDeTemporada = !!m.esUltimoDeTemporada;
  n.esUltimoDeSerie = !!m.esUltimoDeSerie;
  return n;
}

function nombreTemporada(meta) {
  // El nombre de carpeta de Jellyfin a veces es técnico («…capítulo 1completo»): manda el número.
  if (meta.temporadaNumero != null) return 'Temporada ' + meta.temporadaNumero;
  return meta.temporadaNombre || 'Temporada';
}

export function crearProgreso({ dataDir, ahora = Date.now } = {}) {
  if (!dataDir) throw new Error('crearProgreso necesita dataDir.');
  const archivo = path.join(dataDir, 'nesfliz-progreso.json');
  const archivoCal = path.join(dataDir, 'nesfliz-calificaciones.json');

  const datos = leerJson(archivo, { items: {} });
  if (!datos.items || typeof datos.items !== 'object') datos.items = {};
  const cal = leerJson(archivoCal, { items: {}, pendientes: [] });
  if (!cal.items || typeof cal.items !== 'object') cal.items = {};
  if (!Array.isArray(cal.pendientes)) cal.pendientes = [];

  const iso = () => new Date(ahora()).toISOString();

  function guardarArchivo() { escribirJson(archivo, datos); }
  function guardarCal() { escribirJson(archivoCal, cal); }

  // Descarta pendientes viejos (45 días) y mantiene la lista acotada. Devuelve copia.
  function pendientes() {
    const limite = ahora() - VIGENCIA_PENDIENTES_MS;
    const antes = cal.pendientes.length;
    cal.pendientes = cal.pendientes.filter((p) => {
      const t = Date.parse(p.en || '');
      return Number.isFinite(t) ? t >= limite : true;
    }).slice(-MAX_PENDIENTES);
    if (cal.pendientes.length !== antes) guardarCal();
    return cal.pendientes.slice();
  }

  function de(itemId) {
    const id = String(itemId || '');
    const p = datos.items[id];
    return p ? { itemId: id, ...p } : null;
  }

  // Última posición guardada de una serie (el capítulo más reciente sin terminar).
  function ultimoDeSerie(serieId) {
    const id = String(serieId || '');
    let mejor = null;
    for (const [itemId, p] of Object.entries(datos.items)) {
      if (p.serieId !== id) continue;
      if (!mejor || String(p.actualizado || '') > String(mejor.actualizado || '')) mejor = { itemId, ...p };
    }
    return mejor;
  }

  function lista() {
    return Object.entries(datos.items)
      .map(([itemId, p]) => ({ itemId, ...p }))
      .sort((a, b) => String(b.actualizado || '').localeCompare(String(a.actualizado || '')));
  }

  // Agrega un pendiente si no existe ya ni hay una calificación para esa clave.
  function encolarPendiente({ clave, tipo, titulo, sub, itemId, meta }) {
    if (!clave || !titulo) return;
    if (cal.items[clave]) return;
    if (cal.pendientes.some((p) => p.id === clave)) return;
    const p = {
      id: clave, tipo, titulo: String(titulo), sub: String(sub || ''),
      itemId: String(itemId || ''), en: iso()
    };
    for (const k of ['serieId', 'serieNombre', 'temporadaId', 'temporadaNombre', 'temporadaNumero', 'episodioNumero']) {
      if (meta[k] != null) p[k] = meta[k];
    }
    cal.pendientes.push(p);
    cal.pendientes = cal.pendientes.slice(-MAX_PENDIENTES);
  }

  function terminar(itemId, meta) {
    const id = String(itemId || '');
    if (!id) return { estado: 'ignorado', motivo: 'sin itemId', pendientes: pendientes() };
    if (datos.items[id]) { delete datos.items[id]; guardarArchivo(); }
    const m = limpiarMeta(meta || {});
    if (m.tipo === 'Movie') {
      encolarPendiente({ clave: 'cal-i-' + id, tipo: 'pelicula', titulo: m.nombre, itemId: id, meta: m });
    } else if (m.tipo === 'Episode') {
      const serie = m.serieNombre || '';
      const cap = (m.temporadaNumero != null ? 'T' + m.temporadaNumero : '') +
        (m.episodioNumero != null ? 'E' + m.episodioNumero : '');
      const sub = [serie, cap].filter(Boolean).join(' · ');
      encolarPendiente({ clave: 'cal-i-' + id, tipo: 'episodio', titulo: m.nombre, sub, itemId: id, meta: m });
      if (m.esUltimoDeTemporada && m.temporadaId) {
        encolarPendiente({
          clave: 'cal-t-' + m.temporadaId, tipo: 'temporada',
          titulo: nombreTemporada(m), sub: serie, itemId: id, meta: m
        });
      } else if (m.esUltimoDeSerie && m.serieId) {
        // Final de serie sin temporada identificable (p. ej. un especial suelto).
        encolarPendiente({ clave: 'cal-s-' + m.serieId, tipo: 'serie', titulo: serie, sub: cap, itemId: id, meta: m });
      }
    }
    guardarCal();
    return { estado: 'terminado', pendientes: pendientes() };
  }

  // Guarda la posición. Si ya llegó a los créditos/final, delega en terminar().
  function guardar(itemId, opciones = {}) {
    const id = String(itemId || '');
    if (!id) return { estado: 'ignorado', motivo: 'sin itemId', pendientes: [] };
    const previo = datos.items[id] ? limpiarMeta(datos.items[id]) : {};
    const meta = { ...previo, ...limpiarMeta(opciones.meta || {}) };
    if (!TIPOS_CON_MEMORIA.has(meta.tipo)) return { estado: 'ignorado', motivo: 'tipo ' + (meta.tipo || '?'), pendientes: [] };

    const duracionMs = Math.max(0, Number(opciones.duracionMs) || meta.duracionMs || 0);
    const posicionMs = Math.max(0, Number(opciones.posicionMs) || 0);
    const creditosMs = Math.max(0, Number(meta.creditosMs) || creditosDeDuracion(duracionMs));
    const termino = !!opciones.terminado ||
      (creditosMs > 0 && posicionMs >= creditosMs) ||
      (duracionMs > 0 && posicionMs >= duracionMs - 1000);
    if (termino) return terminar(id, { ...meta, duracionMs, creditosMs });

    // Menos de 5 s no es «empezado»: evita ensuciar la fila de Continuar viendo.
    if (posicionMs < 5000) {
      if (previo.tipo) { delete datos.items[id]; guardarArchivo(); }
      return { estado: 'ignorado', motivo: 'muy corto', pendientes: [] };
    }
    datos.items[id] = { ...meta, posicionMs, duracionMs, creditosMs, actualizado: iso() };
    guardarArchivo();
    return { estado: 'guardado', pendientes: [] };
  }

  function calificar(pendienteId, valor) {
    const id = String(pendienteId || '');
    if (!VALORES.has(valor)) throw new Error('Calificación no válida.');
    const p = cal.pendientes.find((x) => x.id === id);
    if (!p) throw new Error('La calificación ya no está pendiente.');
    cal.items[id] = { valor, en: iso(), titulo: p.titulo, tipo: p.tipo, itemId: p.itemId,
      serieId: p.serieId, temporadaId: p.temporadaId };
    cal.pendientes = cal.pendientes.filter((x) => x.id !== id);
    guardarCal();
    return { estado: 'calificado', pendientes: pendientes() };
  }

  function omitir(pendienteId) {
    const id = String(pendienteId || '');
    const antes = cal.pendientes.length;
    cal.pendientes = cal.pendientes.filter((x) => x.id !== id);
    if (cal.pendientes.length !== antes) guardarCal();
    return { estado: 'omitido', pendientes: pendientes() };
  }

  function calificaciones() { return { ...cal.items }; }

  return { guardar, terminar, de, ultimoDeSerie, lista, pendientes, calificar, omitir, calificaciones, rutas: { archivo, archivoCal } };
}
