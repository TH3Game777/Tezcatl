// Pruebas de la Videoteca: clasificación por carpetas, nombres limpios, favoritos, listas, miniaturas y TMDB de mentira.
// Usan una carpeta temporal; nunca tocan data/ real ni llaman a TMDB de verdad.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { clasificar, limpiarNombre, crearVideoteca } from '../App/videoteca.mjs';

test('clasificar: Música por artista (aunque el video esté más adentro) y Videoteca por categoría y título', () => {
  assert.deepEqual(clasificar({ id: 'a', carpeta: 'Música/Canserbero/Muerte' }), { grupo: 'musica', artista: 'Canserbero', subcarpeta: 'Muerte', clave: 'a:Canserbero' });
  assert.equal(clasificar({ id: 'a', carpeta: 'Musica' }).artista, 'Sin artista');
  const s = clasificar({ id: 'b', carpeta: 'Series\\Narcos\\Temporada 1' });
  assert.equal(s.grupo, 'otros'); assert.equal(s.categoria, 'Series'); assert.equal(s.coleccion, 'Narcos'); assert.equal(s.temporada, 'Temporada 1'); assert.equal(s.clave, 'c:Series/Narcos');
  // Un video suelto en la categoría es un título por sí solo.
  assert.equal(clasificar({ id: 'c1', carpeta: 'Películas' }).clave, 'v:c1');
  assert.equal(clasificar({ id: 'c2', carpeta: '' }).categoria, 'Sin categoría');
});

test('limpiarNombre quita puntos, año y etiquetas de calidad', () => {
  assert.deepEqual(limpiarNombre('La.Casa.De.Papel.(2017)'), { nombre: 'La Casa De Papel', anio: 2017 });
  assert.deepEqual(limpiarNombre('La estrategia del caracol 1993 1080p'), { nombre: 'La estrategia del caracol', anio: 1993 });
  assert.deepEqual(limpiarNombre('Narcos S01E02 720p WEB-DL'), { nombre: 'Narcos', anio: null });
});

function armar({ cfg = {}, traer } = {}) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tezcatl-vt-'));
  const lista = [
    { id: '0123456789abcdef', titulo: '01 Descenso', carpeta: 'Series/Narcos/Temporada 1' },
    { id: '1123456789abcdef', titulo: 'Relatos.salvajes.2014', carpeta: 'Películas' },
    { id: '2123456789abcdef', titulo: 'Persiana americana', carpeta: 'Musica/Soda Stereo' },
  ];
  const salida = [];
  const json = (res, codigo, cuerpo) => { res.codigo = codigo; res.cuerpo = cuerpo; };
  const vt = crearVideoteca({ dataDir, videos: () => lista, discoOk: () => true, json, cuerpo: async (req) => req.cuerpo, cfg, traer: traer || (async () => { throw new Error('sin red'); }) });
  const pedir = async (metodo, ruta, cuerpo, crudo) => {
    const req = crudo ? Object.assign(Readable.from([crudo]), { method: metodo }) : { method: metodo, cuerpo };
    const res = { writeHead() {}, end() {} };
    const manejada = await vt.manejar(req, res, '/t/api/videoteca/' + ruta);
    salida.push(res); return { manejada, ...res };
  };
  return { dataDir, vt, pedir };
}

test('catálogo: agrega campos de clasificación, nombre limpio y miniatura', async () => {
  const { pedir } = armar();
  const r = await pedir('GET', 'catalogo');
  assert.equal(r.codigo, 200); assert.equal(r.cuerpo.disponible, true); assert.equal(r.cuerpo.tmdb, false);
  const p = r.cuerpo.videos.find((v) => v.id === '1123456789abcdef');
  assert.equal(p.clave, 'v:1123456789abcdef'); assert.equal(p.nombreTitulo, 'Relatos salvajes'); assert.equal(p.anioTitulo, 2014); assert.equal(p.mini, false);
  assert.equal(r.cuerpo.videos.find((v) => v.grupo === 'musica').artista, 'Soda Stereo');
  assert.equal((await pedir('GET', 'otra-cosa')).manejada, false);
});

test('favoritos: agregar, quitar y rechazar claves raras', async () => {
  const { pedir } = armar();
  let r = await pedir('POST', 'favorito', { clave: 'c:Series/Narcos', si: true });
  assert.deepEqual(r.cuerpo.favoritos, ['c:Series/Narcos']);
  r = await pedir('POST', 'favorito', { clave: 'a:Soda Stereo', si: true });
  assert.deepEqual(r.cuerpo.favoritos, ['a:Soda Stereo', 'c:Series/Narcos']);
  r = await pedir('POST', 'favorito', { clave: 'c:Series/Narcos', si: false });
  assert.deepEqual(r.cuerpo.favoritos, ['a:Soda Stereo']);
  assert.equal((await pedir('POST', 'favorito', { clave: 'x:nada', si: true })).codigo, 400);
});

