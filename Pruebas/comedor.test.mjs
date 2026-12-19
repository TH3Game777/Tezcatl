// Pruebas del comedor: Kuxtal (weed, agua, medicamentos) y Quipu (lo del día) con servidores de mentira.
// Nunca tocan data/ real ni las apps de verdad.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tezcatl-comedor-'));
process.env.TEZCATL_DATA_DIR = tmp;
process.env.TEZCATL_PRUEBA = '1';
const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date());
const ayer = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date(Date.now() - 86400000));

// Kuxtal de mentira: un documento con revisión; responde 409 una vez para probar el reintento.
const kux = { revision: 3, state: { goals: { water: 2000 }, water: [{ id: 'w1', date: hoy, ml: 350 }], medications: [{ id: 'm1', name: 'Multivitamínico', dose: '1', times: ['08:00'] }],
  medicationLogs: [], entries: [{ id: 'e1', name: 'Arepa' }], weed: { events: [{ id: 'r0', type: 'roll', start_date: ayer, started_at: new Date(Date.now() - 86400000).toISOString(), duration_seconds: 420 }], active: null, activeUpdatedAt: 0, audit: [], deletedEventIds: [] } } };
let chocar = 1;
let fallarNota = false;
const notasComida = new Map();
// Quipu de mentira: registros con versión, como /api/sync.
const quipu = new Map();
let seq = 0;
const guardarQ = (it, v) => { seq++; quipu.set(it.id, { ...it, serverVersion: v, _seq: seq }); };
guardarQ({ id: 't1', type: 'task', title: 'Pagar la luz', myDay: hoy, tags: [] }, 1);
guardarQ({ id: 't2', type: 'task', title: 'Regar matas', date: ayer, recurrence: 'daily', tags: [] }, 1);
guardarQ({ id: 't3', type: 'task', title: 'Otra semana', date: '2099-01-01', tags: [] }, 1);
guardarQ({ id: 'r1', type: 'reminder', title: 'Llamar a mamá', date: hoy, time: '18:00', tags: [] }, 1);
guardarQ({ id: 'ev1', type: 'event', title: 'Cena', date: hoy, time: '19:30', tags: [] }, 1);
guardarQ({ id: 'n1', type: 'note', title: 'Nota', tags: [] }, 1);

const falso = http.createServer((req, res) => {
  let t = ''; req.on('data', (c) => (t += c)); req.on('end', () => {
    const resp = (c, v) => { res.writeHead(c, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(v)); };
    const url = new URL(req.url, 'http://x');
    if (url.pathname === '/nutra-api/state' && req.method === 'GET') return resp(200, { initialized: true, revision: kux.revision, state: kux.state });
    if (url.pathname === '/nutra-api/comidas-pendientes' && req.method === 'POST') {
      if (fallarNota) return resp(503, { error: 'Kuxtal no disponible' });
      const b = JSON.parse(t), nota = notasComida.get(b.actividad) || { id:'nota-prueba', hora:'08:12', titulo:b.titulo, fecha:b.fecha };
      notasComida.set(b.actividad, nota); return resp(200, { nota });
    }
    if (url.pathname === '/nutra-api/state' && req.method === 'PUT') {
      const b = JSON.parse(t);
      if (chocar > 0) { chocar--; kux.revision++; return resp(409, { error: 'choque' }); }
      if (b.revision !== kux.revision) return resp(409, { error: 'revisión' });
      kux.revision++; kux.state = b.state; return resp(200, { revision: kux.revision });
    }
    if (url.pathname === '/api/sync') {
      if (req.headers['x-sync-token'] !== 'codigo') return resp(401, { error: 'token' });
      if (req.method === 'GET') {
        const since = Number(url.searchParams.get('since')) || 0;
        return resp(200, { records: [...quipu.values()].filter((x) => x._seq > since).map(({ _seq, ...x }) => x), more: false, sequence: seq });
      }
      const { changes } = JSON.parse(t);
      return resp(200, { acknowledged: changes.map((c) => {
        const cur = quipu.get(c.item.id);
        if (cur && cur.serverVersion !== c.baseVersion) return { id: c.item.id, conflictId: 'x' };
        const v = cur ? cur.serverVersion + 1 : 1; guardarQ(c.item, v); return { id: c.item.id, version: v };
      }), sequence: seq });
    }
    resp(404, {});
  });
});
await new Promise((ok) => falso.listen(0, '127.0.0.1', ok));
const dir = `http://127.0.0.1:${falso.address().port}`;
fs.writeFileSync(path.join(tmp, 'token'), 'codigo');
fs.writeFileSync(path.join(tmp, 'config.json'), JSON.stringify({ quipu: { url: dir, token: path.join(tmp, 'token') }, kuxtal: { url: dir }, nesfliz: { url: dir, token: 'prueba', usuarioId: 'prueba' } }));
process.env.TEZCATL_CONFIG = path.join(tmp, 'config.json');
const { servidor } = await import('../App/server.mjs');
let base;
before(() => new Promise((ok) => servidor.listen(0, '127.0.0.1', () => { base = `http://127.0.0.1:${servidor.address().port}`; ok(); })));
after(() => { servidor.close(); falso.close(); fs.rmSync(tmp, { recursive: true, force: true }); });
const pedir = async (ruta, cuerpo) => {
  const r = await fetch(base + ruta, cuerpo === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) });
  return { codigo: r.status, datos: await r.json().catch(() => null) };
};

test('kuxtal: resumen de hoy', async () => {
  const r = await pedir('/t/api/kuxtal');
  assert.equal(r.codigo, 200);
  assert.equal(r.datos.agua.ml, 350);
  assert.equal(r.datos.agua.meta, 2000);
  assert.equal(r.datos.medicamentos[0].nombre, 'Multivitamínico');
  assert.equal(r.datos.weed.activo, null);
});

