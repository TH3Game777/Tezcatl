// Tezcatl · las pantallas de la casa (Node puro, sin dependencias).
// Una sola web con un módulo por pantalla: /cocina (Echo Show), /comedor (tablet), /sala (TV),
// /tvsnes (TV Samsung de la oficina), /tvviejo (Sony + Claro), /tvhabitacion (proyector) y /tvgym (gimnasio).
// Núcleo común en /t/ (estilos, reloj, avisos de Alfred) y /t/api/ (datos).
// Puentes en el MISMO origen, como TVGym: /app/, /api/, /rest/ y el resto van a Cimarrón,
// así las pantallas pueden incrustar Cimarrón y manejar su reproductor sin modificar ese proyecto.
import http from 'node:http';
import tls from 'node:tls';
import dgram from 'node:dgram';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { crearKuxtal } from './kuxtal.mjs';
import { crearQuipuHoy } from './quipu-hoy.mjs';
import { crearYoutube } from './youtube.mjs';
import { crearVideoteca } from './videoteca.mjs';
import { crearLetrasCimarron } from './cimarron-letras.mjs';
import { crearSesionVideo } from './video-sesion.mjs';
import { crearNesfliz } from './nesfliz.mjs';
import { crearGimnasio } from './gimnasio.mjs';
import { crearMando, servirArcade } from './habitacion.mjs';

// En Windows, las llamadas HTTPS también confían en los certificados instalados por el sistema.
if (process.platform === 'win32' && tls.getCACertificates && tls.setDefaultCACertificates) {
  const certificados = new Set([...tls.getCACertificates('default'), ...tls.getCACertificates('system')]);
  tls.setDefaultCACertificates([...certificados]);
}

const here = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.join(here, 'public');
// La copia 2.0 no toma configuración ni estado de instalaciones vecinas.
const enPruebas = process.env.TEZCATL_PRUEBA === '1';
if (!enPruebas && process.env.TEZCATL_ACTIVAR_20 !== '1') {
  throw new Error('Copia 2.0 sin activar. Para el ensayo aislado use npm test.');
}
const instalacion = path.resolve(here, '../../Privado/Instalación');
const archivoConfig = enPruebas ? process.env.TEZCATL_CONFIG : path.join(instalacion, 'Configuración', 'tezcatl.config.json');
const dataDir = enPruebas ? process.env.TEZCATL_DATA_DIR : path.join(instalacion, 'Datos');
if (!archivoConfig || !dataDir || !path.isAbsolute(archivoConfig) || !path.isAbsolute(dataDir)) {
  throw new Error('Se requieren rutas absolutas de ensayo.');
}
const configuracionLocal = JSON.parse(fs.readFileSync(archivoConfig, 'utf8'));


// ---------------------------------------------------------------- configuración
function cargarConfig() {
  const base = {
    host: '127.0.0.1',
    puerto: 0,
    alfred: 'http://127.0.0.1:0',
    cimarron: 'http://127.0.0.1:0',
    snes: 'http://127.0.0.1:0',
    snesPantalla: 'http://127.0.0.1:0/',
    enlaces: {},
    carpetaVideos: '',
    // ffmpeg (si está) sirve para leer el códec de cada video y avisar cuáles se ven sin transcodificar.
    videos: { ffmpeg: '' },
    fotos: { carpetaLocal: '', categoriaCommons: 'Featured pictures of landscapes' },
    samsung: { ip: '', mac: '', entradas: { HDMI1: 'KEY_HDMI1', HDMI2: 'KEY_HDMI2', HDMI3: 'KEY_HDMI3', HDMI4: 'KEY_HDMI4' } },
    // Cada tarea: texto o { nombre, grupo }. El grupo es la categoría de Quipu donde queda (por defecto «Aseo hogar»).
    tareas: ['Lavar loza', 'Cocinar', 'Aseo del apto', 'Lavandería'],
    quipu: { url: 'http://127.0.0.1:0', token: 'quipu.token' },
    // Huevo tibio: dirección de OnyxApp en el PC (el cronómetro de la cocina es fijo de 4 min).
    onix: { url: 'http://127.0.0.1:0' },
    // Kuxtal (weed, agua, medicamentos) para la tablet del comedor, sin pasar por Tailscale.
    kuxtal: { url: 'http://127.0.0.1:0' },
    // Despensa: lo que vence pronto y platos que lo usan, para la pantalla de la cocina.
    despensa: { url: 'http://127.0.0.1:0' },
    bajoConsumoMinutos: 3
  };
  const propia = configuracionLocal;
  const c = { ...base, ...propia };
  c.fotos = { ...base.fotos, ...(propia.fotos || {}) };
  c.samsung = { ...base.samsung, ...(propia.samsung || {}) };
  c.quipu = { ...base.quipu, ...(propia.quipu || {}) };
  c.onix = { ...base.onix, ...(propia.onix || {}) };
  c.kuxtal = { ...base.kuxtal, ...(propia.kuxtal || {}) };
  c.despensa = { ...base.despensa, ...(propia.despensa || {}) };
  c.videos = { ...base.videos, ...(propia.videos || {}) };
  c.samsung.entradas = { ...base.samsung.entradas, ...((propia.samsung || {}).entradas || {}) };
  if (!enPruebas && (!Number.isInteger(c.puerto) || c.puerto < 1 || c.puerto > 65535)) throw new Error('Falta un puerto válido de instalación.');
  return c;
}
const config = cargarConfig();
fs.mkdirSync(dataDir, { recursive: true });
const kuxtal = crearKuxtal(config.kuxtal.url);
const quipuHoy = crearQuipuHoy({ url: config.quipu.url, token: () => fs.readFileSync(path.resolve(path.dirname(archivoConfig), config.quipu.token), 'utf8').trim() });
const PANTALLAS = ['cocina', 'comedor', 'sala', 'tvsnes', 'tvviejo', 'tvhabitacion', 'tvgym'];

// ---------------------------------------------------------------- datos propios (JSON con escritura atómica)
function leer(nombre, vacio) {
  try { return JSON.parse(fs.readFileSync(path.join(dataDir, nombre), 'utf8')); } catch { return vacio; }
}
function guardar(nombre, valor) {
  const destino = path.join(dataDir, nombre);
  const tmp = destino + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(valor, null, 2));
  fs.renameSync(tmp, destino);
}
const hoyBogota = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(d);

// ---------------------------------------------------------------- utilidades HTTP
const tipos = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.webmanifest': 'application/manifest+json',
  '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.webm': 'video/webm', '.mkv': 'video/x-matroska', '.mov': 'video/quicktime'
};
function json(res, codigo, valor) {
  res.writeHead(codigo, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(valor));
  return true; // Los módulos que devuelven json(...) ya atendieron la ruta.
}
function cuerpo(req, max = 64 * 1024) {
  return new Promise((ok, mal) => {
    let t = '';
    req.on('data', (c) => { t += c; if (t.length > max) { mal(new Error('Cuerpo demasiado grande.')); req.destroy(); } });
    req.on('end', () => { try { ok(t ? JSON.parse(t) : {}); } catch { mal(new Error('JSON no válido.')); } });
    req.on('error', mal);
  });
}
const esLocal = (req) => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress);

