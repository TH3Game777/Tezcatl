import test from 'node:test';
import assert from 'node:assert/strict';
import { crearSesionNesfliz } from '../App/nesfliz-sesion.mjs';

// Reloj monotónico controlable + pared controlable para pruebas deterministas.
function fabrica() {
  const reloj = { t: 1_000_000, pared: 1_700_000_000_000 };
  let guardado = null;
  const sesion = crearSesionNesfliz({
    ahoraMonotonic: () => reloj.t,
    ahoraPared: () => reloj.pared,
    guardar: (e) => { guardado = e; },
    cargar: () => guardado
  });
  return { reloj, sesion, ver: () => guardado };
}

test('reproducir crea la sesión en reproducción', () => {
  const { sesion } = fabrica();
  const r = sesion.mandar({ cmdId: 'c1', accion: 'reproducir', itemId: 'it1', cola: ['it1', 'it2'], pantalla: 'sala' });
  assert.equal(r.itemId, 'it1');
  assert.equal(r.colaIndex, 0);
  assert.equal(r.pausado, false);
  assert.equal(r.revision, 1);
  assert.equal(r.posicionEfectiva, 0);
  assert.equal(r.iniciadaPor, 'sala');
});

test('la posición avanza con el reloj monotónico', () => {
  const { reloj, sesion } = fabrica();
  sesion.mandar({ cmdId: 'c1', accion: 'reproducir', itemId: 'it1' });
  reloj.t += 10_000; // 10 s
  assert.equal(sesion.estado().posicionEfectiva, 10_000);
});

test('pause congela la posición y play reanuda', () => {
  const { reloj, sesion } = fabrica();
  sesion.mandar({ cmdId: 'c1', accion: 'reproducir', itemId: 'it1' });
  reloj.t += 5_000;
  sesion.mandar({ cmdId: 'c2', accion: 'pause' });
  reloj.t += 5_000;
  assert.equal(sesion.estado().posicionEfectiva, 5_000); // congelado
  sesion.mandar({ cmdId: 'c3', accion: 'play' });
  reloj.t += 3_000;
  assert.equal(sesion.estado().posicionEfectiva, 8_000);
});

test('seek salta a la posición pedida', () => {
  const { sesion } = fabrica();
  sesion.mandar({ cmdId: 'c1', accion: 'reproducir', itemId: 'it1' });
  sesion.mandar({ cmdId: 'c2', accion: 'seek', posicionMs: 42_000 });
  assert.equal(sesion.estado().posicionEfectiva, 42_000);
});

test('seek rechaza posiciones no válidas', () => {
  const { sesion } = fabrica();
  sesion.mandar({ cmdId: 'c1', accion: 'reproducir', itemId: 'it1' });
  assert.throws(() => sesion.mandar({ cmdId: 'c2', accion: 'seek', posicionMs: -5 }), /Posición no válida/);
});

test('siguiente y anterior cambian de título y reinician la posición', () => {
  const { sesion } = fabrica();
  sesion.mandar({ cmdId: 'c1', accion: 'reproducir', itemId: 'it1', cola: ['it1', 'it2', 'it3'] });
  sesion.mandar({ cmdId: 'c2', accion: 'siguiente' });
  assert.equal(sesion.estado().itemId, 'it2');
  assert.equal(sesion.estado().posicionEfectiva, 0);
  sesion.mandar({ cmdId: 'c3', accion: 'anterior' });
  assert.equal(sesion.estado().itemId, 'it1');
});

test('siguiente al final de la cola no se sale de rango', () => {
  const { sesion } = fabrica();
  sesion.mandar({ cmdId: 'c1', accion: 'reproducir', itemId: 'it2', cola: ['it1', 'it2'] });
  sesion.mandar({ cmdId: 'c2', accion: 'siguiente' });
  assert.equal(sesion.estado().itemId, 'it2');
});

