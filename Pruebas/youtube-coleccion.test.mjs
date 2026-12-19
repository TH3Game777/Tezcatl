import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import { componerPortada, editarPreferencias, valoresIniciales } from '../App/youtube-portada.mjs';
import { crearYoutube } from '../App/youtube.mjs';
process.env.TEZCATL_PRUEBA = '1';
const edicion = 'https://www.googleapis.com/auth/youtube.force-ssl';
const id = '01234567890', playlist = 'PLabcdefghijk';
const video = { id, canal: 'Música', titulo: 'La guitarra', segundos: 120, duracion: 400, pantalla: 'sala' };
const reloj = Date.parse('2026-12-17T17:00:00.000Z');

async function entorno(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seleccion-test-'));
  const llamadas = [];
  fs.writeFileSync(path.join(dir, 'youtube-token.json'), JSON.stringify({ refresh_token: 'ref', access_token: 'acc', expira: reloj + 3600000 }));
  const traer = async (ruta, init = {}) => {
    const u = new URL(ruta);
    if (u.hostname === 'oauth2.googleapis.com') return Response.json({ access_token: 'acc', refresh_token: 'ref', scope: init.body.get('code') === 'autorizar' ? edicion : 'otra' });
    assert.equal(init.headers.Authorization, 'Bearer acc');
    const tipo = u.pathname.split('/').pop();
    if (init.method === 'POST') {
      llamadas.push({ tipo, datos: init.body && JSON.parse(init.body), valoracion: u.searchParams.get('rating') });
      if (tipo === 'rate') return new Response(null, { status: 204 });
      if (tipo === 'playlists') return Response.json({ id: playlist });
      if (tipo === 'playlistItems') return Response.json({ id: 'item' });
    }
    if (tipo === 'getRating') return Response.json({ items: [{ videoId: id, rating: llamadas.at(-1)?.valoracion || 'none' }] });
    if (tipo === 'playlists') return Response.json({ items: [{id: playlist, snippet: { title: 'Mi lista' }}] });
    if (tipo === 'playlistItems') return Response.json({ items: llamadas.some(x => x.tipo === 'playlistItems') ? [{id:'item'}] : [] });
    if (tipo === 'subscriptions') return Response.json({ items: [] });
    throw new Error('Ruta no esperada');
  };
  const yt = crearYoutube({ dataDir: dir, cfg: { clienteId: 'id', clienteSecreto: 's' }, traer, ahora: () => reloj,
    esLocal: req => !req.headers['x-remota'],
    json: (res,c,v) => { res.writeHead(c); res.end(JSON.stringify(v)); },
    cuerpo: async req => { let s = ''; for await(const chunk of req) s += chunk; return JSON.parse(s); }
  });
  const server = http.createServer(async (req,res) => {
    const u = new URL(req.url,'http://localhost');
    await yt.manejar(req,res,u.pathname,u);
  });
  await new Promise(resolve => server.listen(0,'127.0.0.1', resolve));
  t.after(() => { server.close(); yt.cerrar(); });
  const base = 'http://127.0.0.1:' + server.address().port + '/t/api/youtube/';
  const get = async ruta => (await fetch(base + ruta)).json();
  const post = async (ruta, datos = {}, cabeceras = {}) => fetch(base + ruta, { method: 'POST', headers: { 'Content-Type':'application/json', ...cabeceras }, body: JSON.stringify(datos) });
  async function autorizar(code = 'autorizar') {
    const r = await fetch(base+'conectar?editar=1',{redirect:'manual'});
    const qs = new URL(r.headers.get('location')).searchParams;
    assert.equal(qs.get('scope'), edicion);
    return fetch(base + 'oauth?code=' + code + '&state=' + qs.get('state'));
  }
  return { base, get, post, autorizar, llamadas, yt, dir };
}