function estatico(res, relativo) {
  const destino = path.resolve(publicDir, '.' + relativo);
  if (!destino.startsWith(publicDir + path.sep)) { res.writeHead(403); return res.end('Prohibido'); }
  fs.readFile(destino, (err, data) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('No encontrado'); }
    res.writeHead(200, { 'Content-Type': tipos[path.extname(destino)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
}
async function enviarArchivo(req, res, archivo) {
  let st;
  try { st = await fs.promises.stat(archivo); } catch { res.writeHead(404); return res.end(); }
  const tipo = tipos[path.extname(archivo).toLowerCase()] || 'application/octet-stream';
  const rango = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
  if (rango) {
    const ini = rango[1] ? Number(rango[1]) : 0;
    const fin = rango[2] ? Math.min(Number(rango[2]), st.size - 1) : st.size - 1;
    if (ini > fin || ini >= st.size) { res.writeHead(416, { 'Content-Range': `bytes */${st.size}` }); return res.end(); }
    res.writeHead(206, { 'Content-Type': tipo, 'Content-Range': `bytes ${ini}-${fin}/${st.size}`, 'Accept-Ranges': 'bytes', 'Content-Length': fin - ini + 1 });
    return fs.createReadStream(archivo, { start: ini, end: fin }).pipe(res);
  }
  res.writeHead(200, { 'Content-Type': tipo, 'Content-Length': st.size, 'Accept-Ranges': 'bytes' });
  fs.createReadStream(archivo).pipe(res);
}

const saltos = new Set(['connection', 'keep-alive', 'proxy-connection', 'transfer-encoding', 'upgrade', 'te', 'trailer']);
function puente(req, res, base, ruta = req.url) {
  const destino = new URL(ruta, base);
  const cabeceras = {};
  for (const [k, v] of Object.entries(req.headers)) if (!saltos.has(k)) cabeceras[k] = v;
  cabeceras.host = destino.host;
  cabeceras['x-forwarded-for'] = req.socket.remoteAddress || '';
  const arriba = http.request({ hostname: destino.hostname, port: destino.port, method: req.method, path: destino.pathname + destino.search, headers: cabeceras }, (up) => {
    const fuera = {};
    for (const [k, v] of Object.entries(up.headers)) if (!saltos.has(k)) fuera[k] = v;
    if (fuera.location) { try { const l = new URL(fuera.location, base); if (l.host === destino.host) fuera.location = l.pathname + l.search; } catch {} }
    if (/text\/event-stream/.test(up.headers['content-type'] || '')) { fuera['cache-control'] = 'no-cache, no-transform'; res.writeHead(up.statusCode || 200, fuera); res.flushHeaders(); }
    else res.writeHead(up.statusCode || 502, fuera);
    up.pipe(res);
  });
  arriba.setTimeout(0);
  arriba.on('error', (e) => {
    if (!res.headersSent) json(res, 502, { error: 'Sin conexión con ' + base, detalle: e.code || e.message });
    else res.destroy();
  });
  res.on('close', () => { if (!res.writableEnded) arriba.destroy(); });
  req.pipe(arriba);
}
async function traerJson(url, ms = 6000) {
  const r = await fetch(url, { signal: AbortSignal.timeout(ms), headers: { 'User-Agent': 'Tezcatl/1.0 (pantallas de casa)' } });
  if (!r.ok) throw new Error(`${url} respondió ${r.status}`);
  return r.json();
}

// ---------------------------------------------------------------- Alfred: parte del día (agenda, rutinas, notas)
let parteCache = { t: 0, valor: null, error: null };
async function parteDeAlfred() {
  if (Date.now() - parteCache.t < 60_000 && (parteCache.valor || parteCache.error)) return parteCache;
  try { parteCache = { t: Date.now(), valor: await traerJson(config.alfred + '/api/parte'), error: null }; }
  catch (e) { parteCache = { t: Date.now(), valor: parteCache.valor, error: 'Alfred no responde (' + e.message + ')' }; }
  return parteCache;
}

// ---------------------------------------------------------------- avisos y solicitudes de Alfred
// Un aviso: { id, tipo: aviso|recordatorio|solicitud|sugerencia, texto, gesto, pantallas: [..]|['todas'],
//             opciones?: [..] (solo solicitud), creado, vence?, vistoEn: {pantalla: fecha}, respuesta? }
function avisos() { return leer('avisos.json', { avisos: [] }).avisos; }
function guardarAvisos(lista) {
  const limite = Date.now() - 14 * 86400_000; // se guardan 14 días
  guardar('avisos.json', { avisos: lista.filter((a) => Date.parse(a.creado) > limite).slice(-300) });
}
const GESTOS = ['saluda', 'recuerda', 'pregunta', 'celebra', 'advierte'];
const TIPOS_AVISO = ['aviso', 'recordatorio', 'solicitud', 'sugerencia'];
function nuevoAviso(e) {
  const texto = typeof e.texto === 'string' ? e.texto.trim() : '';
  if (!texto || texto.length > 500) throw new Error('El aviso necesita un texto de hasta 500 caracteres.');
  const tipo = TIPOS_AVISO.includes(e.tipo) ? e.tipo : 'aviso';
  const pantallas = Array.isArray(e.pantallas) && e.pantallas.length ? e.pantallas.filter((p) => p === 'todas' || PANTALLAS.includes(p)) : ['todas'];
  if (!pantallas.length) throw new Error('Pantallas no válidas.');
  const opciones = tipo === 'solicitud' ? (Array.isArray(e.opciones) && e.opciones.length ? e.opciones : ['Sí', 'No']).slice(0, 4).map((o) => String(o).slice(0, 40)) : undefined;
  const gesto = GESTOS.includes(e.gesto) ? e.gesto : ({ solicitud: 'pregunta', recordatorio: 'recuerda', sugerencia: 'saluda' }[tipo] || 'saluda');
  const a = { id: crypto.randomUUID(), tipo, texto, gesto, pantallas, opciones, creado: new Date().toISOString(),
    vence: typeof e.vence === 'string' ? e.vence : undefined, origen: typeof e.origen === 'string' ? e.origen.slice(0, 40) : 'Alfred', vistoEn: {} };
  guardarAvisos([...avisos(), a]);
  return a;
}
function avisosPara(pantalla) {
  const ahora = Date.now();
  return avisos().filter((a) => !a.respuesta && !a.cerrado && (!a.vence || Date.parse(a.vence) > ahora)
    && (a.pantallas.includes('todas') || a.pantallas.includes(pantalla))
    && (a.tipo === 'solicitud' || !a.vistoEn[pantalla]));
}

// ---------------------------------------------------------------- tareas de la casa con cronómetro
// Para saber cuánto tiempo se va en loza, aseo, lavandería... Sesiones: { id, tarea, inicio, fin?, pantalla }
function tareas() { return leer('tareas.json', { sesiones: [] }); }
const nombreTarea = (t) => (typeof t === 'string' ? t : t.nombre);
const grupoTarea = (nombre) => { const t = config.tareas.find((x) => nombreTarea(x) === nombre); return (t && typeof t === 'object' && t.grupo) || 'Aseo hogar'; };

// Envía a Quipu las tareas que el usuario aprobó registrar. Quipu busca la rutina (o la crea una sola vez en su
// grupo) y la marca como hecha ese día con los minutos. Si Quipu no responde, se reintenta cada minuto.
let enviando = null;
function enviarAQuipu() {
  if (enviando) return enviando;
  enviando = (async () => {
    const t = tareas();
    const pendientes = t.sesiones.filter((s) => s.quipu === 'pendiente' && s.fin);
    if (!pendientes.length) return { enviadas: 0 };
    let token;
    try { token = fs.readFileSync(path.resolve(path.dirname(archivoConfig), config.quipu.token), 'utf8').trim(); }
    catch { return { error: 'No encuentro el código de sincronización de Quipu.' }; }
    const fmt = (iso, op) => new Intl.DateTimeFormat(op === 'dia' ? 'en-CA' : 'en-GB', op === 'dia' ? { timeZone: 'America/Bogota' } : { timeZone: 'America/Bogota', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso));
    const entradas = pendientes.map((s) => ({ id: s.id, tarea: s.tarea, grupo: s.grupo || grupoTarea(s.tarea), dia: fmt(s.fin, 'dia'), hora: fmt(s.fin, 'hora'),
      minutos: Math.min(24 * 60 - 1, Math.max(1, Math.round((Date.parse(s.fin) - Date.parse(s.inicio)) / 60000))) }));
    try {
      const r = await fetch(config.quipu.url + '/api/integrations/tezcatl/tareas', { method: 'POST', signal: AbortSignal.timeout(8000),
        headers: { 'Content-Type': 'application/json', 'X-Sync-Token': token }, body: JSON.stringify({ tareas: entradas }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) return { error: j.error || 'Quipu respondió ' + r.status };
      const actual = tareas();
      for (const res of j.resultados || []) {
        const s = actual.sesiones.find((x) => x.id === res.id);
        if (s) { s.quipu = res.estado === 'omitida' ? 'omitida' : 'enviada'; s.quipuResultado = res; }
      }
      guardar('tareas.json', actual);
      return { enviadas: (j.resultados || []).length, resultados: j.resultados };
    } catch (e) { return { error: 'Quipu no responde (' + (e.message || e) + ').' }; }
  })().finally(() => { enviando = null; });
  return enviando;
}
if (!enPruebas) setInterval(() => enviarAQuipu().catch(() => {}), 60_000).unref();
function resumenTareas() {
  const t = tareas();
  const desde = Date.now() - 7 * 86400_000;
  const porTarea = {};
  for (const s of t.sesiones) {
    if (!s.fin || Date.parse(s.inicio) < desde) continue;
    const min = (Date.parse(s.fin) - Date.parse(s.inicio)) / 60000;
    const r = (porTarea[s.tarea] ||= { tarea: s.tarea, veces: 0, minutos: 0 });
    r.veces++; r.minutos += min;
  }
  const semana = Object.values(porTarea).map((r) => ({ ...r, minutos: Math.round(r.minutos), promedio: Math.round(r.minutos / r.veces) }))
    .sort((a, b) => b.minutos - a.minutos);
  // quipu: 'pendiente' = el usuario pidió registrarla en Quipu y espera envío; 'enviada'; 'no' = no registrar.
  return { catalogo: config.tareas.map(nombreTarea), activas: t.sesiones.filter((s) => !s.fin), semana, ultimas: t.sesiones.filter((s) => s.fin).slice(-10).reverse(),
    porRegistrar: t.sesiones.filter((s) => s.quipu === 'pendiente') };
}

// ---------------------------------------------------------------- fotos de naturaleza para el salvapantallas
// Fotos reales: primero la carpeta local (si se configuró), si no las «Featured pictures» de Wikimedia Commons
// (libres, sin clave). Se guarda la lista 24 h en data/fotos.json.
const IMG = /\.(jpe?g|png|webp)$/i;
const idFotoCommons = (url) => crypto.createHash('sha256').update(url).digest('hex').slice(0, 24);
function fotosParaPantalla(valor) {
  if (valor.fuente !== 'commons') return valor;
  return { ...valor, fotos: (valor.fotos || []).map((f) => {
    const id = idFotoCommons(f.url), ext = path.extname(new URL(f.url).pathname).toLowerCase();
    return { ...f, cacheada: fs.existsSync(path.join(dataDir, 'fotos-cache', id + ext)), url: '/t/foto-commons/' + id };
  }) };
}
async function listarCarpeta(dir, filtro, max = 2000) {
  const salida = [];
  const pila = [dir];
  while (pila.length && salida.length < max) {
    const d = pila.pop();
    let entradas = [];
    try { entradas = await fs.promises.readdir(d, { withFileTypes: true }); } catch { continue; }
    for (const e of entradas) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) pila.push(p); else if (filtro.test(e.name)) salida.push(p);
    }
  }
  return salida.sort();
}
// Existe un archivo/carpeta sin bloquear el hilo (para discos USB lentos o con microcortes).
const existe = (p) => fs.promises.access(p).then(() => true, () => false);
async function fotos() {
  if (config.fotos.carpetaLocal) {
    const locales = await listarCarpeta(config.fotos.carpetaLocal, IMG, 500);
    if (locales.length) return { fuente: 'carpeta', fotos: locales.map((_, i) => ({ url: '/t/foto/' + i, autor: '', titulo: path.basename(locales[i]).replace(IMG, '') })) };
  }
  const cache = leer('fotos.json', null);
  if (cache && Date.now() - Date.parse(cache.traidas) < 86400_000 && cache.fotos.length) return fotosParaPantalla(cache);
  try {
    const u = new URL('https://commons.wikimedia.org/w/api.php');
    Object.entries({ action: 'query', format: 'json', generator: 'categorymembers', gcmtitle: 'Category:' + config.fotos.categoriaCommons,
      gcmtype: 'file', gcmlimit: '60', gcmsort: 'timestamp', gcmdir: 'desc', prop: 'imageinfo', iiprop: 'url|extmetadata', iiurlwidth: '1920' })
      .forEach(([k, v]) => u.searchParams.set(k, v));
    const r = await traerJson(u, 12000);
    const lista = Object.values(r.query?.pages || {}).map((p) => {
      const ii = p.imageinfo?.[0];
      const m = ii?.extmetadata || {};
      const limpio = (h) => String(h || '').replace(/<[^>]+>/g, '').trim().slice(0, 120);
      return ii && { url: ii.thumburl || ii.url, autor: limpio(m.Artist?.value), titulo: limpio(m.ObjectName?.value) || p.title.replace(/^File:|\.\w+$/g, ''), licencia: limpio(m.LicenseShortName?.value) };
    }).filter((f) => f && /\.(jpe?g|png|webp)$/i.test(new URL(f.url).pathname));
    if (!lista.length) throw new Error('Commons no devolvió fotos.');
    const valor = { fuente: 'commons', traidas: new Date().toISOString(), fotos: lista };
    guardar('fotos.json', valor);
    return fotosParaPantalla(valor);
  } catch (e) {
    if (cache && cache.fotos?.length) return fotosParaPantalla(cache);
    return { fuente: 'ninguna', fotos: [], error: e.message };
  }
}

async function fotoCommons(req, res, id) {
  const cache = leer('fotos.json', null);
  const foto = (cache?.fotos || []).find((f) => typeof f.url === 'string' && idFotoCommons(f.url) === id);
  if (!foto) return json(res, 404, { error: 'Foto no disponible.' });
  let url;
  try { url = new URL(foto.url); } catch { return json(res, 404, { error: 'Foto no válida.' }); }
  const ext = path.extname(url.pathname).toLowerCase();
  if (url.protocol !== 'https:' || !['thumb.wikimedia.org', 'upload.wikimedia.org'].includes(url.hostname) || !IMG.test(ext)) return json(res, 403, { error: 'Foto no permitida.' });
  const carpeta = path.join(dataDir, 'fotos-cache'), destino = path.join(carpeta, id + ext);
  if (fs.existsSync(destino)) return await enviarArchivo(req, res, destino);
  try {
    const respuesta = await fetch(url, { signal: AbortSignal.timeout(12000), redirect: 'error', headers: { 'User-Agent': 'Tezcatl/1.0 (pantalla personal)' } });
    if (!respuesta.ok || !/^image\/(jpeg|png|webp)(;|$)/i.test(respuesta.headers.get('content-type') || '')) throw new Error('Respuesta de imagen no válida.');
    const longitud = Number(respuesta.headers.get('content-length')) || 0;
    if (longitud > 10 * 1024 * 1024) throw new Error('Imagen demasiado grande.');
    const datos = Buffer.from(await respuesta.arrayBuffer());
    if (!datos.length || datos.length > 10 * 1024 * 1024) throw new Error('Imagen demasiado grande o vacía.');
    fs.mkdirSync(carpeta, { recursive: true });
    const temporal = destino + '.' + crypto.randomUUID() + '.tmp';
    try { fs.writeFileSync(temporal, datos); fs.renameSync(temporal, destino); } finally { try { fs.unlinkSync(temporal); } catch {} }
    return await enviarArchivo(req, res, destino);
  } catch { if (fs.existsSync(destino)) return await enviarArchivo(req, res, destino); return json(res, 503, { error: 'Esta foto aún no está disponible sin Internet.' }); }
}

// ---------------------------------------------------------------- códec de cada video (para avisar qué se ve sin transcodificar)
// El navegador de las pantallas reproduce H.264 en MP4/MOV tal cual. AV1, HEVC, VP9 y el contenedor MKV
// no se decodifican en el televisor; Nesfliz/Jellyfin los transcodificará. Mientras tanto, se marcan.
const codecsArchivo = 'codecs.json';
let codecs = leer(codecsArchivo, {});
const ffmpegVideos = () => (config.videos && config.videos.ffmpeg) || '';
function codecCompatible(codec, archivo) {
  if (/\.mkv$/i.test(archivo || '')) return false;
  return /^h\.?264$/i.test(codec || '') || /^avc/i.test(codec || '');
}
function probarCodec(video) {
  const ffmpeg = ffmpegVideos();
  return new Promise((ok) => {
    if (!ffmpeg || !fs.existsSync(ffmpeg)) return ok();
    execFile(ffmpeg, ['-hide_banner', '-i', video.archivo], { timeout: 25000, maxBuffer: 1024 * 1024, windowsHide: true }, (_err, _so, se) => {
      const codec = ((/Video:\s*([^\s(]+)/i.exec(se || '')) || [])[1] || '';
      codecs[video.id] = { codec, compatible: codecCompatible(codec, video.archivo), en: Date.now() };
      ok();
    });
  });
}
let sondeandoCodecs = false;
async function sondearCodecs() {
  if (sondeandoCodecs) return;
  const ffmpeg = ffmpegVideos();
  if (!ffmpeg || !fs.existsSync(ffmpeg)) return;
  sondeandoCodecs = true;
  try {
    const faltantes = (await listaVideos()).filter((v) => !codecs[v.id]);
    let hechas = 0;
    for (const v of faltantes) { await probarCodec(v); if (++hechas % 25 === 0) guardar(codecsArchivo, codecs); }
    if (hechas) guardar(codecsArchivo, codecs);
  } catch {} finally { sondeandoCodecs = false; }
}

// ---------------------------------------------------------------- videos propios con historial de vistos
const VID = /\.(mp4|m4v|webm|mkv|mov)$/i;
let videosCache = { t: 0, lista: [] };
async function discoVideos() {
  try { return !!config.carpetaVideos && (await fs.promises.stat(config.carpetaVideos)).isDirectory(); } catch { return false; }
}
// Métricas de reproducción (C3, aprobado el 8 dic 2026): minutos vistos por día, separados en música y video,
// y por pantalla. Solo suma avances normales entre dos avisos (cada ~15 s); los saltos con la barra no cuentan.
function anotarMetrica(video, antes, seg, pantalla) {
  const previo = antes && Date.now() - Date.parse(antes.en) < 5 * 60 * 1000 ? antes.segundos : null;
  const avance = previo == null ? Math.min(seg, 20) : seg - previo;
  if (!(avance > 0 && avance <= 90)) return;
  const dia = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });
  const tipo = video.grupo === 'musica' ? 'musica' : 'video';
  const metricas = leer('metricas-video.json', {});
  const d = metricas[dia] || (metricas[dia] = { musica: { segundos: 0, videos: [] }, video: { segundos: 0, videos: [] }, pantallas: {} });
  d[tipo].segundos = Math.round(d[tipo].segundos + avance);
  if (!d[tipo].videos.includes(video.id)) d[tipo].videos.push(video.id);
  if (pantalla) d.pantallas[pantalla] = Math.round((d.pantallas[pantalla] || 0) + avance);
  guardar('metricas-video.json', metricas);
}
function metricasVideo(dias) {
  const metricas = leer('metricas-video.json', {});
  return Object.keys(metricas).sort().slice(-dias).map((dia) => ({ dia, musica: { minutos: Math.round(metricas[dia].musica.segundos / 60), videos: metricas[dia].musica.videos.length },
    video: { minutos: Math.round(metricas[dia].video.segundos / 60), videos: metricas[dia].video.videos.length }, pantallas: metricas[dia].pantallas }));
}

async function listaVideos() {
  if (!config.carpetaVideos) return [];
  // Disco duro desconectado: lista vacía y sin caché, para que aparezca apenas se vuelva a conectar.
  if (!(await discoVideos())) { videosCache = { t: 0, lista: [] }; return []; }
  if (Date.now() - videosCache.t < 5 * 60_000) return videosCache.lista;
  const archivos = await listarCarpeta(config.carpetaVideos, VID, 5000);
  const lista = [];
  for (const archivo of archivos) {
    const rel = path.relative(config.carpetaVideos, archivo);
    // grupo: 'musica' (carpeta Musica, agrupada por artista = primera subcarpeta, aunque el video esté más adentro) u 'otros'.
    const partes = path.dirname(rel) === '.' ? [] : path.dirname(rel).split(/[\\/]+/).filter(Boolean);
    const musica = partes.length > 0 && /^m[uú]sica$/i.test(partes[0]);
    const id = crypto.createHash('sha1').update(rel).digest('hex').slice(0, 16);
    let agregado = 0; try { agregado = Math.round((await fs.promises.stat(archivo)).mtimeMs); } catch {}
    const conocido = codecs[id];
    // Copia para el TV hecha por la cola nocturna de Alfred (transcodificar.mjs, 9 dic 2026): misma ruta en
    // videos.carpetaTV, en MP4 H.264. Si existe, se sirve esa y el original queda intacto.
    const copiaTV = conocido && conocido.compatible === false && config.videos?.carpetaTV
      ? path.join(config.videos.carpetaTV, rel.replace(VID, '') + '.mp4') : '';
    if (copiaTV && await existe(copiaTV)) {
      lista.push({ id, archivo: copiaTV, agregado, titulo: path.basename(archivo).replace(VID, ''), carpeta: path.dirname(rel) === '.' ? '' : path.dirname(rel),
        grupo: musica ? 'musica' : 'otros', artista: musica ? partes[1] || 'Sin artista' : '', subcarpeta: (musica ? partes.slice(2) : partes).join(' › '),
        codec: 'h264', compatible: true, convertido: true });
    } else {
      lista.push({ id, archivo, agregado, titulo: path.basename(archivo).replace(VID, ''), carpeta: path.dirname(rel) === '.' ? '' : path.dirname(rel),
        grupo: musica ? 'musica' : 'otros', artista: musica ? partes[1] || 'Sin artista' : '', subcarpeta: (musica ? partes.slice(2) : partes).join(' › '),
        codec: (conocido || {}).codec || '', compatible: !conocido || conocido.compatible !== false });
    }
  }
  videosCache = { t: Date.now(), lista };
  return lista;
}
async function videosConVistos() {
  const vistos = leer('vistos.json', {});
  return (await listaVideos()).map(({ archivo, ...v }) => ({ ...v, visto: vistos[v.id] || null }));
}

// ---------------------------------------------------------------- SNES Manager (solo lectura)
let juegosCache = { t: 0, valor: null };
async function juegos() {
  if (Date.now() - juegosCache.t < 60_000 && juegosCache.valor) return juegosCache.valor;
  const r = await traerJson(config.snes + '/api/games', 10000);
  const lista = (Array.isArray(r) ? r : r.games || []).filter((g) => g.title && !g.duplicateOf).map((g) => ({
    id: g.id, titulo: g.title, consola: g.platform, formato: g.format, estado: g.status, nota: g.rating,
    portada: g.coverUrl || null,
    portadaAurora: g.auroraAssets?.thumb || null,
    // Para la estantería y el visor 3D (mismos datos que usa la Vitrina de SNES Manager).
    caja: g.caseType || null, colorCaja: g.caseColor || null,
    lomoAurora: g.auroraAssets?.spine || null, caratulaAurora: g.auroraAssets?.cover?.url || null,
    frenteAurora: g.auroraAssets?.front?.[0]?.url || null, fondoAurora: g.auroraAssets?.background?.[0]?.url || null,
    escaneos: Object.fromEntries(Object.entries(g.scans || {}).filter(([, v]) => v?.file).map(([k, v]) => [k, `/api/games/${encodeURIComponent(g.id)}/material-file?path=${encodeURIComponent(v.file)}&v=${encodeURIComponent(v.updatedAt || '')}`])),
    lomoTexto: g.printDesign?.spineText || null, jugando: !!g.playTimerStartedAt, ano: g.year || g.releaseYear || null,
    minutos: Math.round((g.playSessions || []).reduce((s, x) => s + (Number(x.minutes) || (x.end && x.start ? (Date.parse(x.end) - Date.parse(x.start)) / 60000 : 0)), 0))
  }));
  juegosCache = { t: Date.now(), valor: lista };
  return lista;
}

// ---------------------------------------------------------------- TV Samsung (Tizen): encender, apagar y cambiar de HDMI
// Encender: Wake-on-LAN (paquete mágico a la MAC). Teclas: WebSocket seguro en el puerto 8002 del TV.
// La primera vez el TV pregunta si permite «Tezcatl»; el token que entrega se guarda en data/samsung.json.
// Además de la difusión general se envía el paquete
// a la difusión de la subred del TV y directo a su IP, y a las dos MAC (cable y Wi‑Fi).
function despertar(macs) {
  return new Promise((ok, mal) => {
    const limpias = [].concat(macs).map((m) => String(m || '').replace(/[^0-9a-f]/gi, '')).filter((m) => m.length === 12);
    if (!limpias.length) return mal(new Error('Falta la MAC del TV en tezcatl.config.json (samsung.mac).'));
    const destinos = ['255.255.255.255'];
    if (config.samsung.ip) destinos.push(config.samsung.ip.replace(/\.\d+$/, '.255'), config.samsung.ip);
    const envios = [];
    for (const m of limpias) for (const d of destinos) for (const puerto of [9, 7]) envios.push([Buffer.concat([Buffer.alloc(6, 0xff), ...Array(16).fill(Buffer.from(m, 'hex'))]), puerto, d]);
    const s = dgram.createSocket('udp4');
    s.once('error', (e) => { s.close(); mal(e); });
    s.bind(() => {
      s.setBroadcast(true);
      let ronda = 0;
      const enviar = () => {
        let pend = envios.length;
        for (const [paq, puerto, d] of envios) s.send(paq, puerto, d, () => { if (--pend === 0) { if (++ronda < 3) setTimeout(enviar, 150); else { s.close(); ok(); } } });
      };
      enviar();
    });
  });
}
function marco(texto) {
  const datos = Buffer.from(texto);
  const mascara = crypto.randomBytes(4);
  const largo = datos.length;
  const cab = largo < 126 ? Buffer.from([0x81, 0x80 | largo]) : Buffer.from([0x81, 0x80 | 126, largo >> 8, largo & 255]);
  const enmascarado = Buffer.from(datos.map((b, i) => b ^ mascara[i % 4]));
  return Buffer.concat([cab, mascara, enmascarado]);
}
function teclaSamsung(tecla) {
  return new Promise((ok, mal) => {
    if (!config.samsung.ip) return mal(new Error('Falta la IP del TV en tezcatl.config.json (samsung.ip).'));
    const guardado = leer('samsung.json', {});
    const nombre = Buffer.from('Tezcatl').toString('base64');
    const ruta = `/api/v2/channels/samsung.remote.control?name=${nombre}` + (guardado.token ? `&token=${guardado.token}` : '');
    const clave = crypto.randomBytes(16).toString('base64');
    const s = tls.connect({ host: config.samsung.ip, port: 8002, rejectUnauthorized: false, timeout: 8000 }, () => {
      s.write(`GET ${ruta} HTTP/1.1\r\nHost: ${config.samsung.ip}:8002\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: ${clave}\r\nSec-WebSocket-Version: 13\r\n\r\n`);
    });
    let buf = Buffer.alloc(0), conectado = false, listo = false;
    const fin = (e) => { if (listo) return; listo = true; try { s.destroy(); } catch {} e ? mal(e) : ok(); };
    s.on('timeout', () => fin(new Error(conectado ? 'El TV no confirmó la conexión. Si apareció un aviso en el TV, acéptelo y vuelva a intentar.' : 'El TV no responde en la red (¿apagado del todo?).')));
    s.on('error', (e) => fin(new Error('No se pudo hablar con el TV: ' + e.message)));
    s.on('data', (d) => {
      buf = Buffer.concat([buf, d]);
      if (!conectado) {
        const i = buf.indexOf('\r\n\r\n');
        if (i < 0) return;
        if (!/^HTTP\/1\.1 101/.test(buf.slice(0, i).toString())) return fin(new Error('El TV rechazó la conexión.'));
        conectado = true; buf = buf.slice(i + 4);
      }
      while (buf.length >= 2) {
        let largo = buf[1] & 127, desde = 2;
        if (largo === 126) { if (buf.length < 4) return; largo = buf.readUInt16BE(2); desde = 4; }
        else if (largo === 127) { if (buf.length < 10) return; largo = Number(buf.readBigUInt64BE(2)); desde = 10; }
        if (buf.length < desde + largo) return;
        const msg = buf.slice(desde, desde + largo).toString(); buf = buf.slice(desde + largo);
        let m = {}; try { m = JSON.parse(msg); } catch {}
        if (m.event === 'ms.channel.connect') {
          if (m.data?.token) guardar('samsung.json', { token: m.data.token, desde: new Date().toISOString() });
          s.write(marco(JSON.stringify({ method: 'ms.remote.control', params: { Cmd: 'Click', DataOfCmd: tecla, Option: 'false', TypeOfRemote: 'SendRemoteKey' } })));
          setTimeout(() => fin(), 400);
        } else if (m.event === 'ms.channel.unauthorized') fin(new Error('El TV no autorizó a Tezcatl. En el TV: Configuración → General → Administrador de dispositivos externos → Lista de dispositivos.'));
      }
    });
  });
}

// ---------------------------------------------------------------- YouTube (módulo compartido, ver youtube.mjs)
const youtube = crearYoutube({ dataDir, cfg: config.youtube || {}, puerto: config.puerto, json, cuerpo, esLocal,
  avisar: (texto) => nuevoAviso({ tipo: 'recordatorio', texto, gesto: 'recuerda', pantallas: ['todas'], origen: 'YouTube' }) });

// ---------------------------------------------------------------- Videoteca tipo Netflix (módulo compartido, ver videoteca.mjs)
const letraCimarron = crearLetrasCimarron({ origen: config.cimarron });
const sesionVideo = crearSesionVideo({ videos: videosConVistos });
const videoteca = crearVideoteca({ dataDir, videos: videosConVistos, discoOk: discoVideos, json, cuerpo, cfg: config.videoteca || {} });
const nesfliz = crearNesfliz({ dataDir, json, cuerpo, cfg: config.nesfliz || {} });

// ---------------------------------------------------------------- enrutador
const paginas = new Map(PANTALLAS.map((p) => ['/' + p, `/${p}.html`]));
// Gimnasio tiene recursos propios y un canal de lectura con Ocelotl.
paginas.delete('/tvgym');
const gimnasio = crearGimnasio({ ajustes: config.gimnasio, cimarron: config.cimarron, dataDir, enPruebas, estatico, json });
paginas.set('/mando', '/habitacion/mando.html');
const mando = crearMando({ cuerpo, json });
async function api(req, res, ruta, url) {
  const m = req.method;
  if (ruta.startsWith('/t/api/habitacion/')) return mando(req, res, ruta.slice('/t/api/habitacion/'.length));
  if (await youtube.manejar(req, res, ruta, url)) return;
  if (await videoteca.manejar(req, res, ruta)) return;
  if (await nesfliz.manejar(req, res, ruta, url)) return;
  if (ruta === '/t/api/videoteca-sesion' && m === 'GET') return json(res, 200, sesionVideo.actual());
  if (ruta === '/t/api/videoteca-sesion' && m === 'POST') {
    try { return json(res, 200, await sesionVideo.aplicar(await cuerpo(req))); }
    catch (e) { return json(res, 400, { error: e.message }); }
  }
  if (ruta === '/t/api/cimarron/letra' && m === 'GET') {
    try { return json(res, 200, await letraCimarron(url.searchParams.get('id'), url.searchParams.get('clave'))); }
    catch { return json(res, 503, { error: 'No se pudo consultar la letra guardada.' }); }
  }
  if (ruta === '/t/api/nucleo' && m === 'GET') {
    const pantalla = url.searchParams.get('pantalla') || '';
    // Sin agenda, avisos ni consultas a Alfred durante el entrenamiento.
    if (pantalla === 'tvgym') return json(res, 200, { ahora: new Date().toISOString(), pantalla, avisos: [] });
    const parte = await parteDeAlfred();
    const p = parte.valor || {};
    // La habitación recibe avisos de Alfred sin el parte personal de Quipu ni los enlaces de la tablet.
    if (pantalla === 'tvhabitacion') return json(res, 200, {
      ahora: new Date().toISOString(), hoy: hoyBogota(), pantalla, avisos: avisosPara(pantalla),
      coleccionVideo: youtube.nombreColeccion(), alfred: { conectado: !parte.error, notas: [] }
    });
    return json(res, 200, {
      ahora: new Date().toISOString(), hoy: hoyBogota(), pantalla, bajoConsumoMinutos: config.bajoConsumoMinutos,
      avisos: avisosPara(pantalla), coleccionVideo: youtube.nombreColeccion(),
      alfred: { conectado: !parte.error, error: parte.error, notas: p.notas || [], agendaHoy: p.agenda?.agendaHoy || [], rutinas: p.agenda?.rutinas || [], luna: p.luna || null },
      enlaces: config.enlaces
    });
  }
  if (ruta === '/t/api/avisos' && m === 'GET') {
    if (!esLocal(req)) return json(res, 403, { error: 'Solo desde el PC.' });
    return json(res, 200, { avisos: avisos() });
  }
  if (ruta === '/t/api/avisos' && m === 'POST') {
    // Solo Alfred (desde el mismo PC) envía avisos a las pantallas.
    if (!esLocal(req)) return json(res, 403, { error: 'Solo Alfred, desde el PC, envía avisos.' });
    return json(res, 200, { ok: true, aviso: nuevoAviso(await cuerpo(req)) });
  }
  let r = /^\/t\/api\/avisos\/([\w-]{36})\/(visto|respuesta|cerrar)$/.exec(ruta);
  if (r && m === 'POST') {
    const b = await cuerpo(req);
    const lista = avisos();
    const a = lista.find((x) => x.id === r[1]);
    if (!a) return json(res, 404, { error: 'Ese aviso ya no existe.' });
    const pantalla = PANTALLAS.includes(b.pantalla) ? b.pantalla : 'desconocida';
    if (r[2] === 'visto') a.vistoEn[pantalla] = new Date().toISOString();
    if (r[2] === 'cerrar') a.cerrado = new Date().toISOString();
    if (r[2] === 'respuesta') {
      if (a.tipo !== 'solicitud' || !a.opciones.includes(b.respuesta)) return json(res, 400, { error: 'Respuesta no válida.' });
      a.respuesta = { valor: b.respuesta, pantalla, en: new Date().toISOString() };
    }
    guardarAvisos(lista);
    return json(res, 200, { ok: true });
  }
  if (ruta === '/t/api/tareas' && m === 'GET') return json(res, 200, resumenTareas());
  if (ruta === '/t/api/tareas/iniciar' && m === 'POST') {
    const b = await cuerpo(req);
    const tarea = String(b.tarea || '').trim().slice(0, 80);
    if (!tarea) return json(res, 400, { error: 'Falta la tarea.' });
    const t = tareas();
    if (t.sesiones.some((s) => !s.fin && s.tarea === tarea)) return json(res, 409, { error: 'Esa tarea ya está corriendo.' });
    // grupo: la tablet del comedor manda el grupo de Quipu de la rutina, para que se registre en ese grupo y no en «Aseo hogar».
    const grupo = String(b.grupo || '').trim().slice(0, 80);
    t.sesiones.push({ id: crypto.randomUUID(), tarea, inicio: new Date().toISOString(), pantalla: PANTALLAS.includes(b.pantalla) ? b.pantalla : '', ...(grupo ? { grupo } : {}) });
    guardar('tareas.json', t);
    return json(res, 200, resumenTareas());
  }
  r = /^\/t\/api\/tareas\/([\w-]{36})\/(terminar|descartar)$/.exec(ruta);
  if (r && m === 'POST') {
    const t = tareas();
    const s = t.sesiones.find((x) => x.id === r[1] && !x.fin);
    if (!s) return json(res, 404, { error: 'Esa tarea no está corriendo.' });
    if (r[2] === 'terminar') s.fin = new Date().toISOString(); else t.sesiones = t.sesiones.filter((x) => x !== s);
    guardar('tareas.json', t);
    return json(res, 200, { ...resumenTareas(), terminada: r[2] === 'terminar' ? { ...s, minutos: Math.max(1, Math.round((Date.parse(s.fin) - Date.parse(s.inicio)) / 60000)) } : null });
  }
  r = /^\/t\/api\/tareas\/([\w-]{36})\/quipu$/.exec(ruta);
  if (r && m === 'POST') {
    // Tras «Terminé» la pantalla pregunta si se registra en Quipu. Queda en cola hasta que Quipu tenga su entrada.
    const b = await cuerpo(req);
    const t = tareas();
    const s = t.sesiones.find((x) => x.id === r[1] && x.fin);
    if (!s) return json(res, 404, { error: 'Esa tarea no existe o no ha terminado.' });
    s.quipu = b.registrar ? 'pendiente' : 'no';
    guardar('tareas.json', t);
    const envio = b.registrar ? await enviarAQuipu() : null;
    return json(res, 200, { ...resumenTareas(), envio });
  }
  // Huevo tibio (aprobado por el usuario el 26-11-2026): al terminar el cronómetro de la cocina se avisa a
  // OnyxApp, que marca «huevo tibio» en la próxima comida que se registre. El Echo Show no alcanza 127.0.0.1, por eso pasa por aquí.
  if (ruta === '/t/api/onix/huevo' && m === 'POST') {
    const b = await cuerpo(req);
    try {
      const r = await fetch(config.onix.url + '/api/integrations/tezcatl/huevo', { method: 'POST', signal: AbortSignal.timeout(6000),
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ minutos: Number(b.minutos) || 0 }) });
      if (!r.ok) throw new Error('OnyxApp respondió ' + r.status);
      return json(res, 200, { ok: true });
    } catch (e) {
      return json(res, 502, { ok: false, error: 'OnyxApp no respondió: ' + e.message });
    }
  }
  // Comedor: Kuxtal (weed, agua, medicamentos) y Quipu (lo del día), pedidos por el usuario el 26-11-2026.
  if (ruta === '/t/api/despensa' && m === 'GET') {
    try { return json(res, 200, await traerJson(config.despensa.url + '/api/cocina', 6000)); }
    catch (e) { return json(res, 503, { ok: false, error: 'Despensa no responde: ' + e.message }); }
  }
  if (ruta === '/t/api/kuxtal' && m === 'GET') {
    try { return json(res, 200, await kuxtal.resumen()); } catch (e) { return json(res, 502, { error: 'Kuxtal no responde: ' + e.message }); }
  }
  r = /^\/t\/api\/kuxtal\/(weed-iniciar|weed-detener|weed-encendido|agua|medicamento)$/.exec(ruta);
  if (r && m === 'POST') {
    const b = await cuerpo(req);
    try { return json(res, 200, await kuxtal.accion(r[1], b)); } catch (e) { return json(res, 502, { error: e.message }); }
  }
  if (ruta === '/t/api/quipu/hoy' && m === 'GET') {
    try { return json(res, 200, await quipuHoy.hoy()); } catch (e) { return json(res, 502, { error: 'Quipu no responde: ' + e.message }); }
  }
  if (ruta === '/t/api/quipu/seguimiento' && m === 'POST') {
    const b = await cuerpo(req);
    if (typeof b.id !== 'string' || b.id.length > 300) return json(res, 400, { error: 'Actividad no válida.' });
    try { return json(res, 200, await quipuHoy.completarSeguimiento(b.id)); } catch (e) { return json(res, 502, { error: e.message }); }
  }
  if (ruta === '/t/api/quipu/comida' && m === 'POST') {
    const b = await cuerpo(req);
    if (typeof b.id !== 'string' || b.id.length > 300) return json(res, 400, { error: 'Actividad no válida.' });
    try {
      const hoy = await quipuHoy.hoy(), actividad = hoy.seguimiento.find((a) => a.id === b.id);
      if (!actividad || /^onix$/i.test(String(actividad.grupo || '').trim()) || !/desayun|almuerz|almorz|cenar|\bcena\b|comer|comida/i.test(actividad.titulo || '')) return json(res, 400, { error: 'La actividad de comida ya no está disponible.' });
      if (actividad.resultado) return json(res, 409, { error: 'Esta actividad ya fue registrada.' });
      const nota = await kuxtal.notaComida({ actividad: actividad.id, titulo: actividad.titulo, fecha: hoy.hoy });
      try { return json(res, 200, { ...(await quipuHoy.completarSeguimiento(actividad.id, { hora:nota.hora })), mensaje: 'Actividad registrada; nota pendiente guardada en Kuxtal.' }); }
      catch (e) { return json(res, 502, { error: 'La nota quedó guardada en Kuxtal, pero Quipu no confirmó la actividad: ' + e.message, notaGuardada: true }); }
    } catch (e) { return json(res, 502, { error: e.message || 'No se pudo registrar la comida.' }); }
  }
  r = /^\/t\/api\/quipu\/hecho\/([\w:-]{1,80})$/.exec(ruta);
  if (r && m === 'POST') {
    try { return json(res, 200, await quipuHoy.completar(r[1])); } catch (e) { return json(res, 502, { error: e.message }); }
  }
  if (ruta === '/t/api/fotos' && m === 'GET') return json(res, 200, await fotos());
  if (ruta === '/t/api/videos/metricas' && m === 'GET') return json(res, 200, { dias: metricasVideo(Math.min(366, Math.max(1, Number(url.searchParams.get('dias')) || 30))) });
  if (ruta === '/t/api/videos' && m === 'GET') return json(res, 200, { configurado: !!config.carpetaVideos, disponible: await discoVideos(), carpeta: config.carpetaVideos, videos: await videosConVistos() });
  r = /^\/t\/api\/videos\/([0-9a-f]{16})\/visto$/.exec(ruta);
  if (r && m === 'POST') {
    const b = await cuerpo(req);
    const videoVisto = (await listaVideos()).find((v) => v.id === r[1]);
    if (!videoVisto) return json(res, 404, { error: 'Video no encontrado.' });
    const vistos = leer('vistos.json', {});
    const seg = Math.max(0, Number(b.segundos) || 0), dur = Math.max(0, Number(b.duracion) || 0);
    anotarMetrica(videoVisto, vistos[r[1]], seg, PANTALLAS.includes(b.pantalla) ? b.pantalla : '');
    vistos[r[1]] = { segundos: Math.round(seg), duracion: Math.round(dur), terminado: dur > 0 && seg / dur > 0.92, en: new Date().toISOString(), pantalla: PANTALLAS.includes(b.pantalla) ? b.pantalla : '' };
    guardar('vistos.json', vistos);
    return json(res, 200, { ok: true });
  }
  if (ruta === '/t/api/juegos' && m === 'GET') {
    try { return json(res, 200, { juegos: await juegos(), snes: config.snesPantalla }); }
    catch (e) { return json(res, 503, { error: 'SNES Manager no responde.', detalle: e.message }); }
  }
  if (ruta === '/t/api/tv' && m === 'GET') {
    return json(res, 200, { configurado: !!(config.samsung.ip && config.samsung.mac), emparejado: !!leer('samsung.json', {}).token, entradas: Object.keys(config.samsung.entradas), consolas: config.samsung.consolas || {} });
  }
  r = /^\/t\/api\/tv\/(encender|apagar|entrada)$/.exec(ruta);
  if (r && m === 'POST') {
    const b = await cuerpo(req);
    try {
      if (r[1] === 'encender') await despertar([config.samsung.mac, config.samsung.macWifi]);
      else if (r[1] === 'apagar') await teclaSamsung('KEY_POWER');
      else {
        const tecla = config.samsung.entradas[b.entrada];
        if (!tecla) return json(res, 400, { error: 'Entrada no configurada.' });
        await teclaSamsung(tecla);
      }
      return json(res, 200, { ok: true });
    } catch (e) { return json(res, 502, { error: e.message }); }
  }
  return json(res, 404, { error: 'Ruta no encontrada.' });
}

