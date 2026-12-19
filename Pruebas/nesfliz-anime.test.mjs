// Pruebas del siguiente episodio en el anime que Nesfliz agrupa por su cuenta (17-12-2026).
// Sin Jellyfin real: un servidor falso en 127.0.0.1 responde como Jellyfin.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { crearNesfliz, animeDe } from '../App/nesfliz.mjs';

const T = 10_000;
const DUR = 1_440_000;
const N1 = 'ejemplo001', N2 = 'ejemplo002', N3 = 'ejemplo003', D1 = 'ejemplo004';
const seriesAnime = [
  { nombre: 'Serie Azul', temporadas: [{ nombre: 'Uno', ids: [N1,N2,N3] }] },
  { nombre: 'Serie Verde', temporadas: [{ nombre: 'Uno', ids: [D1] }] }
];

test('animeDe: ubica el video y recorre todas las temporadas en orden', () => {
  const series = [{ nombre: 'Prueba Ñandú', temporadas: [{ nombre: 'A', ids: ['a1', 'a2'] }, { nombre: 'B', ids: ['b1'] }] }];
  const r = animeDe('a2', series);
  assert.equal(r.slug, 'prueba-nandu');
  assert.deepEqual(r.lista, ['a1', 'a2', 'b1']);
  assert.equal(r.lista[r.i + 1], 'b1'); // cruza de «temporada»
  assert.equal(animeDe('zz', series), null);
  assert.equal(animeDe(N2, seriesAnime).serie.nombre, 'Serie Azul');
});

function jellyfinFalso({ tipo = 'Episode', faltan = [], capitulos = [], segmentos = {}, conSerie = false } = {}) {
  const nombres = { [N1]: 'Azul 1', [N2]: 'Azul 2', [N3]: 'Azul 3', [D1]: 'Verde 1' };
  const item = (id) => (nombres[id] && !faltan.includes(id) ? {
    Id: id, Name: nombres[id], Type: tipo, RunTimeTicks: DUR * T, Chapters: capitulos,
    ...(conSerie ? { SeriesId: 's9', SeasonId: 't9' } : {})
  } : null);
  const srv = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    const enviar = (code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
    if (!/MediaBrowser Token="clave"/.test(req.headers.authorization || '')) return enviar(401, {});
    if (u.pathname.startsWith('/MediaSegments/')) {
      const id = decodeURIComponent(u.pathname.split('/')[2]);
      return enviar(200, { Items: segmentos[id] || [] });
    }
    if (u.pathname === '/Items' && u.searchParams.get('Ids')) {
      return enviar(200, { Items: u.searchParams.get('Ids').split(',').map(item).filter(Boolean) });
    }
    if (u.pathname === '/Items' && u.searchParams.get('parentId') === 's9') return enviar(200, { Items: [] });
    if (/^\/Items\/[^/]+\/PlaybackInfo$/.test(u.pathname)) {
      return enviar(200, { PlaySessionId: 'p', MediaSources: [{ Id: 'ms', SupportsDirectPlay: true, Container: 'mp4', MediaStreams: [{ Type: 'Video', Codec: 'h264', Width: 1920, Height: 1080 }] }] });
    }
    enviar(404, {});
  });
  return new Promise((ok) => srv.listen(0, '127.0.0.1', () => ok({ srv, url: 'http://127.0.0.1:' + srv.address().port })));
}

async function meta(jfUrl, itemId) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nesfliz-anime-'));
  let salida = null;
  const nf = crearNesfliz({ dataDir, json: (res, code, obj) => { salida = { code, obj }; return true; }, cuerpo: async () => ({}), cfg: { seriesAnime, url: jfUrl, token: 'clave', usuarioId: 'u1' } });
  const url = new URL('http://x/t/api/nesfliz/play?itemId=' + itemId + '&pantalla=sala');
  await nf.manejar({ method: 'GET', headers: {} }, {}, url.pathname, url);
  assert.equal(salida.code, 200);
  return salida.obj.meta;
}

for (const tipo of ['Episode', 'Video']) {
  test('anime (' + tipo + '): ofrece el siguiente video del grupo con el nombre de la serie', async () => {
    const { srv, url } = await jellyfinFalso({ tipo });
    try {
      const m = await meta(url, N1);
      assert.equal(m.siguienteId, N2);
      assert.equal(m.siguienteNombre, 'Azul 2');
      assert.equal(m.serieId, 'anime:serie-azul');
      assert.equal(m.serieNombre, 'Serie Azul');
      assert.equal(m.siguienteTemporada, null);
      assert.ok(m.creditosMs > 0, 'tiene punto de créditos para mostrar la tarjeta');
    } finally { srv.close(); }
  });

  test('anime (' + tipo + '): el botón de saltar intro sale con un capítulo «Opening»', async () => {
    const capitulos = [{ Name: 'Opening', StartPositionTicks: 0 }, { Name: 'Parte A', StartPositionTicks: 90_000 * T }];
    const { srv, url } = await jellyfinFalso({ tipo, capitulos });
    try {
      const m = await meta(url, N2);
      assert.deepEqual(m.saltos, [{ tipo: 'intro', inicioMs: 0, finMs: 90_000 }]);
    } finally { srv.close(); }
  });
}

test('anime: con un plugin de marcas (segmentos) la intro y los créditos salen de ahí', async () => {
  const { srv, url } = await jellyfinFalso({ tipo: 'Video', segmentos: {
    [N1]: [{ Type: 'Intro', StartTicks: 20_000 * T, EndTicks: 110_000 * T }, { Type: 'Outro', StartTicks: 1_360_000 * T, EndTicks: DUR * T }]
  } });
  try {
    const m = await meta(url, N1);
    assert.deepEqual(m.saltos, [{ tipo: 'intro', inicioMs: 20_000, finMs: 110_000 }]);
    assert.equal(m.creditosMs, 1_360_000);
    assert.equal(m.creditosFuente, 'segmento');
  } finally { srv.close(); }
});

test('anime: sin capítulos ni plugin no hay botón de intro y los créditos son estimados', async () => {
  const { srv, url } = await jellyfinFalso({ tipo: 'Video' });
  try {
    const m = await meta(url, N1);
    assert.deepEqual(m.saltos, []);
    assert.equal(m.creditosFuente, 'estimado');
  } finally { srv.close(); }
});

test('anime: si el siguiente ya no está en Jellyfin, ofrece el que sigue', async () => {
  const { srv, url } = await jellyfinFalso({ faltan: [N2] });
  try { assert.equal((await meta(url, N1)).siguienteId, N3); } finally { srv.close(); }
});

test('anime: el último video del grupo no tiene siguiente (no salta a otra serie)', async () => {
  const { srv, url } = await jellyfinFalso();
  try {
    const m = await meta(url, N3);
    assert.equal(m.siguienteId, undefined);
    assert.equal(m.serieNombre, 'Serie Azul');
  } finally { srv.close(); }
});

test('anime: si Jellyfin ya lo reconoce como serie, manda la serie de Jellyfin', async () => {
  const { srv, url } = await jellyfinFalso({ conSerie: true });
  try {
    const m = await meta(url, N1);
    assert.equal(m.serieId, 's9');
    assert.notEqual(m.siguienteId, N2);
  } finally { srv.close(); }
});
