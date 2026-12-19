// Pruebas de YouTube: historial propio, importador de Takeout (JSON, HTML y .zip) y la API con un Google de mentira.
// Nunca tocan data/ real ni Google de verdad.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import zlib from 'node:zlib';
process.env.TEZCATL_PRUEBA = '1';
const { crearYoutube } = await import('../App/youtube.mjs');
const { leerTakeout, fechaTakeout } = await import('../App/takeout.mjs');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tezcatl-yt-'));
const ID1 = 'aaaaaaaaaaa', ID2 = 'bbbbbbbbbbb', ID3 = 'ccccccccccc';
const CANAL = 'UC' + 'x'.repeat(22);

// ---- Takeout de mentira
const vistosJson = [
  { header: 'YouTube', title: 'Has visto Video uno', titleUrl: 'https://www.youtube.com/watch?v=' + ID1, subtitles: [{ name: 'Canal Uno', url: 'https://www.youtube.com/channel/' + CANAL }], time: '2026-10-01T15:00:00.000Z' },
  { header: 'YouTube', title: 'Has visto Video uno', titleUrl: 'https://www.youtube.com/watch?v=' + ID1, subtitles: [{ name: 'Canal Uno' }], time: '2026-10-03T15:00:00.000Z' },
  { header: 'YouTube Music', title: 'Has visto Canción', titleUrl: 'https://music.youtube.com/watch?v=' + ID2, time: '2026-10-02T15:00:00.000Z' },
  { header: 'YouTube', title: 'Has visto un video que se eliminó', time: '2026-10-02T15:00:00.000Z' }
];
const busqJson = [{ header: 'YouTube', title: 'Has buscado recetas de arepas', titleUrl: 'https://www.youtube.com/results?search_query=recetas', time: '2026-10-01T14:00:00.000Z' }];
const html = `<html><body><div class="outer-cell"><div class="content-cell mdl-cell mdl-cell--6-col mdl-typography--body-1">Has visto&nbsp;<a href="https://www.youtube.com/watch?v=${ID3}">Tutorial &amp; más</a><br><a href="https://www.youtube.com/channel/${CANAL}">Canal Tres</a><br>5 nov 2026, 9:15:03 p.m. COT<br></div><div class="content-cell mdl-cell mdl-cell--6-col mdl-typography--body-1 mdl-typography--text-right"></div></div></body></html>`;
const carpeta = path.join(tmp, 'Takeout', 'YouTube y YouTube Music', 'historial');
fs.mkdirSync(carpeta, { recursive: true });
fs.writeFileSync(path.join(carpeta, 'historial de reproducciones.json'), JSON.stringify(vistosJson));
fs.writeFileSync(path.join(carpeta, 'historial de búsquedas.json'), JSON.stringify(busqJson));

