// Videoteca (módulo compartido): los videos de la colección de el usuario (carpetaVideos) con portada tipo Netflix.
// - Música: carpeta Musica/Música; cada artista es la primera subcarpeta (los videos pueden estar más adentro).
// - Videoteca: todo lo demás. La primera carpeta es la categoría (Series, Películas, Conciertos…); una carpeta dentro
//   de la categoría es un título con varios videos (serie, temporada, colección); un video suelto en la categoría es un título solo.
// - Miniaturas: la tablet saca un cuadro del propio video y lo sube (no hace falta ffmpeg en el PC). Se guardan en data/miniaturas.
// - Carátulas y sinopsis de TMDB (opcional, con la clave en config.videoteca.tmdb). Caché en data/tmdb.json.
// - Favoritos y listas de reproducción en data/videoteca.json.
// La página es /t/videoteca.html?pantalla=<vista>, lista para abrirse en la capa (iframe) de cualquier vista.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const MUSICA = /^m[uú]sica$/i;
const partesDe = (carpeta) => String(carpeta || '').split(/[\\/]+/).filter(Boolean);

// Clasifica un video por su carpeta relativa. Devuelve los campos que usa la página.
export function clasificar(v) {
  const p = partesDe(v.carpeta);
  if (p.length && MUSICA.test(p[0])) {
    return { grupo: 'musica', artista: p[1] || 'Sin artista', subcarpeta: p.slice(2).join(' › '), clave: 'a:' + (p[1] || 'Sin artista') };
  }
  const categoria = p[0] || 'Sin categoría';
  // Título: la carpeta dentro de la categoría (serie, colección); si el video está suelto en la categoría, es un título solo.
  const coleccion = p[1] || '';
  return { grupo: 'otros', categoria, coleccion, temporada: p.slice(2).join(' › '), clave: coleccion ? 'c:' + categoria + '/' + coleccion : 'v:' + v.id };
}

// Nombre limpio y año para buscar en TMDB: «La.Casa.De.Papel.(2017).1080p» → { nombre: 'La Casa De Papel', anio: 2017 }.
export function limpiarNombre(texto) {
  let t = String(texto || '').replace(/[._]+/g, ' ');
  const anio = (/\b(19[2-9]\d|20[0-4]\d)\b/.exec(t) || [])[1];
  t = t.replace(/[([{].*?[)\]}]/g, ' ')
    .replace(/\b(19[2-9]\d|20[0-4]\d)\b.*$/, ' ')
    .replace(/\b(1080p|720p|2160p|4k|x264|x265|h264|h265|hevc|web-?dl|webrip|bluray|brrip|dvdrip|hdtv|latino|castellano|subtitulado|dual|esp|spa|eng|temporada\s*\d+|season\s*\d+|s\d{1,2}(e\d{1,3})?)\b.*$/i, ' ')
    .replace(/\s+/g, ' ').trim();
  return { nombre: t || String(texto || '').trim(), anio: anio ? Number(anio) : null };
}

