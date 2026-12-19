// Tezcatl · importador de Google Takeout (YouTube): historial de reproducciones y de búsquedas.
// Acepta la carpeta descomprimida, un .zip de Takeout (se lee sin descomprimir todo) o el archivo suelto.
// Entiende el formato JSON (recomendado) y el HTML, en español o en inglés.
// Node puro, sin dependencias.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

// Nombres que usa Takeout según el idioma de la cuenta.
const ES_VISTOS = /(watch-history|historial[- ]de[- ]reproducciones|historial[- ]de[- ]visualizaci[oó]n)\.(json|html)$/i;
const ES_BUSQUEDAS = /(search-history|historial[- ]de[- ]b[uú]squedas?)\.(json|html)$/i;

// ------------------------------------------------------------ lector mínimo de .zip (con zip64)
function leerZip(archivo) {
  const fd = fs.openSync(archivo, 'r');
  const tam = fs.fstatSync(fd).size;
  const leerEn = (pos, n) => { const b = Buffer.alloc(n); fs.readSync(fd, b, 0, n, pos); return b; };
  try {
    const cola = Math.min(tam, 65557);
    const fin = leerEn(tam - cola, cola);
    let eocd = -1;
    for (let i = fin.length - 22; i >= 0; i--) if (fin.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new Error('No parece un .zip válido.');
    let total = fin.readUInt16LE(eocd + 10), tamDir = fin.readUInt32LE(eocd + 12), iniDir = fin.readUInt32LE(eocd + 16);
    const loc = eocd - 20;
    if (loc >= 0 && fin.readUInt32LE(loc) === 0x07064b50) { // zip64
      const pos64 = Number(fin.readBigUInt64LE(loc + 8));
      const e64 = leerEn(pos64, 56);
      if (e64.readUInt32LE(0) === 0x06064b50) { total = Number(e64.readBigUInt64LE(32)); tamDir = Number(e64.readBigUInt64LE(40)); iniDir = Number(e64.readBigUInt64LE(48)); }
    }
    const dir = leerEn(iniDir, tamDir);
    const entradas = [];
    let p = 0;
    for (let k = 0; k < total && p + 46 <= dir.length; k++) {
      if (dir.readUInt32LE(p) !== 0x02014b50) break;
      const metodo = dir.readUInt16LE(p + 10);
      let comp = dir.readUInt32LE(p + 20), sinComp = dir.readUInt32LE(p + 24);
      const nl = dir.readUInt16LE(p + 28), el = dir.readUInt16LE(p + 30), cl = dir.readUInt16LE(p + 32);
      let local = dir.readUInt32LE(p + 42);
      const nombre = dir.toString('utf8', p + 46, p + 46 + nl);
      let q = p + 46 + nl; const qFin = q + el;
      while (q + 4 <= qFin) { // campo extra zip64
        const id = dir.readUInt16LE(q), largo = dir.readUInt16LE(q + 2);
        if (id === 1) {
          let r = q + 4;
          if (sinComp === 0xffffffff) { sinComp = Number(dir.readBigUInt64LE(r)); r += 8; }
          if (comp === 0xffffffff) { comp = Number(dir.readBigUInt64LE(r)); r += 8; }
          if (local === 0xffffffff) { local = Number(dir.readBigUInt64LE(r)); r += 8; }
        }
        q += 4 + largo;
      }
      entradas.push({ nombre, metodo, comp, sinComp, local });
      p += 46 + nl + el + cl;
    }
    return {
      entradas,
      extraer(e) {
        const h = leerEn(e.local, 30);
        if (h.readUInt32LE(0) !== 0x04034b50) throw new Error('Entrada dañada en el .zip: ' + e.nombre);
        const datos = leerEn(e.local + 30 + h.readUInt16LE(26) + h.readUInt16LE(28), e.comp);
        if (e.metodo === 0) return datos;
        if (e.metodo === 8) return zlib.inflateRawSync(datos);
        throw new Error('Compresión no soportada en ' + e.nombre);
      },
      cerrar() { try { fs.closeSync(fd); } catch {} }
    };
  } catch (err) { fs.closeSync(fd); throw err; }
}

// ------------------------------------------------------------ fechas del HTML («26 nov 2026, 9:15:03 a.m. COT»)
const MESES = { ene: 1, jan: 1, feb: 2, mar: 3, abr: 4, apr: 4, may: 5, jun: 6, jul: 7, ago: 8, aug: 8, sep: 9, sept: 9, set: 9, oct: 10, nov: 11, dic: 12, dec: 12 };
const ZONAS = { COT: '-05:00', EST: '-05:00', EDT: '-04:00', CST: '-06:00', CDT: '-05:00', PST: '-08:00', PDT: '-07:00', UTC: '+00:00', GMT: '+00:00', CET: '+01:00', CEST: '+02:00' };
export function fechaTakeout(t) {
  t = String(t).replace(/ | /g, ' ').trim();
  const iso = Date.parse(t);
  if (/^\d{4}-\d\d-\d\d/.test(t) && !isNaN(iso)) return new Date(iso).toISOString();
  const lower = t.toLowerCase();
  let dia, mes, anio;
  let m = /(\d{1,2})\s+(?:de\s+)?([a-zé]{3,10})\.?\s+(?:de\s+)?(\d{4})/.exec(lower); // 26 nov 2026
  if (m) { dia = +m[1]; mes = MESES[m[2].slice(0, 4)] || MESES[m[2].slice(0, 3)]; anio = +m[3]; }
  else if ((m = /([a-z]{3,10})\.?\s+(\d{1,2}),?\s+(\d{4})/.exec(lower))) { mes = MESES[m[1].slice(0, 4)] || MESES[m[1].slice(0, 3)]; dia = +m[2]; anio = +m[3]; }
  if (!mes || !dia || !anio) return null;
  const h = /(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([ap])?\.?\s*m?\.?/i.exec(lower.slice(m.index + m[0].length));
  let hh = 0, mm = 0, ss = 0;
  if (h) { hh = +h[1]; mm = +h[2]; ss = +(h[3] || 0); if (h[4] === 'p' && hh < 12) hh += 12; if (h[4] === 'a' && hh === 12) hh = 0; }
  // Zona: «GMT-05:00» (formato actual de Takeout) o abreviatura «COT»; si no hay, hora de Bogotá.
  let off = '-05:00';
  const g = /(?:GMT|UTC)\s*([+-])(\d{1,2})(?::?(\d{2}))?/.exec(t);
  const z = /\b([A-Z]{3,4})\s*$/.exec(t);
  if (g) off = g[1] + String(g[2]).padStart(2, '0') + ':' + (g[3] || '00');
  else if (z && ZONAS[z[1]]) off = ZONAS[z[1]];
  const pad = (n) => String(n).padStart(2, '0');
  const d = new Date(`${anio}-${pad(mes)}-${pad(dia)}T${pad(hh)}:${pad(mm)}:${pad(ss)}${off}`);
  return isNaN(d) ? null : d.toISOString();
}

// ------------------------------------------------------------ análisis de cada formato
const idDe = (url) => { const m = /[?&]v=([\w-]{11})/.exec(url || '') || /youtu\.be\/([\w-]{11})/.exec(url || ''); return m ? m[1] : null; };
const canalDe = (url) => { const m = /\/channel\/(UC[\w-]{22})/.exec(url || ''); return m ? m[1] : ''; };
const PREFIJOS = /^(Watched|Viste|Has visto|Visto|Miraste|Watched a video)\s+/i;
const PREF_BUSQ = /^(Searched for|Buscaste|Has buscado|Búsqueda:?)\s+/i;
const desHtml = (s) => String(s).replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();

function vistosJson(lista) {
  const out = [];
  for (const e of Array.isArray(lista) ? lista : []) {
    const id = idDe(e.titleUrl);
    const en = e.time ? new Date(e.time).toISOString() : null;
    if (!id || !en) continue;
    const c = (e.subtitles || [])[0] || {};
    out.push({ id, titulo: String(e.title || '').replace(PREFIJOS, '').trim(), canal: c.name || '', canalId: canalDe(c.url), en, musica: /music/i.test(e.header || '') });
  }
  return out;
}
function busquedasJson(lista) {
  const out = [];
  for (const e of Array.isArray(lista) ? lista : []) {
    const texto = String(e.title || '').replace(PREF_BUSQ, '').trim();
    if (texto && e.time) out.push({ texto, en: new Date(e.time).toISOString() });
  }
  return out;
}
function celdas(html) {
  const out = [];
  const re = /<div class="content-cell[^"]*mdl-typography--body-1"[^>]*>([\s\S]*?)<\/div>/g;
  let m;
  while ((m = re.exec(html))) {
    const bloque = m[1];
    if (!bloque.trim()) continue;
    const enlaces = [...bloque.matchAll(/<a href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)].map((a) => ({ url: a[1].replace(/&amp;/g, '&'), texto: desHtml(a[2]) }));
    const partes = bloque.split(/<br\s*\/?>/i).map(desHtml).filter(Boolean);
    out.push({ enlaces, partes, cabecera: '' });
  }
  return out;
}
function vistosHtml(html) {
  const out = [];
  for (const c of celdas(html)) {
    const v = c.enlaces.find((a) => idDe(a.url));
    if (!v) continue;
    const canal = c.enlaces.find((a) => /\/channel\/|\/@/.test(a.url));
    const en = fechaTakeout(c.partes[c.partes.length - 1]);
    if (!en) continue;
    out.push({ id: idDe(v.url), titulo: v.texto, canal: canal ? canal.texto : '', canalId: canal ? canalDe(canal.url) : '', en, musica: /music\.youtube/.test(v.url) });
  }
  return out;
}
function busquedasHtml(html) {
  const out = [];
  for (const c of celdas(html)) {
    const b = c.enlaces.find((a) => /search_query=|results\?/.test(a.url));
    const en = fechaTakeout(c.partes[c.partes.length - 1]);
    if (b && en) out.push({ texto: b.texto, en });
  }
  return out;
}
function analizar(nombre, texto) {
  const esJson = /\.json$/i.test(nombre);
  if (ES_VISTOS.test(nombre)) return { vistos: esJson ? vistosJson(JSON.parse(texto)) : vistosHtml(texto), busquedas: [] };
  if (ES_BUSQUEDAS.test(nombre)) return { vistos: [], busquedas: esJson ? busquedasJson(JSON.parse(texto)) : busquedasHtml(texto) };
  return { vistos: [], busquedas: [] };
}

// ------------------------------------------------------------ búsqueda de archivos dentro de lo que se entregue
function caminar(dir, max = 20000) {
  const out = [];
  const pila = [dir];
  while (pila.length && out.length < max) {
    const d = pila.pop();
    let ents; try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch { continue; }
    for (const e of ents) { const p = path.join(d, e.name); if (e.isDirectory()) pila.push(p); else out.push(p); }
  }
  return out;
}

// Devuelve { vistos: [...], busquedas: [...], archivos: [...] }. Si hay JSON y HTML del mismo tipo, se prefiere JSON.
export function leerTakeout(ruta) {
  const st = fs.statSync(ruta);
  const fuentes = []; // { nombre, leer() }
  const zips = [];
  if (st.isDirectory()) {
    for (const p of caminar(ruta)) {
      if (ES_VISTOS.test(p) || ES_BUSQUEDAS.test(p)) fuentes.push({ nombre: p, leer: () => fs.readFileSync(p, 'utf8') });
      else if (/takeout.*\.zip$/i.test(path.basename(p))) zips.push(p);
    }
  } else if (/\.zip$/i.test(ruta)) zips.push(ruta);
  else fuentes.push({ nombre: ruta, leer: () => fs.readFileSync(ruta, 'utf8') });
  const abiertos = [];
  for (const z of zips) {
    const zip = leerZip(z); abiertos.push(zip);
    for (const e of zip.entradas) if (ES_VISTOS.test(e.nombre) || ES_BUSQUEDAS.test(e.nombre)) fuentes.push({ nombre: z + ' → ' + e.nombre, leer: () => zip.extraer(e).toString('utf8') });
  }
  try {
    const hayJson = (re) => fuentes.some((f) => re.test(f.nombre) && /\.json$/i.test(f.nombre));
    const usar = fuentes.filter((f) => !(/\.html$/i.test(f.nombre) && ((ES_VISTOS.test(f.nombre) && hayJson(ES_VISTOS)) || (ES_BUSQUEDAS.test(f.nombre) && hayJson(ES_BUSQUEDAS)))));
    const total = { vistos: [], busquedas: [], archivos: [] };
    for (const f of usar) {
      const r = analizar(f.nombre.split(' → ').pop(), f.leer());
      total.vistos.push(...r.vistos); total.busquedas.push(...r.busquedas);
      total.archivos.push({ archivo: f.nombre, vistos: r.vistos.length, busquedas: r.busquedas.length });
    }
    return total;
  } finally { abiertos.forEach((z) => z.cerrar()); }
}