// .zip mínimo (deflate) para probar el lector
function crc32(b) { let c, t = crc32.t || (crc32.t = Array.from({ length: 256 }, (_, n) => { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; })); let x = 0xffffffff; for (const y of b) x = t[(x ^ y) & 0xff] ^ (x >>> 8); return (x ^ 0xffffffff) >>> 0; }
function zip(archivos) {
  const partes = [], dir = []; let pos = 0;
  for (const [nombre, contenido] of Object.entries(archivos)) {
    const datos = Buffer.from(contenido), comp = zlib.deflateRawSync(datos), n = Buffer.from(nombre), crc = crc32(datos);
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x800, 6); h.writeUInt16LE(8, 8); h.writeUInt32LE(crc, 14); h.writeUInt32LE(comp.length, 18); h.writeUInt32LE(datos.length, 22); h.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x800, 8); c.writeUInt16LE(8, 10); c.writeUInt32LE(crc, 16); c.writeUInt32LE(comp.length, 20); c.writeUInt32LE(datos.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(pos, 42);
    partes.push(h, n, comp); dir.push(c, n); pos += 30 + n.length + comp.length;
  }
  const d = Buffer.concat(dir), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(dir.length / 2, 8); e.writeUInt16LE(dir.length / 2, 10); e.writeUInt32LE(d.length, 12); e.writeUInt32LE(pos, 16);
  return Buffer.concat([...partes, d, e]);
}
const archivoZip = path.join(tmp, 'takeout-20261126T000000Z-001.zip');
// Nombres con guiones, como los entrega Takeout hoy.
const carpeta2 = path.join(tmp, 'Takeout2', 'YouTube y YouTube Music', 'historial');
fs.mkdirSync(carpeta2, { recursive: true });
fs.writeFileSync(path.join(carpeta2, 'historial-de-reproducciones.html'), html.replace('5 nov 2026, 9:15:03 p.m. COT', '5 nov 2026, 21:15:03 GMT-05:00'));
fs.writeFileSync(path.join(carpeta2, 'historial-de-búsqueda.html'), '<div class="content-cell mdl-cell mdl-cell--6-col mdl-typography--body-1">Buscaste\u00a0<a href="https://www.youtube.com/results?search_query=zeta">funcion zeta</a><br>24 nov 2026, 19:49:13 GMT-05:00<br></div>');
fs.writeFileSync(archivoZip, zip({ 'Takeout/YouTube y YouTube Music/historial/historial de reproducciones.html': html, 'Takeout/otra cosa.txt': 'x' }));

test('fechas de Takeout en español e inglés', () => {
  assert.equal(fechaTakeout('5 nov 2026, 9:15:03 p.m. COT'), '2026-11-06T02:15:03.000Z');
  assert.equal(fechaTakeout('26 sept 2026, 12:05:00 a. m. COT'), '2026-09-26T05:05:00.000Z');
  assert.equal(fechaTakeout('Nov 5, 2026, 9:15:03 PM EST'), '2026-11-06T02:15:03.000Z');
  assert.equal(fechaTakeout('5 nov 2026, 21:15:03 COT'), '2026-11-06T02:15:03.000Z');
  assert.equal(fechaTakeout('26 nov 2026, 16:32:49 GMT-05:00'), '2026-11-26T21:32:49.000Z');
  assert.equal(fechaTakeout('2 abr 2026, 7:05:00 GMT+01:00'), '2026-04-02T06:05:00.000Z');
});

test('lee Takeout en carpeta (JSON) y en .zip (HTML)', () => {
  const a = leerTakeout(path.join(tmp, 'Takeout'));
  assert.equal(a.vistos.length, 3);
  assert.equal(a.vistos[0].titulo, 'Video uno');
  assert.equal(a.vistos[0].canalId, CANAL);
  assert.ok(a.vistos.find((v) => v.id === ID2).musica);
  assert.deepEqual(a.busquedas.map((b) => b.texto), ['recetas de arepas']);
  const z = leerTakeout(archivoZip);
  assert.equal(z.vistos.length, 1);
  assert.equal(z.vistos[0].titulo, 'Tutorial & más');
  assert.equal(z.vistos[0].canal, 'Canal Tres');
  const g = leerTakeout(path.join(tmp, 'Takeout2'));
  assert.equal(g.vistos.length, 1);
  assert.equal(g.vistos[0].en, '2026-11-06T02:15:03.000Z');
  assert.deepEqual(g.busquedas.map((b) => b.texto), ['funcion zeta']);
});

