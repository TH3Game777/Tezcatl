// Pruebas de «Saltar intro» y «Siguiente episodio» de Nesfliz (15-12-2026).
// Sin Jellyfin real: un servidor falso en 127.0.0.1 responde como Jellyfin.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { marcasDeTitulo, siguienteDe } from '../App/nesfliz-progreso.mjs';
import { crearNesfliz } from '../App/nesfliz.mjs';

const T = 10_000; // ticks por milisegundo
const DUR = 1_440_000; // capítulo de 24 min

test('marcas: los segmentos de Jellyfin mandan (intro, resumen y créditos)', () => {
  const m = marcasDeTitulo({
    duracionMs: DUR,
    capitulos: [{ Name: 'Créditos', StartPositionTicks: 1_300_000 * T }],
    segmentos: [
      { Type: 'Recap', StartTicks: 0, EndTicks: 40_000 * T },
      { Type: 'Intro', StartTicks: 60_000 * T, EndTicks: 150_000 * T },
      { Type: 'Outro', StartTicks: 1_350_000 * T, EndTicks: DUR * T }
    ]
  });
  assert.deepEqual(m.saltos, [
    { tipo: 'resumen', inicioMs: 0, finMs: 40_000 },
    { tipo: 'intro', inicioMs: 60_000, finMs: 150_000 }
  ]);
  assert.equal(m.creditosMs, 1_350_000);
  assert.equal(m.creditosFuente, 'segmento');
});

test('marcas: acepta los tipos numéricos de Jellyfin (5 = Intro, 4 = Outro)', () => {
  const m = marcasDeTitulo({ duracionMs: DUR, segmentos: [
    { Type: 5, StartTicks: 10_000 * T, EndTicks: 95_000 * T },
    { Type: 4, StartTicks: 1_360_000 * T, EndTicks: DUR * T }
  ] });
  assert.equal(m.saltos[0].tipo, 'intro');
  assert.equal(m.creditosMs, 1_360_000);
});

test('marcas: sin segmentos usa los capítulos «Opening» y «Créditos»', () => {
  const m = marcasDeTitulo({ duracionMs: DUR, capitulos: [
    { Name: 'Prólogo', StartPositionTicks: 0 },
    { Name: 'Opening', StartPositionTicks: 90_000 * T },
    { Name: 'Parte A', StartPositionTicks: 180_000 * T },
    { Name: 'Créditos', StartPositionTicks: 1_320_000 * T }
  ] });
  assert.deepEqual(m.saltos, [{ tipo: 'intro', inicioMs: 90_000, finMs: 180_000 }]);
  assert.equal(m.creditosMs, 1_320_000);
  assert.equal(m.creditosFuente, 'capitulo');
});

test('marcas: sin segmentos ni capítulos no hay botón y los créditos son estimados', () => {
  const m = marcasDeTitulo({ duracionMs: DUR });
  assert.deepEqual(m.saltos, []);
  assert.equal(m.creditosFuente, 'estimado');
  assert.equal(m.creditosMs, DUR - 57_600); // 4 % de 24 min
});

test('marcas: ignora un «Outro» en la primera mitad y tramos de intro absurdos', () => {
  const m = marcasDeTitulo({ duracionMs: DUR, segmentos: [
    { Type: 'Outro', StartTicks: 100_000 * T, EndTicks: 200_000 * T },
    { Type: 'Intro', StartTicks: 5_000 * T, EndTicks: 6_000 * T } // 1 s: no es una intro
  ] });
  assert.deepEqual(m.saltos, []);
  assert.equal(m.creditosFuente, 'estimado');
});

test('siguienteDe: el capítulo que sigue, también cruzando de temporada', () => {
  const eps = [{ Id: 'a' }, { Id: 'b' }, { Id: 'c' }];
  assert.equal(siguienteDe(eps, 'a').Id, 'b');
  assert.equal(siguienteDe(eps, 'b').Id, 'c');
  assert.equal(siguienteDe(eps, 'c'), null);
  assert.equal(siguienteDe(eps, 'x'), null);
});