const servidor = http.createServer(async (req, res) => {
  let url;
  try { url = new URL(req.url, 'http://localhost'); } catch { res.writeHead(400); return res.end(); }
  const ruta = url.pathname;
  try {
    if (ruta === '/salud') return json(res, 200, { app: 'Tezcatl', ok: true, pantallas: PANTALLAS });
    if (ruta === '/' || ruta === '/t' || ruta === '/t/') return estatico(res, '/index.html');
    if (ruta === '/tvgym' || ruta.startsWith('/tvgym/') || ruta === '/entrenamiento' || ruta.startsWith('/entrenamiento/')) {
      return await gimnasio(req, res, ruta);
    }
    if (paginas.has(ruta) || paginas.has(ruta.replace(/\/$/, ''))) return estatico(res, paginas.get(ruta.replace(/\/$/, '')));
    if (ruta.startsWith('/t/api/')) return await api(req, res, ruta, url);
    if (ruta.startsWith('/t/arcade/')) {
      if (!config.arcade || !path.isAbsolute(config.arcade)) return json(res, 503, { error: 'Arcade sin configurar.' });
      return await servirArcade(req, res, ruta.slice('/t/arcade/'.length), config.arcade);
    }
    const f = /^\/t\/foto\/(\d+)$/.exec(ruta);
    if (f) {
      const locales = config.fotos.carpetaLocal ? await listarCarpeta(config.fotos.carpetaLocal, IMG, 500) : [];
      return locales[f[1]] ? await enviarArchivo(req, res, locales[f[1]]) : json(res, 404, { error: 'Foto no encontrada.' });
    }
    const fc = /^\/t\/foto-commons\/([0-9a-f]{24})$/.exec(ruta);
    if (req.method === 'GET' && fc) return await fotoCommons(req, res, fc[1]);
    const v = /^\/t\/video\/([0-9a-f]{16})$/.exec(ruta);
    if (v) { const x = (await listaVideos()).find((y) => y.id === v[1]); return x ? await enviarArchivo(req, res, x.archivo) : json(res, 404, { error: 'Video no encontrado.' }); }
    // Imágenes de SNES Manager (portadas de Aurora, escaneos de la copia y portadas de IGDB por su proxy): solo lectura.
    if (req.method === 'GET' && (ruta.startsWith('/snes/api/aurora-assets/') || ruta === '/snes/api/image-proxy' || /^\/snes\/api\/games\/[^/]+\/material-file$/.test(ruta))) return puente(req, res, config.snes, url.pathname.slice(5) + url.search);
    if (ruta.startsWith('/t/nesfliz-jf/')) { nesfliz.proxyMedia(req, res, ruta); return; }
    if (ruta.startsWith('/t/')) return estatico(res, ruta.slice(2));
    return puente(req, res, config.cimarron);
  } catch (e) {
    if (!res.headersSent) json(res, 400, { error: e.message || 'Error' });
  }
});
servidor.keepAliveTimeout = 65000;

// Las pruebas importan el servidor sin abrir el puerto real (TEZCATL_PRUEBA=1).
if (!enPruebas) {
  servidor.listen(config.puerto, config.host, () => console.log(`Tezcatl escuchando en http://${config.host}:${config.puerto}/ (pantallas: ${PANTALLAS.join(', ')})`));
  setTimeout(sondearCodecs, 3000).unref();
  setInterval(sondearCodecs, 30 * 60_000).unref();
}
export { servidor, config, nuevoAviso, avisosPara, resumenTareas };
