// Integración de Gimnasio. Solo usa el directorio de ensayo y servidores de este proceso.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const tmp = mkdtempSync(join(tmpdir(),'tvgym-'));
const recibidas = [];
const escuchar = async s => {
  await new Promise(resolve=>s.listen(0,'127.0.0.1',resolve));
  return 'http://127.0.0.1:'+s.address().port;
};
let caida = false;
const ocelotl = createServer((req,res)=>{
  recibidas.push({url:req.url,method:req.method,auth:req.headers.authorization,cookie:req.headers.cookie});
  if (caida) {res.writeHead(503);return res.end('info privada del origen');}
  if (req.url === '/entrenamiento/api/live/events') {
    res.writeHead(200,{'Content-Type':'text/event-stream'});
    return res.end('event: live\ndata: {"active":true,"rev":8}\n\nevent: ping\ndata: {"serverNow":1234}\n\n');
  }
  if (req.url === '/entrenamiento/api/history') {
    return res.end(JSON.stringify({records:[
      {activity:'running',date:'2026-01-01',km:3},
      {type:'Carrera',date:'2026-01-03',distance:5000,duration:'25:00',elevationGain:23,notes:'privado'},
      {activity:'Ciclismo',date:'2026-01-04'},{type:'Run',date:'2026-01-05',deleted:true}
    ]}));
  }
  if (req.url === '/entrenamiento/api/live') return res.end(JSON.stringify({active:true,stale:true,rev:8,live:{name:'Fuerza'}}));
  res.end('muestra');
});
const origen = await escuchar(ocelotl);
const configPath = join(tmp,'config.json');
process.env.TEZCATL_PRUEBA='1';
process.env.TEZCATL_DATA_DIR=tmp;
process.env.TEZCATL_CONFIG=configPath;
const config = {gimnasio:{ocelotl:origen,descargarDemostraciones:true},nesfliz:{url:origen,usuarioId:'prueba',token:'prueba'}};
writeFileSync(configPath,JSON.stringify(config));
const {servidor}=await import('../App/server.mjs');
const base=await escuchar(servidor);
const get=(ruta,opciones)=>fetch(base+ruta,opciones);
after(()=>{
  servidor.close(); ocelotl.close();
  rmSync(tmp,{recursive:true,force:true,maxRetries:3});
});

test('Gimnasio figura una vez, abre con ambas rutas y sirve todos sus recursos',async()=>{
  const salud=await (await get('/salud')).json();
  assert.equal(salud.pantallas.length,7);
  assert.equal(salud.pantallas[6],'tvgym');
  const inicio=await (await get('/')).text();
  assert.equal(inicio.match(/href="\/tvgym"/g).length,1);
  const html=await (await get('/tvgym')).text();
  assert.equal(await (await get('/tvgym/')).text(),html);
  assert.match(html,/Gimnasio · Tezcatl/);
  assert.match(html,/data-src="\/app\/"/);
  for(const file of ['icon.svg','tv.css','tv-nav.js','tv.js','cimarron-tv.css']){
    const r=await get('/tvgym/'+file);
    assert.equal(r.status,200);
    assert.ok((await r.text()).length>100);
  }
  const estado=await (await get('/tvgym/health')).json();
  assert.deepEqual(estado,{ok:true,pantalla:'tvgym',ocelotlConfigurado:true,cimarronConfigurado:false});
  assert.equal((await get('/tvgym/desconocido')).status,404);
});

test('Gimnasio no recibe el parte personal ni los avisos generales de Alfred',async()=>{
  const r=await (await get('/t/api/nucleo?pantalla=tvgym')).json();
  assert.deepEqual(Object.keys(r).sort(),['ahora','avisos','pantalla']);
  assert.deepEqual(r.avisos,[]);
});

test('Se bloquean escritura, historial completo y mediciones antes de contactar a Ocelotl',async()=>{
  const n=recibidas.length;
  for (const method of ['POST','PUT','PATCH','DELETE']) {
    const r=await get('/entrenamiento/api/live',{method,body:'{}'});
    assert.equal(r.status,405);
    assert.equal(r.headers.get('allow'),'GET, HEAD');
  }
  for(const ruta of ['/entrenamiento','/entrenamiento/api/history','/entrenamiento/api/body-measurements','/entrenamiento/api/config','/entrenamiento/assets/otro.png']){
    assert.equal((await get(ruta)).status,404);
  }
  assert.equal(recibidas.length,n);
});

test('Señal antigua conserva la sesión. No se reenvían parámetros, autorización ni cookies',async()=>{
  const r=await get('/entrenamiento/api/live?otro=7',{headers:{Cookie:'prueba=1',Authorization:'prueba'}});
  assert.equal(r.status,200);
  assert.match(r.headers.get('cache-control'),/no-store/);
  const data=await r.json();
  assert.equal(data.active,true);
  assert.equal(data.stale,true);
  assert.deepEqual(recibidas.at(-1),{url:'/entrenamiento/api/live',method:'GET',cookie:undefined,auth:undefined});
});

test('Eventos de sesión y pulso conservan el formato del canal',async()=>{
  const r=await get('/entrenamiento/api/live/events');
  assert.equal(r.headers.get('content-type'),'text/event-stream');
  assert.match(await r.text(),/event: live\ndata: .*"rev":8.*\n\nevent: ping\n/);
});

test('Última carrera sin exponer el resto del historial, notas ni registros borrados',async()=>{
  const r=await get('/tvgym/ultima-carrera');
  assert.deepEqual(await r.json(),{ultima:{date:'2026-01-03',km:5,secs:1500,ascent:23}});
});

test('Mapa, campana y catálogo se limitan a los recursos de la rutina',async()=>{
  for (const f of ['assets/muscle-map-front.png','assets/muscle-map-back.png','assets/boxing-round-end-bell.mp3','data/hevy-exercises.json']) {
    const r=await get('/entrenamiento/'+f);
    assert.equal(r.status,200);
    assert.equal(await r.text(),'muestra');
  }
});

test('Una incidencia de Ocelotl no se presenta como fin de sesión y permite recuperar la señal',async()=>{
  caida=true;
  try {
    const r=await get('/entrenamiento/api/live');
    assert.equal(r.status,502);
    assert.deepEqual(await r.json(),{error:'Recurso de Ocelotl no disponible.'});
    assert.equal((await get('/tvgym')).status,200);
  } finally { caida=false; }
  assert.equal((await (await get('/entrenamiento/api/live')).json()).active,true);
});

test('Caché privada de ejecución. Rangos, consulta HEAD y archivos ausentes sin descargas',async()=>{
  const dir=join(tmp,'gimnasio','hevy');
  mkdirSync(dir,{recursive:true});
  writeFileSync(join(dir,'ejercicio.mp4'),'0123456789');
  const ruta='/tvgym/hevy/ejercicio.mp4';
  const r=await get(ruta,{headers:{range:'bytes=2-5'}});
  assert.equal(r.status,206);
  assert.equal(r.headers.get('content-range'),'bytes 2-5/10');
  assert.equal(await r.text(),'2345');
  assert.equal(await (await get(ruta,{headers:{range:'bytes=-2'}})).text(),'89');
  assert.equal((await get(ruta,{headers:{range:'bytes=12-'}})).status,416);
  const head=await get(ruta,{method:'HEAD'});
  assert.equal(head.headers.get('content-length'),'10');
  assert.equal(await head.text(),'');
  assert.equal((await get('/tvgym/hevy/ausente.jpg')).status,404);
  assert.equal((await get('/tvgym/hevy/carpeta%2Fejercicio.mp4')).status,400);
});