export function crearVideoteca({ dataDir, videos, discoOk, json, cuerpo, cfg = {}, traer = fetch, ahora = () => Date.now() }) {
  const dirMini = path.join(dataDir, 'miniaturas');
  fs.mkdirSync(dirMini, { recursive: true });
  const archivoDatos = path.join(dataDir, 'videoteca.json');
  const archivoTmdb = path.join(dataDir, 'tmdb.json');
  const leer = (a, vacio) => { try { return JSON.parse(fs.readFileSync(a, 'utf8')); } catch { return vacio; } };
  const escribir = (a, v) => { const t = a + '.tmp'; fs.writeFileSync(t, JSON.stringify(v, null, 1)); fs.renameSync(t, a); };
  const datos = () => Object.assign({ favoritos: [], listas: [] }, leer(archivoDatos, {}));

  // ---------------------------------------------------------- TMDB (opcional)
  const tmdb = leer(archivoTmdb, {});
  let tmdbOcupado = false;
  // El token va en data/tmdb-token.txt (data/ no se sube a git) o en config.videoteca.tmdb.
  const archivoToken = path.join(dataDir, 'tmdb-token.txt');
  const claveTmdb = () => { if (cfg.tmdb) return String(cfg.tmdb).trim(); try { return fs.readFileSync(archivoToken, 'utf8').trim(); } catch { return ''; } };
  async function pedirTmdb(ruta, params) {
    const clave = claveTmdb();
    const url = new URL('https://api.themoviedb.org/3' + ruta);
    Object.entries({ language: 'es-CO', ...params }).forEach(([k, v]) => url.searchParams.set(k, v));
    const headers = { Accept: 'application/json' };
    // Sirve el «API Read Access Token» (largo, empieza por eyJ) o la «API Key» corta.
    if (clave.startsWith('eyJ')) headers.Authorization = 'Bearer ' + clave; else url.searchParams.set('api_key', clave);
    const r = await traer(url, { headers, signal: AbortSignal.timeout(10000) });
    if (!r.ok) throw new Error('TMDB respondió ' + r.status);
    return r.json();
  }
  const IMG = 'https://image.tmdb.org/t/p/';
  async function buscarTmdb(t) {
    const { nombre, anio } = limpiarNombre(t.nombre);
    // Un título con varios videos suele ser serie; uno solo, película. Se prueba el otro tipo si no aparece.
    const orden = t.videos > 1 || /series?|novelas?|anime|podcast/i.test(t.categoria) ? ['tv', 'movie'] : ['movie', 'tv'];
    for (const tipo of orden) {
      const q = { query: nombre, include_adult: 'false' };
      if (anio) q[tipo === 'tv' ? 'first_air_date_year' : 'year'] = anio;
      const r = await pedirTmdb('/search/' + tipo, q);
      const x = (r.results || [])[0];
      if (!x) continue;
      return { id: x.id, tipo, nombre: x.title || x.name, original: x.original_title || x.original_name, sinopsis: x.overview || '',
        anio: Number(String(x.release_date || x.first_air_date || '').slice(0, 4)) || null, nota: x.vote_average ? Math.round(x.vote_average * 10) / 10 : null,
        poster: x.poster_path ? IMG + 'w342' + x.poster_path : '', fondo: x.backdrop_path ? IMG + 'w1280' + x.backdrop_path : '', buscado: nombre, en: ahora() };
    }
    return { nada: true, buscado: nombre, en: ahora() };
  }
  // Llena la caché de a un título por vez, sin bloquear la respuesta. Los no encontrados se reintentan a los 14 días.
  async function completarTmdb(titulos) {
    if (tmdbOcupado || !claveTmdb()) return;
    tmdbOcupado = true;
    try {
      for (const t of titulos) {
        const c = tmdb[t.clave];
        if (c && (!c.nada || ahora() - c.en < 14 * 86400_000)) continue;
        try { tmdb[t.clave] = await buscarTmdb(t); escribir(archivoTmdb, tmdb); }
        catch (e) { if (/401|403/.test(e.message)) break; }
        await new Promise((ok) => setTimeout(ok, 260));
      }
    } finally { tmdbOcupado = false; }
  }

  // ---------------------------------------------------------- catálogo
  async function catalogo() {
    const lista = (await videos()).map((v) => {
      const c = clasificar(v);
      // Nombre limpio del título (sin puntos, año ni calidad) para mostrarlo mientras no haya datos de TMDB.
      const l = c.grupo === 'otros' ? limpiarNombre(c.coleccion || v.titulo) : null;
      return { ...v, ...c, ...(l ? { nombreTitulo: l.nombre, anioTitulo: l.anio } : {}), mini: fs.existsSync(path.join(dirMini, v.id + '.jpg')) };
    });
    // Títulos de la videoteca (para TMDB): colecciones y videos sueltos.
    const titulos = new Map();
    for (const v of lista) {
      if (v.grupo !== 'otros') continue;
      const t = titulos.get(v.clave) || { clave: v.clave, nombre: v.coleccion || v.titulo, categoria: v.categoria, videos: 0 };
      t.videos++; titulos.set(v.clave, t);
    }
    completarTmdb([...titulos.values()]).catch(() => {});
    const meta = {};
    for (const k of titulos.keys()) if (tmdb[k] && !tmdb[k].nada) meta[k] = tmdb[k];
    const d = datos();
    return { videos: lista, meta, favoritos: d.favoritos, listas: d.listas, tmdb: !!claveTmdb() };
  }

  const claveValida = (c) => typeof c === 'string' && /^[vca]:.{1,300}$/.test(c);

  async function manejar(req, res, ruta) {
    if (!ruta.startsWith('/t/api/videoteca/')) return false;
    const sub = ruta.slice('/t/api/videoteca/'.length);
    const m = req.method;
    if (sub === 'catalogo' && m === 'GET') {
      if (!(await discoOk())) { json(res, 200, { disponible: false, videos: [], meta: {}, ...datos() }); return true; }
      json(res, 200, { disponible: true, ...(await catalogo()) }); return true;
    }
    let r = /^mini\/([0-9a-f]{16})$/.exec(sub);
    if (r && m === 'GET') {
      const a = path.join(dirMini, r[1] + '.jpg');
      if (!fs.existsSync(a)) { json(res, 404, { error: 'Sin miniatura.' }); return true; }
      res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=604800' });
      fs.createReadStream(a).pipe(res); return true;
    }
    if (r && m === 'POST') {
      // La tablet sube un JPEG pequeño sacado del propio video.
      if (!(await videos()).some((v) => v.id === r[1])) { json(res, 404, { error: 'Video no encontrado.' }); return true; }
      const trozos = []; let total = 0;
      for await (const c of req) { total += c.length; if (total > 600 * 1024) { json(res, 413, { error: 'Imagen muy grande.' }); return true; } trozos.push(c); }
      const buf = Buffer.concat(trozos);
      if (buf.length < 500 || buf[0] !== 0xff || buf[1] !== 0xd8) { json(res, 400, { error: 'No es un JPEG.' }); return true; }
      fs.writeFileSync(path.join(dirMini, r[1] + '.jpg'), buf);
      json(res, 200, { ok: true }); return true;
    }
    if (sub === 'favorito' && m === 'POST') {
      const b = await cuerpo(req);
      if (!claveValida(b.clave)) { json(res, 400, { error: 'Clave no válida.' }); return true; }
      const d = datos();
      d.favoritos = d.favoritos.filter((x) => x !== b.clave);
      if (b.si) d.favoritos.unshift(b.clave);
      escribir(archivoDatos, d); json(res, 200, { favoritos: d.favoritos, listas: d.listas }); return true;
    }
    if (sub === 'listas' && m === 'POST') {
      // { accion: crear {nombre, clave?} | agregar {lista, clave} | quitar {lista, clave} | borrar {lista} | renombrar {lista, nombre} }
      const b = await cuerpo(req);
      const d = datos();
      const l = d.listas.find((x) => x.id === b.lista);
      const nombre = String(b.nombre || '').trim().slice(0, 60);
      if (b.accion === 'crear') {
        if (!nombre) { json(res, 400, { error: 'Falta el nombre de la lista.' }); return true; }
        d.listas.push({ id: crypto.randomUUID().slice(0, 8), nombre, items: claveValida(b.clave) ? [b.clave] : [], creada: new Date(ahora()).toISOString() });
      } else if (!l) { json(res, 404, { error: 'Esa lista no existe.' }); return true; }
      else if (b.accion === 'agregar' && claveValida(b.clave)) { if (!l.items.includes(b.clave)) l.items.push(b.clave); }
      else if (b.accion === 'quitar') l.items = l.items.filter((x) => x !== b.clave);
      else if (b.accion === 'borrar') d.listas = d.listas.filter((x) => x !== l);
      else if (b.accion === 'renombrar' && nombre) l.nombre = nombre;
      else { json(res, 400, { error: 'Acción no válida.' }); return true; }
      escribir(archivoDatos, d); json(res, 200, { favoritos: d.favoritos, listas: d.listas }); return true;
    }
    return false;
  }
  return { manejar, catalogo };
}
