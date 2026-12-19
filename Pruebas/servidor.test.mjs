// Pruebas de Tezcatl: arrancan el servidor en un puerto libre con una carpeta de datos temporal.
// Nunca tocan data/ real. Ejecutar: node --test test/
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tezcatl-'));
process.env.TEZCATL_DATA_DIR = tmp;
process.env.TEZCATL_PRUEBA = '1';
// Quipu de mentira: recibe las tareas aprobadas y responde como el real.
import http from 'node:http';
import crypto from 'node:crypto';
const recibidas = [], huevos = [];
const quipu = http.createServer((req, res) => {
  let t = ''; req.on('data', (c) => (t += c)); req.on('end', () => {
    // El mismo servidor falso hace de OnyxApp para el huevo tibio.
    if (req.url === '/api/integrations/tezcatl/huevo') { huevos.push(JSON.parse(t || '{}')); res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end('{"ok":true}'); }
    const ok = req.headers['x-sync-token'] === 'codigo';
    const { tareas } = JSON.parse(t || '{}');
    if (ok) recibidas.push(...tareas);
    res.writeHead(ok ? 200 : 401, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(ok ? { ok: true, resultados: tareas.map((x) => ({ id: x.id, estado: 'registrada', rutina: x.tarea, grupo: x.grupo, minutos: x.minutos })) } : { error: 'token' }));
  });
});
await new Promise((ok) => quipu.listen(0, '127.0.0.1', ok));
fs.writeFileSync(path.join(tmp, 'token'), 'codigo');
const local = `http://127.0.0.1:${quipu.address().port}`;
fs.writeFileSync(path.join(tmp, 'config.json'), JSON.stringify({
  quipu: { url: local, token: path.join(tmp, 'token') }, onix: { url: local },
  alfred: local, nesfliz: { url: local, token: 'prueba', usuarioId: 'prueba' }
}));
process.env.TEZCATL_CONFIG = path.join(tmp, 'config.json');
const { servidor } = await import('../App/server.mjs');
let base;
before(() => new Promise((ok) => servidor.listen(0, '127.0.0.1', () => { base = `http://127.0.0.1:${servidor.address().port}`; ok(); })));
after(() => { servidor.close(); quipu.close(); fs.rmSync(tmp, { recursive: true, force: true }); });
const pedir = async (ruta, cuerpo) => {
  const r = await fetch(base + ruta, cuerpo === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) });
  return { codigo: r.status, datos: await r.json().catch(() => null) };
};

test('Nesfliz responde una sola vez al consultar la sesión, el progreso y las calificaciones', async () => {
  for (const [ruta, codigo] of [['sesion',200], ['progreso',200], ['calificaciones',200], ['inicio',400], ['desconocida',404]]) {
    const url = '/t/api/nesfliz/' + ruta;
    const cabeceras = [], cuerpos = [];
    const respuesta = {
      writeHead(estado) { this.headersSent = true; cabeceras.push(estado); },
      end(texto) { this.writableEnded = true; cuerpos.push(JSON.parse(texto)); }
    };
    await servidor.listeners('request')[0]({ method: 'GET', url }, respuesta);
    assert.deepEqual(cabeceras, [codigo], ruta);
    assert.equal(cuerpos.length, 1, ruta);
    assert.equal((await pedir(url)).codigo, codigo, ruta);
  }
});

test('salud responde con el nombre de la app', async () => {
  const r = await pedir('/salud');
  assert.equal(r.codigo, 200);
  assert.equal(r.datos.app, 'Tezcatl');
});

test('las fotos previamente guardadas se sirven desde el PC sin consultar Internet', async () => {
  const url = 'https://thumb.wikimedia.org/wikipedia/commons/prueba.jpg?utm_source=prueba';
  const id = crypto.createHash('sha256').update(url).digest('hex').slice(0, 24);
  fs.mkdirSync(path.join(tmp, 'fotos-cache'), { recursive: true });
  fs.writeFileSync(path.join(tmp, 'fotos-cache', id + '.jpg'), Buffer.from('imagen-guardada'));
  fs.writeFileSync(path.join(tmp, 'fotos.json'), JSON.stringify({ fuente: 'commons', traidas: new Date().toISOString(), fotos: [{ url, titulo: 'Paisaje' }] }));
  const lista = await pedir('/t/api/fotos');
  assert.equal(lista.datos.fotos[0].cacheada, true);
  assert.equal(lista.datos.fotos[0].url, '/t/foto-commons/' + id);
  const imagen = await fetch(base + lista.datos.fotos[0].url);
  assert.equal(imagen.status, 200);
  assert.equal(await imagen.text(), 'imagen-guardada');
});

test('las siete pantallas, el mando de Habitación y el inicio cargan', async () => {
  for (const p of ['/', '/cocina', '/comedor', '/sala', '/tvsnes', '/tvviejo', '/tvhabitacion', '/tvgym', '/mando', '/t/nucleo.js', '/t/alfred.js']) {
    const r = await fetch(base + p);
    assert.equal(r.status, 200, p);
  }
});

test('no se puede salir de public/', async () => {
  const r = await fetch(base + '/t/..%2f..%2fserver.mjs');
  assert.notEqual(r.status, 200);
});

test('el núcleo responde aunque Alfred no esté', async () => {
  const r = await pedir('/t/api/nucleo?pantalla=cocina');
  assert.equal(r.codigo, 200);
  assert.ok(Array.isArray(r.datos.avisos));
  assert.equal(typeof r.datos.alfred.conectado, 'boolean');
});