// ---- Google de mentira
let llamadas = [];
const traer = async (url, init = {}) => {
  const u = new URL(url); llamadas.push(u.pathname + u.search);
  const r = (v, c = 200) => new Response(typeof v === 'string' ? v : JSON.stringify(v), { status: c });
  if (u.host === 'oauth2.googleapis.com') return r({ access_token: 'acc', expires_in: 3600, refresh_token: 'ref' });
  if (u.pathname.endsWith('/feeds/videos.xml')) return r(`<feed><entry><yt:videoId>${ID1}</yt:videoId><title>Video uno</title><published>2026-11-20T00:00:00Z</published></entry><entry><yt:videoId>${ID3}</yt:videoId><title>Corto</title><published>2026-11-21T00:00:00Z</published></entry></feed>`);
  assert.equal(init.headers?.Authorization, 'Bearer acc');
  const p = u.pathname.split('/').pop();
  if (p === 'search') return r({ items: [{ id: { videoId: ID1 } }, { id: { videoId: ID2 } }], nextPageToken: 'P2' });
  if (p === 'videos' && u.searchParams.get('myRating')) return r({ items: [{ id: ID2 }] });
  if (p === 'videos') return r({ items: u.searchParams.get('id').split(',').map((id) => ({ id, snippet: { title: 'T ' + id, channelTitle: 'C', channelId: CANAL, publishedAt: '2026-11-01T00:00:00Z', liveBroadcastContent: 'none' }, contentDetails: { duration: id === ID3 ? 'PT59S' : 'PT1H2M3S' }, status: { embeddable: id !== ID2 } })) });
  if (p === 'subscriptions') return r({ items: [{ snippet: { title: 'Canal Uno', resourceId: { channelId: CANAL }, thumbnails: {} } }] });
  if (p === 'playlists') return r({ items: [{ id: 'PLabcdefghij', snippet: { title: 'Cocina', thumbnails: {} }, contentDetails: { itemCount: 3 } }] });
  if (p === 'playlistItems') return r({ items: [{ contentDetails: { videoId: ID1 } }] });
  return r({ error: { message: 'no' } }, 404);
};

let ahora = Date.parse('2026-11-26T20:00:00Z');
const cfg = { clienteId: 'cid', clienteSecreto: 'sec' };
fs.writeFileSync(path.join(tmp, 'youtube-token.json'), JSON.stringify({ refresh_token: 'ref' }));
const json = (res, c, v) => { res.writeHead(c, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(v)); };
const cuerpo = (req) => new Promise((ok) => { let t = ''; req.on('data', (c) => (t += c)); req.on('end', () => ok(t ? JSON.parse(t) : {})); });
const yt = crearYoutube({ dataDir: tmp, cfg, json, cuerpo, esLocal: () => true, ahora: () => ahora, traer });
const srv = http.createServer(async (req, res) => { const url = new URL(req.url, 'http://x'); if (!(await yt.manejar(req, res, url.pathname, url))) { res.writeHead(404); res.end(); } });
await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
const base = `http://127.0.0.1:${srv.address().port}/t/api/youtube/`;
const get = async (r) => (await fetch(base + r)).json();
const post = async (r, b) => { const x = await fetch(base + r, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }); return { status: x.status, j: await x.json() }; };
after(() => { srv.close(); yt.cerrar(); });

test('estado, búsqueda con embebible y duración', async () => {
  const e = await get('estado');
  assert.equal(e.conectado, true);
  const b = await get('buscar?q=arepas');
  assert.equal(b.videos.length, 2);
  assert.equal(b.videos[0].duracion, 3723);
  assert.equal(b.videos[1].embebible, false);
  assert.equal(b.siguiente, 'P2');
  const antes = llamadas.length; await get('buscar?q=arepas');
  assert.equal(llamadas.length, antes, 'la segunda búsqueda sale de la caché');
});

test('suscripciones, canal, listas, me gusta y novedades sin cortos', async () => {
  assert.equal((await get('suscripciones')).canales[0].id, CANAL);
  await get('canal/' + CANAL);
  assert.ok(llamadas.some((l) => l.includes('playlistId=UU' + 'x'.repeat(22))));
  const l = await get('listas');
  assert.deepEqual(l.listas.map((x) => x.id), ['megusta', 'vertarde', 'PLabcdefghij']);
  assert.equal((await get('lista/megusta')).videos[0].id, ID2);
  const n = await get('novedades');
  assert.deepEqual(n.videos.map((v) => v.id), [ID1]);
});

