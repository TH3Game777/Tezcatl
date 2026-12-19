// Gimnasio · TVGym. La TV solo lee Ocelotl. Cimarrón usa el puente común de Tezcatl.
import path from 'node:path';
import fs from 'node:fs';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { randomUUID } from 'node:crypto';

const estaticos = new Set(['index.html', 'tv.css', 'tv.js', 'tv-nav.js', 'cimarron-tv.css', 'icon.svg']);
const lecturas = new Map([
  ['/entrenamiento/api/live', 'application/json'],
  ['/entrenamiento/api/live/events', 'text/event-stream'],
  ['/entrenamiento/assets/boxing-round-end-bell.mp3', 'audio/mpeg'],
  ['/entrenamiento/assets/muscle-map-front.png', 'image/png'],
  ['/entrenamiento/assets/muscle-map-back.png', 'image/png'],
  ['/entrenamiento/data/hevy-exercises.json', 'application/json']
]);
const ultima = '/tvgym/ultima-carrera';
const tipos = { '.mp4': 'video/mp4', '.png': 'image/png', '.jpg': 'image/jpeg' };

function ultimaCarrera(data) {
  const registros = data?.records || data?.activities;
  if (!Array.isArray(registros)) return null;
  let reciente = null;
  for (const r of registros) {
    if (!r || r.deleted) continue;
    const texto = [r.type, r.category, r.activity, r.activityType, r.sport, r.title, r.name].join(' ');
    if (!/run|correr|carrera|trote/i.test(texto) || /bici|bike|cycl|camin|walk/i.test(texto)) continue;
    const fecha = String(r.date || r.startDate || '');
    if (reciente && fecha <= reciente.date) continue;
    const duracion = String(r.time || r.duration || 0).split(':').reduce((n,x) => n * 60 + Number(x), 0);
    const distancia = Number(r.km || r.distanceKm || r.distance) || 0;
    reciente = {
      date: fecha.slice(0, 32), km: distancia > 200 ? distancia / 1000 : distancia,
      secs: Number(r.seconds) || duracion || 0, ascent: Number(r.ascent || r.elevationGain) || 0
    };
  }
  return reciente;
}

// Una solicitud al origen fijo por recurso. No reenviar cookies, cabeceras ni consultas de la TV.
async function leerOcelotl(req, res, base, ruta, json) {
  const carrera = ruta === ultima;
  const eventos = lecturas.get(ruta) === 'text/event-stream';
  const remoto = carrera ? '/entrenamiento/api/history' : ruta;
  const control = new AbortController();
  const cancelar = () => control.abort();
  const limite = setTimeout(cancelar, 8000);
  res.once('close', cancelar);
  try {
    const up = await fetch(new URL(remoto, base), {
      method: req.method, signal: control.signal, redirect: 'error',
      headers: { Accept: carrera ? 'application/json' : lecturas.get(ruta) }
    });
    if (!up.ok || (eventos && !up.headers.get('content-type')?.startsWith('text/event-stream'))) {
      await up.body?.cancel();
      return json(res, up.status === 404 ? 404 : 502, {error:'Recurso de Ocelotl no disponible.'});
    }
    if (req.method === 'HEAD') {
      res.writeHead(200, {'Content-Type': carrera ? 'application/json' : lecturas.get(ruta)});
      return res.end();
    }
    if (carrera) return json(res, 200, {ultima: ultimaCarrera(await up.json())});
    if (!up.body) return json(res, 502, {error:'Respuesta vacía de Ocelotl.'});
    res.writeHead(200, {'Content-Type':lecturas.get(ruta), 'Cache-Control':'no-store, no-transform'});
    if (eventos) {
      clearTimeout(limite);
      res.flushHeaders?.();
    }
    await pipeline(Readable.fromWeb(up.body), res);
  } catch {
    if (!res.destroyed && !res.headersSent) json(res, 502, {error:'Ocelotl no disponible.'});
    else if (!res.destroyed) res.destroy();
  } finally {
    clearTimeout(limite);
    res.off('close', cancelar);
  }
}