test('detener vacía la sesión', () => {
  const { sesion } = fabrica();
  sesion.mandar({ cmdId: 'c1', accion: 'reproducir', itemId: 'it1' });
  sesion.mandar({ cmdId: 'c2', accion: 'detener' });
  const e = sesion.estado();
  assert.equal(e.sesion, null);
  assert.equal(e.itemId, '');
  assert.equal(e.posicionEfectiva, 0);
});

test('mando sin sesión (play) lanza error', () => {
  const { sesion } = fabrica();
  assert.throws(() => sesion.mandar({ cmdId: 'c1', accion: 'play' }), /No hay nada en reproducción/);
});

test('idempotencia: un cmdId repetido no se reaplica', () => {
  const { sesion } = fabrica();
  sesion.mandar({ cmdId: 'c1', accion: 'reproducir', itemId: 'it1' });
  const r1 = sesion.mandar({ cmdId: 'c2', accion: 'seek', posicionMs: 10_000 });
  const r2 = sesion.mandar({ cmdId: 'c2', accion: 'seek', posicionMs: 99_999 }); // repetido, se ignora
  assert.equal(r2.posicionMs, 10_000);
  assert.equal(r2.revision, r1.revision);
});

test('revision crece con cada mando aplicado', () => {
  const { sesion } = fabrica();
  sesion.mandar({ cmdId: 'c1', accion: 'reproducir', itemId: 'it1' });
  sesion.mandar({ cmdId: 'c2', accion: 'pause' });
  sesion.mandar({ cmdId: 'c3', accion: 'play' });
  assert.equal(sesion.estado().revision, 3);
});

test('reproducir otro título conserva la sesión y sube la revisión', () => {
  const { sesion } = fabrica();
  sesion.mandar({ cmdId: 'c1', accion: 'reproducir', itemId: 'it1' });
  const idSesion = sesion.estado().sesion;
  const r = sesion.mandar({ cmdId: 'c2', accion: 'reproducir', itemId: 'it2', cola: ['it2', 'it3'] });
  assert.equal(r.sesion, idSesion);
  assert.equal(r.itemId, 'it2');
  assert.equal(r.revision, 2);
});

test('reinicio: reancla la posición con el reloj de pared', () => {
  const f = fabrica();
  f.sesion.mandar({ cmdId: 'c1', accion: 'reproducir', itemId: 'it1' });
  f.reloj.t += 20_000;
  f.sesion.mandar({ cmdId: 'c2', accion: 'pause' }); // congela en 20000 ms
  const guardado = f.ver();
  // Simular reinicio: reloj monotónico a cero, pared 10 min después.
  const reloj2 = { t: 0, pared: f.reloj.pared + 600_000 };
  const s2 = crearSesionNesfliz({ ahoraMonotonic: () => reloj2.t, ahoraPared: () => reloj2.pared, cargar: () => guardado });
  assert.equal(s2.estado().itemId, 'it1');
  assert.equal(s2.estado().pausado, true);
  assert.equal(s2.estado().posicionEfectiva, 20_000);
});

test('reinicio con reproducción en curso conserva el avance de pared', () => {
  const f = fabrica();
  f.sesion.mandar({ cmdId: 'c1', accion: 'reproducir', itemId: 'it1' });
  f.reloj.t += 30_000; // reproduciendo 30 s
  const guardado = f.ver(); // persistido al reproducir: posicionMs=0, refWallMs=pared inicial
  const reloj2 = { t: 0, pared: f.reloj.pared + 30_000 };
  const s2 = crearSesionNesfliz({ ahoraMonotonic: () => reloj2.t, ahoraPared: () => reloj2.pared, cargar: () => guardado });
  // Al recargar, la posición efectiva debe reflejar el avance de pared transcurrido.
  assert.equal(s2.estado().pausado, false);
  assert.ok(Math.abs(s2.estado().posicionEfectiva - 30_000) < 1_000);
});