function prepararNovedades(t, traer, reloj = () => ahora) {
  const dataDir = fs.mkdtempSync(path.join(tmp, 'novedades-'));
  fs.writeFileSync(path.join(dataDir, 'youtube-token.json'), JSON.stringify({ refresh_token: 'ref', access_token: 'acc', expira: Number.MAX_SAFE_INTEGER }));
  const y = crearYoutube({ dataDir, cfg, ahora: reloj, traer, json: (res, codigo, valor) => Object.assign(res, { codigo, valor }) });
  t.after(() => y.cerrar());
  return async () => {
    const url = new URL('http://localhost/t/api/youtube/novedades');
    const res = {};
    await y.manejar({ method: 'GET' }, res, url.pathname, url);
    assert.equal(res.codigo, 200);
    return res.valor;
  };
}

const respuestaCanales = (canales) => Response.json({ items: canales.map((channelId) => ({ snippet: { resourceId: { channelId } } })) });
const respuestaRss = (ids, indice) => new Response('<feed>' + ids.map((id) => {
  const fecha = new Date(Date.UTC(2026, 10, 24) - indice(id) * 60_000).toISOString();
  return `<entry><yt:videoId>${id}</yt:videoId><published>${fecha}</published></entry>`;
}).join('') + '</feed>');
const datosVideo = (id, duration) => ({ id, contentDetails: { duration }, snippet: { title: id } });

test('novedades llena 40 lugares después de descartar cortos, duplicados y privados', async (t) => {
  const canales = 'ABCDEFG'.split('').map((letra) => 'UC' + letra.repeat(22));
  const ids = Array.from({ length: 104 }, (_, i) => 'v' + String(i).padStart(10, '0'));
  let consultasRss = 0;
  let consultasVideos = 0;
  const novedades = prepararNovedades(t, async (url) => {
    const u = new URL(url);
    if (u.pathname.endsWith('/subscriptions')) return respuestaCanales(canales);
    if (u.pathname.endsWith('/feeds/videos.xml')) {
      consultasRss++;
      const i = canales.indexOf(u.searchParams.get('channel_id'));
      const seleccion = ids.slice(i * 15, (i + 1) * 15);
      if (i === 6) seleccion.push(ids[61]);
      return respuestaRss(seleccion, (id) => ids.indexOf(id));
    }
    assert.ok(u.pathname.endsWith('/videos'));
    consultasVideos++;
    const lote = u.searchParams.get('id').split(',');
    assert.ok(lote.length <= 50);
    return Response.json({ items: lote.filter((id) => id !== ids[60]).map((id) => datosVideo(id, ids.indexOf(id) < 60 ? 'PT3M' : 'PT4M')) });
  });

  const [primera, simultanea] = await Promise.all([novedades(), novedades()]);
  assert.deepEqual(primera.videos.map(({ id }) => id), ids.slice(61, 101));
  assert.equal(primera.parcial, false);
  assert.deepEqual(simultanea, primera);
  assert.deepEqual(await novedades(), primera);
  assert.equal(consultasRss, canales.length);
  assert.equal(consultasVideos, 3);
});

test('novedades avisa de fallos sin caché, reintenta y conserva el último RSS válido', async (t) => {
  const canales = ['UC' + 'a'.repeat(22), 'UC' + 'b'.repeat(22), 'UC' + 'c'.repeat(22)];
  const consultasRss = [0, 0, 0];
  let reloj = ahora;
  let fase = 0;
  const novedades = prepararNovedades(t, async (url) => {
    const u = new URL(url);
    if (u.pathname.endsWith('/subscriptions')) return respuestaCanales(canales);
    if (u.pathname.endsWith('/feeds/videos.xml')) {
      const i = canales.indexOf(u.searchParams.get('channel_id'));
      consultasRss[i]++;
      if (i === 2) return new Response('No encontrado', { status: 404 });
      if (i === 1 && fase === 0) return new Response('Límite temporal', { status: 429 });
      if (i === 0 && fase === 2) return new Response('Caído', { status: 503 });
      return respuestaRss([i === 1 ? ID2 : fase === 3 ? ID3 : ID1], () => i);
    }
    assert.ok(u.pathname.endsWith('/videos'));
    return Response.json({ items: u.searchParams.get('id').split(',').map((id) => datosVideo(id, 'PT4M')) });
  }, () => reloj);

  const primera = await novedades();
  assert.equal(primera.parcial, true);
  assert.equal(primera.canalesConError, 1);
  assert.deepEqual(primera.videos.map(({ id }) => id), [ID1]);

  fase = 1;
  const recuperada = await novedades();
  assert.equal(recuperada.parcial, false);
  assert.deepEqual(recuperada.videos.map(({ id }) => id), [ID1, ID2]);
  assert.deepEqual(consultasRss, [1, 2, 1]);

  fase = 2;
  reloj += 31 * 60_000;
  assert.deepEqual(await novedades(), recuperada);

  fase = 3;
  const actualizada = await novedades();
  assert.deepEqual(actualizada.videos.map(({ id }) => id), [ID3, ID2]);
  assert.deepEqual(consultasRss, [3, 3, 2]);
});