test('kuxtal: enrolado con cronómetro, encendido, agua y medicamento (con reintento tras choque)', async () => {
  let r = await pedir('/t/api/kuxtal/weed-iniciar', {});
  assert.equal(r.codigo, 200);
  assert.ok(r.datos.weed.activo);
  assert.ok(kux.state.weed.active);
  r = await pedir('/t/api/kuxtal/weed-detener', {});
  assert.equal(r.datos.weed.hoy.enrolados, 1);
  assert.equal(kux.state.weed.active, null);
  assert.equal(kux.state.weed.events.at(-1).type, 'roll');
  r = await pedir('/t/api/kuxtal/weed-encendido', {});
  assert.equal(r.datos.weed.hoy.encendidos, 1);
  r = await pedir('/t/api/kuxtal/agua', { ml: 200 });
  assert.equal(r.datos.agua.ml, 550);
  r = await pedir('/t/api/kuxtal/medicamento', { id: 'm1', hora: '08:00' });
  assert.equal(r.datos.medicamentos[0].estado, 'taken');
  assert.equal(kux.state.medicationLogs[0].date, hoy);
  // Lo que no se tocó sigue igual.
  assert.equal(kux.state.entries[0].name, 'Arepa');
  assert.equal((await pedir('/t/api/kuxtal/agua', { ml: 0 })).codigo, 502);
});

test('quipu: lo del día', async () => {
  const r = await pedir('/t/api/quipu/hoy');
  assert.equal(r.codigo, 200);
  assert.deepEqual(r.datos.tareas.map((x) => x.id).sort(), ['t1', 't2']);
  assert.deepEqual(r.datos.recordatorios.map((x) => x.id), ['r1']);
  assert.deepEqual(r.datos.eventos.map((x) => x.id), ['ev1']);
});

test('quipu: completar una tarea simple y una que se repite', async () => {
  let r = await pedir('/t/api/quipu/hecho/t1', {});
  assert.equal(r.codigo, 200);
  assert.equal(quipu.get('t1').completed, true);
  assert.equal(quipu.get('t1').serverVersion, 2);
  r = await pedir('/t/api/quipu/hecho/t2', {});
  assert.equal(quipu.get('t2').completed, true);
  const nueva = [...quipu.values()].find((x) => x.title === 'Regar matas' && !x.completed);
  assert.equal(nueva.date, new Intl.DateTimeFormat('en-CA').format(new Date(Number(ayer.slice(0, 4)), Number(ayer.slice(5, 7)) - 1, Number(ayer.slice(8)) + 1)));
  assert.equal(r.datos.tareas.length, nueva.date <= hoy ? 1 : 0);
  assert.equal((await pedir('/t/api/quipu/hecho/n1', {})).codigo, 502);
});

test('seguimiento: respeta la estadía de prueba y registra cumplimiento sin crear duración', async () => {
  const semana = new Date(hoy + 'T00:00:00Z').getUTCDay();
  guardarQ({ id: 'tracker-prueba', type: 'tracker', title: 'Rutina', tags: [], tracker: { kind: 'routine', group: 'Hogar', start: hoy, weekdays: [semana], tasks: [{ id: 'actividad-prueba', title: 'Ordenar', startTime: '09:00', endTime: '10:00' }] } }, 1);
  guardarQ({ id: 'tracker-onix', type: 'tracker', title: 'Cuidado', tags: [], tracker: { kind: 'routine', group: 'onix', start: hoy, weekdays: [semana], tasks: [{ id: 'paseo', title: 'Paseo', startTime: '09:00', endTime: '10:00' }] } }, 1);
  guardarQ({ id: 'estadia', type: 'event', onixStay: { start: hoy + 'T08:00', end: hoy + 'T11:00' } }, 1);
  let r = await pedir('/t/api/quipu/hoy');
  assert.equal(r.datos.seguimiento.some((a) => a.taskId === 'paseo'), false);
  const actividad = r.datos.seguimiento.find((a) => a.taskId === 'actividad-prueba');
  assert.equal(actividad.inicio, '09:00');
  r = await pedir('/t/api/quipu/seguimiento', { id: actividad.id });
  assert.equal(r.codigo, 200);
  const registro = quipu.get(actividad.id);
  assert.equal(registro.trackerEntry.outcome, 'completed');
  assert.equal(registro.body, '');
  assert.equal(registro.tezcatl, undefined);
  const version = registro.serverVersion;
  await pedir('/t/api/quipu/seguimiento', { id: actividad.id });
  assert.equal(quipu.get(actividad.id).serverVersion, version);
});

test('comida: no marca Quipu si falla la nota y conserva su hora al registrar', async () => {
  const semana = new Date(hoy + 'T00:00:00Z').getUTCDay();
  guardarQ({ id:'tracker-comida', type:'tracker', title:'Alimentación', tracker:{kind:'routine',group:'Personal',start:hoy,weekdays:[semana],tasks:[{id:'desayuno',title:'Desayuno'}]} }, 1);
  const actividad = (await pedir('/t/api/quipu/hoy')).datos.seguimiento.find((x) => x.taskId === 'desayuno');
  fallarNota = true;
  assert.equal((await pedir('/t/api/quipu/comida', {id:actividad.id})).codigo, 502);
  assert.equal(quipu.has(actividad.id), false);
  fallarNota = false;
  const respuesta = await pedir('/t/api/quipu/comida', {id:actividad.id});
  assert.equal(respuesta.codigo, 200);
  assert.equal(quipu.get(actividad.id).trackerEntry.outcome, 'completed');
  assert.match(quipu.get(actividad.id).body, /08:12/);
  assert.equal(notasComida.size, 1);
});