async function enviarDemo(req, res, archivo) {
  const {size} = await fs.promises.stat(archivo);
  let start = 0, end = size - 1;
  const headers = { 'Content-Type':tipos[path.extname(archivo)], 'Accept-Ranges':'bytes', 'Cache-Control':'private, max-age=604800' };
  const rango = req.headers.range;
  if (rango) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(rango);
    if (m?.[1]) {
      start = Number(m[1]);
      if (m[2]) end = Math.min(end, Number(m[2]));
    } else if (m?.[2]) start = Math.max(0, size - Number(m[2]));
    else start = size;
    if (start > end) {
      res.writeHead(416, {'Content-Range':'bytes */'+size});
      return res.end();
    }
    headers['Content-Range'] = 'bytes '+start+'-'+end+'/'+size;
  }
  headers['Content-Length'] = end - start + 1;
  res.writeHead(rango ? 206 : 200, headers);
  if (!size || req.method === 'HEAD') return res.end();
  await pipeline(fs.createReadStream(archivo,{start,end}),res);
}

async function descargarDemo(archivo, nombre) {
  const carpeta = nombre.endsWith('.mp4') ? 'exercise-assets' : 'exercise-thumbnails';
  const url = 'https://pump-app.s3.eu-west-2.amazonaws.com/'+carpeta+'/'+encodeURIComponent(nombre);
  const tmp = archivo+'.'+randomUUID()+'.part';
  await fs.promises.mkdir(path.dirname(archivo),{recursive:true});
  try {
    const r = await fetch(url,{signal:AbortSignal.timeout(20000),redirect:'error'});
    if (!r.ok || !r.body || !r.headers.get('content-type')?.startsWith(tipos[path.extname(nombre)])) {
      await r.body?.cancel();
      throw new Error('Demostración no disponible');
    }
    await pipeline(Readable.fromWeb(r.body), fs.createWriteStream(tmp,{flags:'wx'}));
    await fs.promises.rename(tmp,archivo);
  } finally {
    await fs.promises.rm(tmp,{force:true});
  }
}

export function crearGimnasio({ ajustes, cimarron, dataDir, enPruebas, estatico, json }) {
  const cache = path.join(dataDir,'gimnasio','hevy');
  const pendientes = new Map();
  let base;
  if (ajustes?.ocelotl) {
    const origen = new URL(ajustes.ocelotl);
    if (!['http:','https:'].includes(origen.protocol) || origen.username || origen.password ||
        origen.pathname !== '/' || origen.search || origen.hash) throw new Error('Origen de Ocelotl no válido.');
    base = origen.origin;
  }
  async function demo(req, res, raw) {
    let nombre;
    try { nombre = decodeURIComponent(raw); } catch { nombre = ''; }
    if (!/^[\w@.()-]{1,160}\.(mp4|png|jpg)$/.test(nombre) || nombre.includes('..')) {
      return json(res,400,{error:'Nombre de demostración no válido.'});
    }
    const archivo = path.join(cache,nombre);
    try {
      if (!fs.existsSync(archivo)) {
        if (enPruebas || ajustes?.descargarDemostraciones !== true || req.method === 'HEAD') {
          return json(res,404,{error:'Demostración sin copia local.'});
        }
        if (!pendientes.has(nombre)) {
          pendientes.set(nombre,descargarDemo(archivo,nombre).finally(() => pendientes.delete(nombre)));
        }
        await pendientes.get(nombre);
      }
      return await enviarDemo(req,res,archivo);
    } catch {
      if (!res.headersSent) json(res,404,{error:'Demostración no disponible.'});
      else res.destroy();
    }
  }
  return async function gimnasio(req,res,ruta) {
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    if (!['GET','HEAD'].includes(req.method)) {
      res.setHeader('Allow','GET, HEAD');
      return json(res,405,{error:'La pantalla del gimnasio solo admite lectura.'});
    }
    if (ruta === '/tvgym/health') return json(res,200,{ok:true,pantalla:'tvgym',ocelotlConfigurado:!!base,cimarronConfigurado:!!cimarron && new URL(cimarron).port !== '0'});
    if (ruta.startsWith('/tvgym/hevy/')) return demo(req,res,ruta.slice('/tvgym/hevy/'.length));
    if (lecturas.has(ruta) || ruta === ultima) {
      if (!base) return json(res,503,{error:'Ocelotl sin configurar.'});
      return leerOcelotl(req,res,base,ruta,json);
    }
    const recurso = ruta === '/tvgym' || ruta === '/tvgym/' ? 'index.html' : ruta.slice('/tvgym/'.length);
    if (!ruta.startsWith('/tvgym') || !estaticos.has(recurso)) return json(res,404,{error:'Recurso de gimnasio desconocido.'});
    return estatico(res,'/tvgym/'+recurso);
  };
}