test('historial propio: vistas, progreso y sin-embed', async () => {
  let r = await post('visto', { id: ID1, titulo: 'Video uno', canal: 'Canal Uno', segundos: 10, duracion: 100, pantalla: 'sala' });
  assert.equal(r.j.video.veces, 1);
  ahora += 60_000;
  r = await post('visto', { id: ID1, segundos: 95, duracion: 100 });
  assert.equal(r.j.video.veces, 1, 'dentro de media hora es la misma vista');
  assert.equal(r.j.video.terminado, true);
  ahora += 3600_000;
  r = await post('visto', { id: ID1, segundos: 5 });
  assert.equal(r.j.video.veces, 2);
  await post('visto', { id: ID2, embebible: false, sinVista: true });
  const h = await get('historial');
  assert.deepEqual(h.videos.map((v) => v.id), [ID1], 'marcar sin-embed no cuenta como visto');
  assert.equal((await post('visto', { id: 'malo' })).status, 400);
  const b = await get('buscar?q=x');
  assert.equal(b.videos[0].progreso.segundos, 5);
});

test('importa Takeout sin duplicar y se puede repetir', async () => {
  let r = await post('takeout', { ruta: path.join(tmp, 'Takeout') });
  assert.equal(r.status, 200);
  assert.equal(r.j.vistasNuevas, 3);
  assert.equal(r.j.busquedasNuevas, 1);
  r = await post('takeout', { ruta: path.join(tmp, 'Takeout') });
  assert.equal(r.j.vistasNuevas, 0, 'importar dos veces no duplica');
  r = await post('takeout', { ruta: archivoZip });
  assert.equal(r.j.videosNuevos, 1);
  const h = await get('historial');
  assert.deepEqual(h.videos.map((v) => v.id), [ID1, ID3], 'la música queda fuera salvo que se pida');
  assert.equal(h.videos[0].veces, 4);
  assert.equal((await get('historial?musica=1')).total, 3);
  assert.equal((await get('historial?q=tutorial')).total, 1);
  yt.guardarYa();
  const guardado = JSON.parse(fs.readFileSync(path.join(tmp, 'youtube-historial.json'), 'utf8'));
  assert.equal(Object.keys(guardado.videos).length, 3);
});

test('carpeta de Takeout revisada sola y conectar solo desde el PC', async () => {
  const dir = path.join(tmp, 'descargas'); fs.mkdirSync(dir);
  fs.copyFileSync(archivoZip, path.join(dir, 'takeout-1.zip'));
  const y2 = crearYoutube({ dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'tezcatl-yt2-')), cfg: { takeout: dir }, json, cuerpo, esLocal: () => false, traer });
  assert.equal(y2.revisarCarpeta()[0].vistasNuevas, 1);
  assert.equal(y2.revisarCarpeta().length, 0, 'no repite un archivo ya importado');
  y2.cerrar();
});