// ---------------------------------------------------------------- servidor con un Jellyfin falso
function jellyfinFalso({ segmentosPorId = {}, sinSegmentos = false } = {}) {
  const eps = [
    { Id: 'e1', Name: 'Renacimiento', Type: 'Episode', SeriesId: 's1', SeasonId: 't1', ParentIndexNumber: 1, IndexNumber: 1, RunTimeTicks: DUR * T, Chapters: [] },
    { Id: 'e2', Name: 'Confrontación', Type: 'Episode', SeriesId: 's1', SeasonId: 't1', ParentIndexNumber: 1, IndexNumber: 2, RunTimeTicks: DUR * T, Chapters: [] },
    { Id: 'e3', Name: 'Nuevo comienzo', Type: 'Episode', SeriesId: 's1', SeasonId: 't2', ParentIndexNumber: 2, IndexNumber: 1, RunTimeTicks: DUR * T, Chapters: [] }
  ];
  const otros = { s1: { Id: 's1', Name: 'Death Note', Type: 'Series' }, m1: { Id: 'm1', Name: '60 Segundos', Type: 'Movie', RunTimeTicks: 6_000_000 * T, Chapters: [] } };
  const temporadas = [{ Id: 't1', Name: 'Temporada 1', IndexNumber: 1 }, { Id: 't2', Name: 'Temporada 2', IndexNumber: 2 }];
  const vistos = [];
  const srv = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    vistos.push(u.pathname + u.search);
    const enviar = (code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
    if (!/MediaBrowser Token="clave"/.test(req.headers.authorization || '')) return enviar(401, {});
    if (u.pathname.startsWith('/MediaSegments/')) {
      if (sinSegmentos) return enviar(404, {});
      const id = decodeURIComponent(u.pathname.split('/')[2]);
      return enviar(200, { Items: segmentosPorId[id] || [], TotalRecordCount: 0, StartIndex: 0 });
    }
    if (u.pathname === '/Items' && u.searchParams.get('Ids')) {
      const ids = u.searchParams.get('Ids').split(',');
      return enviar(200, { Items: ids.map((id) => eps.find((e) => e.Id === id) || otros[id]).filter(Boolean) });
    }
    if (u.pathname === '/Items' && u.searchParams.get('parentId') === 's1') {
      const tipo = u.searchParams.get('includeItemTypes');
      if (tipo === 'Episode') return enviar(200, { Items: eps.slice().reverse() }); // desordenados a propósito
      if (tipo === 'Season') return enviar(200, { Items: temporadas });
    }
    if (/^\/Items\/[^/]+\/PlaybackInfo$/.test(u.pathname)) {
      return enviar(200, { PlaySessionId: 'p', MediaSources: [{ Id: 'ms', SupportsDirectPlay: true, Container: 'mp4', MediaStreams: [{ Type: 'Video', Codec: 'h264', Width: 1920, Height: 1080 }] }] });
    }
    enviar(404, {});
  });
  return new Promise((ok) => srv.listen(0, '127.0.0.1', () => ok({ srv, vistos, url: 'http://127.0.0.1:' + srv.address().port })));
}

async function pedirPlay(nf, itemId) {
  let salida = null;
  const json = (res, code, obj) => { salida = { code, obj }; return true; };
  const nfx = nf(json);
  const url = new URL('http://x/t/api/nesfliz/play?itemId=' + itemId + '&pantalla=sala');
  await nfx.manejar({ method: 'GET', headers: {} }, {}, url.pathname, url);
  return salida;
}

function armar(jfUrl) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nesfliz-sig-'));
  return (json) => crearNesfliz({ dataDir, json, cuerpo: async () => ({}), cfg: { url: jfUrl, token: 'clave', usuarioId: 'u1' } });
}

test('servidor: /play trae el capítulo siguiente, la intro y los créditos del segmento', async () => {
  const { srv, vistos, url } = await jellyfinFalso({ segmentosPorId: {
    e1: [{ Type: 'Intro', StartTicks: 30_000 * T, EndTicks: 120_000 * T }, { Type: 'Outro', StartTicks: 1_350_000 * T, EndTicks: DUR * T }]
  } });
  try {
    const r = await pedirPlay(armar(url), 'e1');
    assert.equal(r.code, 200);
    const m = r.obj.meta;
    assert.equal(m.siguienteId, 'e2');
    assert.equal(m.siguienteNombre, 'Confrontación');
    assert.equal(m.siguienteTemporada, 1);
    assert.equal(m.siguienteEpisodio, 2);
    assert.deepEqual(m.saltos, [{ tipo: 'intro', inicioMs: 30_000, finMs: 120_000 }]);
    assert.equal(m.creditosMs, 1_350_000);
    assert.equal(m.creditosFuente, 'segmento');
    assert.ok(vistos.some((v) => v.startsWith('/MediaSegments/e1?')), 'pide los segmentos a Jellyfin');
  } finally { srv.close(); }
});

test('servidor: el último capítulo de la temporada pasa a la siguiente temporada', async () => {
  const { srv, url } = await jellyfinFalso();
  try {
    const m = (await pedirPlay(armar(url), 'e2')).obj.meta;
    assert.equal(m.siguienteId, 'e3');
    assert.equal(m.siguienteTemporada, 2);
    assert.equal(m.siguienteEpisodio, 1);
    assert.equal(m.esUltimoDeTemporada, true);
  } finally { srv.close(); }
});

test('servidor: el último capítulo de la serie no tiene siguiente', async () => {
  const { srv, url } = await jellyfinFalso();
  try {
    const m = (await pedirPlay(armar(url), 'e3')).obj.meta;
    assert.equal(m.siguienteId, undefined);
    assert.equal(m.esUltimoDeSerie, true);
  } finally { srv.close(); }
});

test('servidor: si Jellyfin no tiene segmentos (404) todo sigue igual que antes', async () => {
  const { srv, url } = await jellyfinFalso({ sinSegmentos: true });
  try {
    const r = await pedirPlay(armar(url), 'e1');
    assert.equal(r.code, 200);
    assert.equal(r.obj.ok, true);
    assert.deepEqual(r.obj.meta.saltos, []);
    assert.equal(r.obj.meta.creditosFuente, 'estimado');
    assert.equal(r.obj.meta.siguienteId, 'e2');
  } finally { srv.close(); }
});

test('servidor: una película no tiene siguiente episodio', async () => {
  const { srv, url } = await jellyfinFalso();
  try {
    const m = (await pedirPlay(armar(url), 'm1')).obj.meta;
    assert.equal(m.tipo, 'Movie');
    assert.equal(m.siguienteId, undefined);
    assert.equal(m.creditosMs, 6_000_000 - 180_000);
  } finally { srv.close(); }
});