test('listas: crear con un elemento, agregar sin repetir, quitar, renombrar y borrar', async () => {
  const { pedir } = armar();
  let r = await pedir('POST', 'listas', { accion: 'crear', nombre: '  Para el almuerzo  ', clave: 'c:Series/Narcos' });
  const l = r.cuerpo.listas[0];
  assert.equal(l.nombre, 'Para el almuerzo'); assert.deepEqual(l.items, ['c:Series/Narcos']);
  await pedir('POST', 'listas', { accion: 'agregar', lista: l.id, clave: 'v:1123456789abcdef' });
  r = await pedir('POST', 'listas', { accion: 'agregar', lista: l.id, clave: 'v:1123456789abcdef' });
  assert.deepEqual(r.cuerpo.listas[0].items, ['c:Series/Narcos', 'v:1123456789abcdef']);
  r = await pedir('POST', 'listas', { accion: 'quitar', lista: l.id, clave: 'c:Series/Narcos' });
  assert.deepEqual(r.cuerpo.listas[0].items, ['v:1123456789abcdef']);
  r = await pedir('POST', 'listas', { accion: 'renombrar', lista: l.id, nombre: 'Noche' });
  assert.equal(r.cuerpo.listas[0].nombre, 'Noche');
  assert.equal((await pedir('POST', 'listas', { accion: 'crear', nombre: ' ' })).codigo, 400);
  assert.equal((await pedir('POST', 'listas', { accion: 'agregar', lista: 'nope', clave: 'v:1' })).codigo, 404);
  r = await pedir('POST', 'listas', { accion: 'borrar', lista: l.id });
  assert.deepEqual(r.cuerpo.listas, []);
});

test('miniaturas: guarda un JPEG del video, rechaza lo que no es JPEG y videos que no existen', async () => {
  const { pedir, dataDir } = armar();
  const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(800, 1)]);
  assert.equal((await pedir('POST', 'mini/0123456789abcdef', null, jpeg)).codigo, 200);
  assert.ok(fs.existsSync(path.join(dataDir, 'miniaturas', '0123456789abcdef.jpg')));
  assert.equal((await pedir('POST', 'mini/1123456789abcdef', null, Buffer.alloc(800, 1))).codigo, 400);
  assert.equal((await pedir('POST', 'mini/ffffffffffffffff', null, jpeg)).codigo, 404);
  const r = await pedir('GET', 'catalogo');
  assert.equal(r.cuerpo.videos.find((v) => v.id === '0123456789abcdef').mini, true);
});

test('TMDB: busca en segundo plano con el token, guarda la carátula y la devuelve en meta', async () => {
  const pedidos = [];
  const traer = async (url, op) => {
    pedidos.push({ url: String(url), auth: op.headers.Authorization });
    const tv = url.pathname.endsWith('/tv');
    const results = tv ? [{ id: 63351, name: 'Narcos', overview: 'La historia de Pablo Escobar.', first_air_date: '2015-08-28', vote_average: 8.15, poster_path: '/p.jpg', backdrop_path: '/f.jpg' }] : [];
    return { ok: true, json: async () => ({ results }) };
  };
  const { pedir, dataDir } = armar({ cfg: { tmdb: 'eyJprueba' }, traer });
  await pedir('GET', 'catalogo');
  // Espera a que termine la cola (dos títulos, con pausa entre ellos).
  for (let i = 0; i < 40 && !fs.existsSync(path.join(dataDir, 'tmdb.json')); i++) await new Promise((ok) => setTimeout(ok, 50));
  await new Promise((ok) => setTimeout(ok, 900));
  const r = await pedir('GET', 'catalogo');
  assert.equal(r.cuerpo.tmdb, true);
  const m = r.cuerpo.meta['c:Series/Narcos'];
  assert.equal(m.nombre, 'Narcos'); assert.equal(m.anio, 2015); assert.equal(m.nota, 8.2);
  assert.equal(m.fondo, 'https://image.tmdb.org/t/p/w1280/f.jpg');
  assert.ok(pedidos.every((p) => p.auth === 'Bearer eyJprueba' && !p.url.includes('api_key')));
  assert.ok(pedidos.some((p) => p.url.includes('/search/tv') && p.url.includes('query=Narcos')));
  // La música no se busca en TMDB.
  assert.ok(!pedidos.some((p) => p.url.includes('Soda')));
});