test('permiso vencido (app en prueba): avisa una vez, lo marca y se reconecta', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tezcatl-yt3-'));
  fs.writeFileSync(path.join(dir, 'google-cliente.json'), JSON.stringify({ installed: { client_id: 'cid', client_secret: 'sec' } }));
  fs.writeFileSync(path.join(dir, 'youtube-token.json'), JSON.stringify({ refresh_token: 'viejo', desde: '2026-11-20T00:00:00.000Z' }));
  let reloj = Date.parse('2026-11-26T20:00:00Z');
  const avisos = [];
  let renovar = 'invalid_grant';
  const traer2 = async (url, init) => {
    if (String(url).startsWith('https://oauth2.googleapis.com/')) {
      if (renovar) return new Response(JSON.stringify({ error: renovar }), { status: 400 });
      return new Response(JSON.stringify({ access_token: 'acc', expires_in: 3600, refresh_token: 'nuevo' }), { status: 200 });
    }
    return traer(url, init);
  };
  const y = crearYoutube({ dataDir: dir, cfg: {}, json, cuerpo, esLocal: () => true, avisar: (t) => avisos.push(t), ahora: () => reloj, traer: traer2 });
  const s = http.createServer(async (req, res) => { const url = new URL(req.url, 'http://x'); await y.manejar(req, res, url.pathname, url); });
  await new Promise((ok) => s.listen(0, '127.0.0.1', ok));
  const b = `http://127.0.0.1:${s.address().port}/t/api/youtube/`;
  let e = await (await fetch(b + 'estado')).json();
  assert.equal(e.configurado, true, 'lee data/google-cliente.json');
  assert.equal(e.porVencer, true, 'a menos de un día de los 7');
  let r = await fetch(b + 'suscripciones');
  assert.equal(r.status, 401);
  assert.equal((await r.json()).vencido, true);
  await fetch(b + 'listas');
  assert.equal(avisos.length, 1, 'Alfred avisa una sola vez');
  e = await (await fetch(b + 'estado')).json();
  assert.equal(e.vencido, true); assert.equal(e.conectado, false);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'youtube-token.json'), 'utf8')).vencido, true);
  // Reconectar desde el PC
  renovar = null;
  const ir = await fetch(b + 'conectar', { redirect: 'manual', headers: { host: '127.0.0.1:4195' } });
  const state = new URL(ir.headers.get('location')).searchParams.get('state');
  const fin = await fetch(b + 'oauth?code=abc&state=' + state);
  assert.equal(fin.status, 200);
  e = await (await fetch(b + 'estado')).json();
  assert.equal(e.conectado, true); assert.equal(e.vencido, undefined); assert.equal(e.porVencer, false);
  assert.equal((await fetch(b + 'suscripciones')).status, 200);
  s.close(); y.cerrar();
});

