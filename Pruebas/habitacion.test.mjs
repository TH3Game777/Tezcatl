import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { crearMando, servirArcade } from '../App/habitacion.mjs';
import { PERFILES } from '../App/nesfliz-jellyfin.mjs';

async function montar(t, carpeta) {
  let tiempo = 10_000;
  const mando = crearMando({
    ahora: () => tiempo,
    cuerpo: async req => { let s = ''; for await (const b of req) s += b; return JSON.parse(s); },
    json: (res, codigo, datos) => { res.writeHead(codigo); res.end(JSON.stringify(datos)); }
  });
  const server = createServer((req,res) => carpeta
    ? servirArcade(req,res,req.url.slice(1),carpeta)
    : mando(req,res,req.url.slice(1)));
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(() => { server.closeAllConnections(); server.close(); });
  const base='http://127.0.0.1:'+server.address().port+'/';
  async function pedir(accion, datos={}, cabeceras={}) {
    const r = await fetch(base+accion, {method:'POST', body: JSON.stringify(datos), headers:{'Content-Type':'application/json', ...cabeceras}});
    return { codigoHTTP:r.status, ...await r.json() };
  }
  return { pedir, base, avanzar: ms => { tiempo += ms; } };
}

test('el código es de un solo uso, el mando se aísla por pantalla y se revoca', async t => {
  const {pedir}=await montar(t);
  const a=await pedir('crear'), b=await pedir('crear');
  assert.match(a.codigo,/^\d{6}$/);
  const {movil}=await pedir('vincular',{codigo:a.codigo});
  assert.ok(movil);
  assert.equal((await pedir('vincular',{codigo:a.codigo})).codigoHTTP,403);
  assert.equal((await pedir('orden',{movil:a.tv,orden:'negro'})).codigoHTTP,401);
  assert.equal((await pedir('orden',{movil,orden:'http://otro/'})).codigoHTTP,400);
  assert.equal((await pedir('orden',{movil,orden:'ventana'})).codigoHTTP,200);
  assert.equal((await pedir('esperar',{tv:b.tv,vinculado:true})).vinculado,false);
  assert.deepEqual((await pedir('esperar',{tv:a.tv})).ordenes,['ventana']);
  const espera=pedir('esperar',{tv:a.tv,vinculado:true});
  await pedir('orden',{movil,orden:'calida'});
  assert.deepEqual((await espera).ordenes,['calida']);
  await pedir('cerrar',{tv:a.tv});
  assert.equal((await pedir('orden',{movil,orden:'inicio'})).codigoHTTP,401);
});

test('se rechazan peticiones externas, códigos vencidos e intentos repetidos', async t=>{
  const {pedir,avanzar}=await montar(t);
  assert.equal((await pedir('crear',{}, {Origin:'https://otro.invalid'})).codigoHTTP,403);
  assert.equal((await pedir('crear',{}, {'Content-Type':'text/plain'})).codigoHTTP,415);
  const {codigo}=await pedir('crear');
  avanzar(181000);
  assert.equal((await pedir('vincular',{codigo})).codigoHTTP,403);
  for (let i=0;i<5;i++) await pedir('vincular',{codigo:'000000'});
  assert.equal((await pedir('vincular',{codigo})).codigoHTTP,429);
  avanzar(61000);
  const nuevo=await pedir('crear');
  assert.equal((await pedir('vincular',{codigo:nuevo.codigo})).codigoHTTP,200);
});

test('no se repiten toques tras una interrupción ni se conserva el vínculo indefinidamente', async t=>{
  const {pedir,avanzar}=await montar(t);
  const {tv,codigo}=await pedir('crear');
  const {movil}=await pedir('vincular',{codigo});
  await pedir('orden',{movil,orden:'negro'});
  avanzar(4000);
  assert.deepEqual((await pedir('esperar',{tv})).ordenes,[]);
  avanzar(30000);
  assert.equal((await pedir('orden',{movil,orden:'pausa'})).codigoHTTP,409);
  avanzar(12*3600000);
  assert.equal((await pedir('estado',{movil})).codigoHTTP,401);
});

test('OwnArcade solo sirve el menú y recursos estáticos de los juegos', async t=>{
  const carpeta=await mkdtemp(path.join(tmpdir(),'habitacion-arcade-'));
  t.after(()=>rm(carpeta,{recursive:true,force:true}));
  await mkdir(path.join(carpeta,'juegos','uno'),{recursive:true});
  await writeFile(path.join(carpeta,'index.html'),'menú');
  await writeFile(path.join(carpeta,'privado.js'),'privado');
  await writeFile(path.join(carpeta,'juegos','uno','app.js'),'juego');
  const {base}=await montar(t,carpeta);
  assert.equal(await (await fetch(base)).text(),'menú');
  assert.equal(await (await fetch(base+'juegos/uno/app.js')).text(),'juego');
  for(const ruta of ['privado.js','juegos/..%2fprivado.js','juegos/%2e%2e%5cprivado.js','juegos/.git/config','servidor.mjs']) {
    assert.equal((await fetch(base+ruta)).status,404);
  }
  assert.equal((await fetch(base,{method:'POST'})).status,404);
});

test('TVHabitacion pide a Jellyfin un perfil inicial para Silk, independiente del PC', ()=>{
  const [p]=PERFILES.tvhabitacion.DirectPlayProfiles;
  assert.equal(p.Container,'mp4');
  assert.equal(p.VideoCodec,'h264');
  assert.match(p.AudioCodec,/aac/);
  assert.notEqual(PERFILES.tvhabitacion,PERFILES.pc);
});
