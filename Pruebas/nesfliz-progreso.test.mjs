// Pruebas de la memoria de reproducción y de las calificaciones de Nesfliz (11-12-2026).
// Sin Jellyfin ni navegador: solo el módulo y una carpeta temporal.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { crearProgreso, creditosDeDuracion } from '../App/nesfliz-progreso.mjs';

function temp() { return fs.mkdtempSync(path.join(os.tmpdir(), 'nesfliz-prog-')); }
let reloj = Date.parse('2026-12-11T18:00:00Z');
const ahora = () => reloj;

function pelicula(extra = {}) {
  return { tipo: 'Movie', nombre: '60 Segundos', duracionMs: 6_000_000, creditosMs: 5_700_000, ...extra };
}
function capitulo(extra = {}) {
  return {
    tipo: 'Episode', nombre: 'Renacimiento', duracionMs: 1_365_000, creditosMs: 1_300_000,
    serieId: 'serie-1', serieNombre: 'Death Note', temporadaId: 'temp-1', temporadaNombre: 'Temporada 1',
    temporadaNumero: 1, episodioNumero: 1, esUltimoDeTemporada: false, esUltimoDeSerie: false, ...extra
  };
}

test('créditos: usa el capítulo de créditos si existe y si no el último 4 %', () => {
  const dur = 3_600_000;
  const caps = [{ Name: 'Créditos', StartPositionTicks: 33_000_000_000 }]; // 3300 s
  assert.equal(creditosDeDuracion(dur, caps), 3_300_000);
  // Sin capítulo: 4 % = 144 s (dentro del rango 45 s–3 min).
  assert.equal(creditosDeDuracion(dur), dur - 144_000);
  // Un capítulo de apertura no cuenta.
  assert.equal(creditosDeDuracion(dur, [{ Name: 'Créditos de apertura', StartPositionTicks: 10_000_000 }]), dur - 144_000);
});

test('guarda, lee y actualiza la posición de una película', () => {
  const dir = temp();
  const p = crearProgreso({ dataDir: dir, ahora });
  assert.equal(p.guardar('m1', { posicionMs: 120_000, duracionMs: 6_000_000, meta: pelicula() }).estado, 'guardado');
  assert.equal(p.de('m1').posicionMs, 120_000);
  p.guardar('m1', { posicionMs: 300_000, duracionMs: 6_000_000, meta: pelicula() });
  assert.equal(p.de('m1').posicionMs, 300_000);
  assert.equal(p.lista().length, 1);
  assert.equal(p.lista()[0].itemId, 'm1', 'la lista incluye el id para poder armar Continuar viendo');
});

test('al llegar a los créditos se borra la posición y se pide calificación', () => {
  const dir = temp();
  const p = crearProgreso({ dataDir: dir, ahora });
  p.guardar('m1', { posicionMs: 120_000, duracionMs: 6_000_000, meta: pelicula() });
  const r = p.guardar('m1', { posicionMs: 5_750_000, duracionMs: 6_000_000, meta: pelicula() });
  assert.equal(r.estado, 'terminado');
  assert.equal(p.de('m1'), null, 'lo terminado no se reanuda');
  assert.equal(r.pendientes.length, 1);
  assert.equal(r.pendientes[0].tipo, 'pelicula');
  assert.equal(r.pendientes[0].titulo, '60 Segundos');
});

test('calificar quita el pendiente y guarda el valor', () => {
  const dir = temp();
  const p = crearProgreso({ dataDir: dir, ahora });
  const r = p.terminar('m1', pelicula());
  const id = r.pendientes[0].id;
  const c = p.calificar(id, 'me-gusta');
  assert.equal(c.pendientes.length, 0);
  assert.equal(p.calificaciones()[id].valor, 'me-gusta');
  // Volver a terminar no vuelve a preguntar por lo ya calificado.
  assert.equal(p.terminar('m1', pelicula()).pendientes.length, 0);
});

test('el último capítulo de la temporada pide calificar la temporada, sin duplicar', () => {
  const dir = temp();
  const p = crearProgreso({ dataDir: dir, ahora });
  const meta = capitulo({ esUltimoDeTemporada: true });
  const r1 = p.terminar('e1', meta);
  const tipos = r1.pendientes.map((x) => x.tipo).sort();
  assert.deepEqual(tipos, ['episodio', 'temporada']);
  const r2 = p.terminar('e1', meta);
  assert.equal(r2.pendientes.length, 2, 'no duplica el pendiente al repetir el aviso');
  const temporada = r2.pendientes.find((x) => x.tipo === 'temporada');
  assert.equal(temporada.titulo, 'Temporada 1');
  assert.equal(temporada.sub, 'Death Note');
});

test('el final de serie sin temporada identificable pide calificar la serie', () => {
  const dir = temp();
  const p = crearProgreso({ dataDir: dir, ahora });
  const meta = capitulo({ temporadaId: '', esUltimoDeTemporada: false, esUltimoDeSerie: true });
  const r = p.terminar('e2', meta);
  assert.ok(r.pendientes.some((x) => x.tipo === 'serie' && x.titulo === 'Death Note'));
});

test('ignora posiciones muy cortas y tipos que no son película/capítulo', () => {
  const dir = temp();
  const p = crearProgreso({ dataDir: dir, ahora });
  assert.equal(p.guardar('m1', { posicionMs: 2_000, duracionMs: 6_000_000, meta: pelicula() }).estado, 'ignorado');
  assert.equal(p.guardar('v1', { posicionMs: 60_000, duracionMs: 200_000, meta: { tipo: 'Video', nombre: 'Canción' } }).estado, 'ignorado');
});

test('persiste entre instancias y descarta pendientes viejos', () => {
  const dir = temp();
  const p1 = crearProgreso({ dataDir: dir, ahora });
  p1.guardar('m1', { posicionMs: 120_000, duracionMs: 6_000_000, meta: pelicula() });
  p1.terminar('m2', pelicula({ nombre: 'Otra' }));
  const p2 = crearProgreso({ dataDir: dir, ahora });
  assert.equal(p2.de('m1').posicionMs, 120_000);
  assert.equal(p2.pendientes().length, 1);

  reloj += 46 * 24 * 60 * 60 * 1000; // 46 días después
  assert.equal(p2.pendientes().length, 0, 'los pendientes caducan a los 45 días');
});