test('La portada respeta progreso, afinidad, favoritos, exclusiones, categorías, hora y pantalla', () => {
  const preferencias = editarPreferencias(valoresIniciales, { favoritos:['Cosmos'], intereses:['cafe'], excluir:['basura'] });
  const historial = [video,{id:'antiguo', titulo:'Viajes', ultimaVez:'2026-09-01T00:00:00Z', terminado:true}];
  const recientes = [{id:'x', titulo:'Basura'}, {id:'y',titulo:'Sin interés'}, {id:'z', titulo:'Café de Colombia',duracion:1800}, {id:'otro',canal:'Cosmos',titulo:'Un documental'}, {id:'antiguo'}];
  const r = componerPortada({preferencias, historial, recientes, pantalla:'comedor', ahora:reloj});
  assert.equal(r.destacado.id,id);
  const fila = nombre => r.filas.find(f => f.id === nombre);
  assert.equal(fila('recomendados').videos[0].id,'z');
  assert.equal(fila('favoritos').videos[0].id,'otro');
  assert.equal(fila('tema-0').videos.length,1);
  assert.equal(fila('largos').titulo,'Para acompañar la comida');
  assert.equal(fila('redescubrir').videos[0].id,'antiguo');
  assert.ok(!r.filas.some(f => f.videos.some(v => v.id === 'x')));
  assert.ok(!fila('novedades').videos.some(v => v.id === 'antiguo'));
  assert.throws(() => editarPreferencias(preferencias, { temas:[{ titulo:'a', palabras:[] }] }));
});
test('Ediciones locales con vista previa, respaldo, control de revisión y pestañas por pantalla', async t => {
  const {get,post,yt,base,dir} = await entorno(t);
  yt.registrarVisto(video);
  const previo = await get('preferencias');
  const ed = {revision:previo.revision,cambios:{intereses:['bosques']}};
  assert.equal((await (await post('preferencias',ed)).json()).aplicado,false);
  assert.deepEqual(await get('preferencias'),previo);
  assert.equal((await post('preferencias',{...ed,cambios:{token:'no'}})).status,400);
  assert.equal((await post('preferencias',ed,{'x-remota':1})).status,403);
  assert.equal((await fetch(base+'preferencias',{headers:{'x-remota':1}})).status,403);
  assert.equal((await post('preferencias',{...ed,aplicar:true})).status,200);
  assert.ok(fs.existsSync(path.join(dir,'youtube-preferencias.json.anterior')));
  assert.equal((await post('preferencias',{...ed,aplicar:true})).status,409);
  assert.deepEqual((await get('preferencias')).preferencias.temas,previo.preferencias.temas);
  assert.equal((await get('portada?pantalla=sala&local=1')).destacado.id,id);
  await post('admin',{pestanasPantalla:{sala:{historial:false}}});
  assert.equal((await get('portada?pantalla=sala&local=1')).destacado,null);
  assert.equal((await get('portada?pantalla=cocina')).continuar,true);
  await post('admin',{bloqueados:{palabras:['guitarra']}});
  assert.equal((await get('portada?pantalla=cocina')).destacado,null);
});
test('OAuth de solo lectura se conserva si falta permiso. Edición explícita permite valorar, quitar, crear y guardar sin duplicar', async t => {
  const {get,post,autorizar,llamadas} = await entorno(t);
  assert.equal((await get('valoracion?id='+id)).valoracion,'none');
  assert.equal((await post('valorar',{id,valoracion:'like'})).status,403);
  assert.equal((await autorizar('denegar')).status,403);
  assert.equal((await get('estado')).edicion,false);
  assert.equal((await autorizar()).status,200);
  assert.equal((await get('estado')).edicion,true);
  assert.equal((await post('valorar',{id,valoracion:'like'},{origin:'https://otro.invalid'})).status,403);
  assert.equal((await post('valorar',{id,valoracion:'otro'})).status,400);
  for (const valoracion of ['like','dislike','none']) {
    assert.equal((await post('valorar',{id,valoracion})).status,200);
    assert.equal((await get('valoracion?id='+id)).valoracion,valoracion);
  }
  assert.equal((await post('crear-lista',{titulo:'Mi lista'})).status,200);
  assert.equal(llamadas.at(-1).datos.status.privacyStatus,'private');
  assert.equal((await post('guardar',{id,lista:'WL'})).status,400);
  assert.equal((await post('guardar',{id,lista:playlist})).status,200);
  assert.equal(llamadas.at(-1).datos.snippet.resourceId.videoId,id);
  assert.equal((await (await post('guardar',{id,lista:playlist})).json()).existia,true);
  assert.equal(llamadas.length,5);
});
test('Pantallas remotas requieren código de un solo uso y se pueden revocar', async t => {
  const {post,autorizar} = await entorno(t);
  await autorizar();
  const remoto = {'x-remota':1};
  const datos = {id,valoracion:'like'};
  assert.equal((await post('valorar',datos,remoto)).status,403);
  assert.equal((await post('codigo',{},remoto)).status,403);
  const {codigo} = await (await post('codigo')).json();
  const vinculo = await post('vincular',{codigo,pantalla:'sala'},remoto);
  assert.equal(vinculo.status,200);
  const cookie = vinculo.headers.get('set-cookie').split(';')[0];
  assert.equal((await post('vincular',{codigo},remoto)).status,403);
  assert.equal((await post('valorar',datos,{...remoto,cookie})).status,200);
  await post('revocar');
  assert.equal((await post('valorar',datos,{...remoto,cookie})).status,403);
});
