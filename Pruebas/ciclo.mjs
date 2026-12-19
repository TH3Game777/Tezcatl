// Un proceso nuevo por fase. El directorio temporal se comparte solo dentro de este ensayo.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { readFileSync, mkdirSync, rmdirSync, writeFileSync, existsSync } from 'node:fs';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const paso = process.argv[2];
const datos = join(tmpdir(), 'Privado', 'Instalación', 'Datos');
const prefs = join(tmpdir(), 'Privado', 'preferencia.txt');
const config = join(tmpdir(), 'Privado', 'prueba.json');
assert.equal(process.env.TEZCATL_PRUEBA, '1');
assert.match(tmpdir(), /[\\/]pantallas-[\w-]+$/);
process.env.TEZCATL_DATA_DIR = datos;
process.env.TEZCATL_CONFIG = config;
if (paso === 'inicio') {
  mkdirSync(datos, {recursive: true});
  writeFileSync(prefs, 'Tema de prueba', {flag:'wx'});
  writeFileSync(config, JSON.stringify({nesfliz:{url:'http://127.0.0.1:0',usuarioId:'simulado',token:'solo-prueba'}}), {flag:'wx'});
}
assert.equal(readFileSync(prefs, 'utf8'), 'Tema de prueba');
const modulo = new URL('../App/server.mjs', import.meta.url);
const { servidor } = await import(modulo);
servidor.listen(0, '127.0.0.1');
await once(servidor, 'listening');
const base = 'http://127.0.0.1:' + servidor.address().port;
const get = async (p, data, status=200) => {
  const res = await fetch(base+p, { ...(data ? {method: 'POST',body:JSON.stringify(data)} : {}), signal: AbortSignal.timeout(3500) });
  assert.equal(res.status,status,p);
  return res.headers.get('content-type')?.includes('application/json') ? res.json() : res.text();
};
try {
  const salud = await get('/salud');
  assert.deepEqual(salud.pantallas,['cocina','comedor','sala','tvsnes','tvviejo','tvhabitacion','tvgym']);
  const inicio = await get('/');
  for(const pantalla of salud.pantallas){
    assert.ok(inicio.includes('href="/'+pantalla+'"'));
    assert.match(await get('/'+pantalla), /<html/i);
  }
  for (const p of ['/mando','/t/nesfliz.html','/t/youtube.html','/t/youtube-admin.html','/t/videoteca.html']) {
    const html = await get(p);
    assert.match(html, /<html/i);
    if (p.includes('nesfliz')) {
      assert.ok(html.includes('nesfliz.css?v=6') && html.includes('nesfliz.js?v=17'));
    }
    for (const m of html.matchAll(/(?:href|src)="(\/t\/[^"]+\.(?:js|css)(?:\?[^"]*)?)"/g)) {
      assert.ok((await get(m[1])).length>20);
    }
  }
  assert.match(await get('/t/nucleo.css'), paso==='actualizado' ? /ensayo-actualizado/ : /^(?![\s\S]*ensayo-actualizado)/);
  await get('/t/arcade/index.html',null,503);
  const ruta = '/t/api/tareas';
  const t = {tarea:'Prueba aislada',pantalla:'cocina'};
  if (paso==='inicio') {
    const candado = join(datos,'tareas.json.tmp');
    mkdirSync(candado);
    await get(ruta+'/iniciar',t,400);
    assert.equal(existsSync(join(datos,'tareas.json')),false);
    rmdirSync(candado);
    assert.equal((await get(ruta+'/iniciar',t)).activas.length,1);
    await get(ruta+'/iniciar',t,409);
  }
  const lista = await get(ruta);
  assert.equal(lista.activas.length,1);
  assert.equal(lista.activas[0].tarea,t.tarea);
  if (paso==='actualizado') {
    await get('/t/api/avisos',{pantallas:['sala'],texto:'Cambio posterior'});
  }
  if (paso==='retorno') {
    const avisos=(await get('/t/api/avisos')).avisos;
    assert.deepEqual(avisos.map(a=>a.texto),['Cambio posterior']);
    const fin = await get(ruta+'/'+lista.activas[0].id+'/terminar',{});
    assert.equal(fin.activas.length,0);
    assert.equal(fin.semana[0].veces,1);
  }
  console.log(JSON.stringify({paso,servidor:fileURLToPath(modulo),rutaDatos:datos,puerto:servidor.address().port,correcto:true}));
} finally {
  servidor.closeAllConnections();
  await new Promise(ok=>servidor.close(ok));
}