test('administración: pestañas por pantalla, bloqueos, safeSearch y «Ver más tarde»', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tezcatl-yt4-'));
  fs.writeFileSync(path.join(dir, 'youtube-token.json'), JSON.stringify({ refresh_token: 'ref', access_token: 'acc', expira: Number.MAX_SAFE_INTEGER }));
  const llamadas = [];
  const traerA = async (url) => {
    const u = new URL(url); llamadas.push(u.pathname + '?' + u.searchParams.toString());
    const r = (v, c = 200) => new Response(JSON.stringify(v), { status: c });
    if (u.host === 'oauth2.googleapis.com') return r({ access_token: 'acc', expires_in: 3600 });
    const p = u.pathname.split('/').pop();
    if (p === 'search') return r({ items: [{ id: { videoId: ID1 } }, { id: { videoId: ID2 } }] });
    if (p === 'videos') return r({ items: u.searchParams.get('id').split(',').map((id) => ({ id, snippet: { title: 'T ' + id, channelTitle: 'C', channelId: CANAL, publishedAt: '2026-11-01T00:00:00Z', liveBroadcastContent: 'none' }, contentDetails: { duration: 'PT1H' }, status: { embeddable: id !== ID2 } })) });
    if (p === 'playlists') return r({ items: [] });
    if (p === 'playlistItems') return r({ items: [{ contentDetails: { videoId: ID1 } }] });
    return r({ error: { message: 'no' } }, 404);
  };
  const y = crearYoutube({ dataDir: dir, cfg, json, cuerpo, esLocal: () => true, traer: traerA });
  t.after(() => y.cerrar());
  const srv = http.createServer(async (req, res) => { const url = new URL(req.url, 'http://x'); await y.manejar(req, res, url.pathname, url); });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  t.after(() => srv.close());
  const b = `http://127.0.0.1:${srv.address().port}/t/api/youtube/`;
  const post = async (ruta, body) => { const x = await fetch(b + ruta, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); return { status: x.status, j: await x.json() }; };

  assert.equal((await (await fetch(b + 'estado?pantalla=cocina')).json()).ajustes.pestanas.buscar, true);
  const r = await post('admin', { safeSearch: 'strict', region: 'MX', idioma: 'es-MX', ocultarNoEmbebible: true, pestanas: { buscar: false }, pestanasPantalla: { cocina: { buscar: true } }, bloqueados: { canales: [CANAL], palabras: ['prohibida'] } });
  assert.equal(r.status, 200);

  assert.equal((await (await fetch(b + 'estado?pantalla=cocina')).json()).ajustes.pestanas.buscar, true, 'la pantalla cocina re-habilita buscar');
  assert.equal((await (await fetch(b + 'estado?pantalla=comedor')).json()).ajustes.pestanas.buscar, false, 'el resto hereda buscar apagado');

  const busq = await (await fetch(b + 'buscar?q=x')).json();
  const sl = llamadas.find((l) => l.startsWith('/youtube/v3/search'));
  assert.ok(sl && sl.includes('safeSearch=strict') && sl.includes('regionCode=MX') && sl.includes('relevanceLanguage=es-mx'), 'la búsqueda usa safeSearch, región e idioma');
  assert.equal(busq.videos.length, 0, 'el canal bloqueado se filtra');

  await (await fetch(b + 'lista/vertarde')).json();
  assert.ok(llamadas.some((l) => l.includes('playlistId=WL')), 'Ver más tarde consulta la lista especial WL');
});

test('novedades respeta la duración mínima configurada', async (t) => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tezcatl-yt5-'));
  fs.writeFileSync(path.join(dataDir, 'youtube-token.json'), JSON.stringify({ refresh_token: 'ref', access_token: 'acc', expira: Number.MAX_SAFE_INTEGER }));
  fs.writeFileSync(path.join(dataDir, 'youtube-admin.json'), JSON.stringify({ novedadesMinimo: 240 }));
  const canal = 'UC' + 'y'.repeat(22);
  const ids = ['aaaaaaaaaaa', 'bbbbbbbbbbb'];
  const y = crearYoutube({ dataDir, cfg, json: (res, codigo, valor) => Object.assign(res, { codigo, valor }), cuerpo, esLocal: () => true, traer: async (url) => {
    const u = new URL(url);
    if (u.pathname.endsWith('/subscriptions')) return Response.json({ items: [{ snippet: { resourceId: { channelId: canal } } }] });
    if (u.pathname.endsWith('/feeds/videos.xml')) return new Response('<feed>' + ids.map((id) => `<entry><yt:videoId>${id}</yt:videoId><published>2026-11-20T00:00:00Z</published></entry>`).join('') + '</feed>');
    return Response.json({ items: u.searchParams.get('id').split(',').map((id) => ({ id, contentDetails: { duration: id === ids[0] ? 'PT3M' : 'PT5M' }, snippet: { title: id, channelId: canal } })) });
  } });
  t.after(() => y.cerrar());
  const url = new URL('http://localhost/t/api/youtube/novedades');
  const res = {};
  await y.manejar({ method: 'GET' }, res, url.pathname, url);
  assert.equal(res.codigo, 200);
  assert.deepEqual(res.valor.videos.map((v) => v.id), [ids[1]], 'con mínimo 240 s, el video de 3 min queda fuera');
});