test('Habitación recibe avisos propios sin la agenda de Quipu ni enlaces del comedor', async () => {
  const { datos } = await pedir('/t/api/avisos', { texto: 'Prueba de habitación', pantallas: ['tvhabitacion'] });
  const id = datos.aviso.id;
  const h = (await pedir('/t/api/nucleo?pantalla=tvhabitacion')).datos;
  assert.ok(h.avisos.some(a => a.id === id));
  assert.equal(h.alfred.agendaHoy, undefined);
  assert.equal(h.enlaces, undefined);
  assert.ok(!(await pedir('/t/api/nucleo?pantalla=sala')).datos.avisos.some(a => a.id === id));
  assert.equal((await pedir(`/t/api/avisos/${id}/visto`, { pantalla: 'tvhabitacion' })).codigo, 200);
});

test('aviso: Alfred lo envía, la pantalla lo ve y lo marca como visto', async () => {
  const n = await pedir('/t/api/avisos', { texto: 'Hora de tomar agua', tipo: 'recordatorio', pantallas: ['cocina'] });
  assert.equal(n.codigo, 200);
  const id = n.datos.aviso.id;
  assert.equal(n.datos.aviso.gesto, 'recuerda');
  let c = await pedir('/t/api/nucleo?pantalla=cocina');
  assert.ok(c.datos.avisos.some((a) => a.id === id));
  const s = await pedir('/t/api/nucleo?pantalla=sala');
  assert.ok(!s.datos.avisos.some((a) => a.id === id), 'no aparece en otra pantalla');
  await pedir(`/t/api/avisos/${id}/visto`, { pantalla: 'cocina' });
  c = await pedir('/t/api/nucleo?pantalla=cocina');
  assert.ok(!c.datos.avisos.some((a) => a.id === id));
});

test('solicitud: solo acepta sus opciones y guarda la respuesta', async () => {
  const n = await pedir('/t/api/avisos', { texto: '¿Iniciar el paseo ahora?', tipo: 'solicitud', opciones: ['Sí', 'Más tarde'] });
  const id = n.datos.aviso.id;
  assert.equal((await pedir(`/t/api/avisos/${id}/respuesta`, { respuesta: 'Tal vez', pantalla: 'comedor' })).codigo, 400);
  assert.equal((await pedir(`/t/api/avisos/${id}/respuesta`, { respuesta: 'Más tarde', pantalla: 'comedor' })).codigo, 200);
  const todos = await pedir('/t/api/avisos');
  assert.equal(todos.datos.avisos.find((a) => a.id === id).respuesta.valor, 'Más tarde');
});

test('aviso vacío se rechaza', async () => {
  assert.equal((await pedir('/t/api/avisos', { texto: '  ' })).codigo, 400);
});

test('tareas: iniciar, no duplicar y terminar', async () => {
  let r = await pedir('/t/api/tareas/iniciar', { tarea: 'Lavar loza', pantalla: 'cocina' });
  assert.equal(r.codigo, 200);
  assert.equal(r.datos.activas.length, 1);
  assert.equal((await pedir('/t/api/tareas/iniciar', { tarea: 'Lavar loza' })).codigo, 409);
  r = await pedir(`/t/api/tareas/${r.datos.activas[0].id}/terminar`, {});
  assert.equal(r.datos.activas.length, 0);
  assert.equal(r.datos.semana[0].tarea, 'Lavar loza');
  assert.equal(r.datos.semana[0].veces, 1);
  assert.equal(r.datos.terminada.tarea, 'Lavar loza');
  r = await pedir(`/t/api/tareas/${r.datos.terminada.id}/quipu`, { registrar: true });
  assert.equal(r.datos.envio.enviadas, 1);
  assert.equal(r.datos.porRegistrar.length, 0);
  assert.equal(recibidas[0].tarea, 'Lavar loza');
  assert.equal(recibidas[0].grupo, 'Aseo hogar');
  assert.match(recibidas[0].dia, /^\d{4}-\d{2}-\d{2}$/);
  assert.match(recibidas[0].hora, /^\d{2}:\d{2}$/);
  assert.ok(recibidas[0].minutos >= 1);
});

test('tareas: una rutina del comedor se registra en su grupo de Quipu', async () => {
  let r = await pedir('/t/api/tareas/iniciar', { tarea: 'Paseo de prueba', pantalla: 'comedor', grupo: 'onix' });
  const id = r.datos.activas.find((a) => a.tarea === 'Paseo de prueba').id;
  r = await pedir(`/t/api/tareas/${id}/terminar`, {});
  r = await pedir(`/t/api/tareas/${id}/quipu`, { registrar: true });
  const x = recibidas.find((e) => e.tarea === 'Paseo de prueba');
  assert.equal(x.grupo, 'onix');
});

test('videos sin carpeta configurada', async () => {
  const r = await pedir('/t/api/videos');
  assert.equal(r.datos.configurado, false);
});

test('TV sin configurar da un error claro', async () => {
  const r = await pedir('/t/api/tv/apagar', {});
  assert.equal(r.codigo, 502);
  assert.match(r.datos.error, /IP del TV/);
});

test('huevo tibio: aviso a OnyxApp', async () => {
  const r = await pedir('/t/api/onix/huevo', { minutos: 4 });
  assert.equal(r.codigo, 200);
  assert.deepEqual(huevos.at(-1), { minutos: 4 });
});
