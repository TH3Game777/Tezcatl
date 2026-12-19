import test from 'node:test';
import assert from 'node:assert/strict';
import { crearSesionVideo } from '../App/video-sesion.mjs';
import { crearLetrasCimarron } from '../App/cimarron-letras.mjs';

test('videoteca comparte posición, rechaza órdenes atrasadas y caduca sin coordinador', async () => {
  let now=10000; const room=crearSesionVideo({videos:()=>[{id:'a'},{id:'b'}],ahora:()=>now,caducidadMs:15000});
  const a={accion:'iniciar',sesion:'pantalla-aaa',seq:1,video:'a',cola:['a','b'],posicion:30,pausado:false,pantalla:'sala'};
  assert.equal((await room.aplicar(a)).sesion.recibidoEn,10000);
  now=11000; await room.aplicar({...a,accion:'actualizar',seq:3,posicion:31});
  assert.equal((await room.aplicar({...a,accion:'actualizar',seq:2,posicion:1})).sesion.posicion,31);
  await room.aplicar({...a,accion:'iniciar',sesion:'pantalla-bbb',video:'b',posicion:6});
  assert.equal((await room.aplicar({...a,accion:'actualizar',seq:4})).sesion.video,'b');
  assert.equal((await room.aplicar({...a,accion:'iniciar',seq:5})).sesion.video,'b');
  assert.equal((await room.aplicar({...a,accion:'cerrar',seq:6})).sesion.video,'b');
  now+=15001; assert.equal(room.actual().sesion,null);
});

test('videoteca no admite videos ajenos al catálogo', async () => {
  const room=crearSesionVideo({videos:()=>[{id:'a'}]});
  await assert.rejects(()=>room.aplicar({accion:'iniciar',sesion:'pantalla-aaa',seq:1,video:'otra',posicion:0}));
});

test('letras: busca por id o clave, comparte caché y no escribe el catálogo', async () => {
  let calls=0; const get=crearLetrasCimarron({origen:'http://localhost',traer:async()=>{calls++;return {ok:true,json:async()=>({songs:[{key:'k',navidromeId:'n',lyricsText:'Letra'}]})};}});
  assert.equal((await get('n','')).texto,'Letra');assert.equal((await get('','k')).texto,'Letra');assert.equal(calls,1);
});
