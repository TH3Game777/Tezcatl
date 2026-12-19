// Nesfliz · módulo servidor (arquitectura §8).
// Enruta /t/api/nesfliz/* (estado, catálogo, sesión y entrega) y hace de proxy de medios
// para /t/nesfliz-jf/* (streams, HLS e imágenes de Jellyfin, mismo origen). Se engancha a
// server.mjs con una línea en api() y otra en el manejador principal, como youtube.mjs.
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { crearSesionNesfliz } from './nesfliz-sesion.mjs';
import { crearNesflizJellyfin, PERFILES } from './nesfliz-jellyfin.mjs';
import { crearProgreso, creditosDeDuracion, marcasDeTitulo, siguienteDe } from './nesfliz-progreso.mjs';

const SALTOS = new Set(['connection', 'keep-alive', 'proxy-connection', 'transfer-encoding', 'upgrade', 'te', 'trailer', 'host', 'authorization']);
// Tipos de Jellyfin que NO son reproducibles (contenedores). Se ocultan de las filas de videos.
const NO_REPRODUCIBLE = new Set(['Folder', 'Series', 'Season', 'BoxSet', 'MusicArtist', 'MusicAlbum', 'Playlist', 'CollectionFolder', 'AudioBook']);

// Las agrupaciones virtuales se definen en nesfliz.seriesAnime de la configuración privada.
function slugAnime(nombre) { return String(nombre || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''); }

// Lugar de un video dentro del anime agrupado (17-12-2026): serie, lista de ids en orden
// (todas sus «temporadas» seguidas) y posición. null si el video no es de ese anime.
export function animeDe(itemId, series = []) {
  const id = String(itemId || '');
  for (const s of series) {
    const lista = s.temporadas.flatMap((t) => t.ids);
    const i = lista.indexOf(id);
    if (i >= 0) return { serie: s, slug: slugAnime(s.nombre), lista, i };
  }
  return null;
}

// Biblioteca a la que pertenece un archivo, por su ruta (12-12-2026). Jellyfin guarda en
// `Locations` las carpetas de cada biblioteca; se busca el prefijo más largo que coincida.
// Sirve para que «Continuar viendo» sea de cada categoría y no una sola lista global.
export function bibliotecaDeRuta(ruta, bibliotecas = []) {
  const limpia = (s) => String(s || '').replace(/\//g, '\\').toLowerCase().replace(/\\+$/, '');
  const p = limpia(ruta);
  if (!p) return '';
  let mejor = '', largo = -1;
  for (const l of bibliotecas || []) {
    for (const loc of (l && l.Locations) || []) {
      const c = limpia(loc);
      if (!c) continue;
      if ((p === c || p.startsWith(c + '\\')) && c.length > largo) { mejor = l.ItemId; largo = c.length; }
    }
  }
  return mejor;
}

// Item reducido para la UI: solo lo necesario para pintar una portada y reproducir.
function resumir(it, tipo, sub, extra) {
  return { Id: it.Id, Name: it.Name, Tipo: tipo, ImageTags: it.ImageTags || null, Sub: sub || '', ...(extra || {}) };
}

// Arma la vista de inicio (filas) de una biblioteca. Devuelve { tipo, filas }.
async function armarInicio(jf, lib, seriesAnime) {
  const tipo = lib.CollectionType || '';
  const nombre = lib.Name || '';
  if (tipo === 'movies') {
    const r = await jf.items(lib.ItemId, { tipo: 'Movie', limite: 500, ordenar: 'SortName' });
    const items = (r.Items || []).filter((it) => !NO_REPRODUCIBLE.has(it.Type))
      .map((it) => resumir(it, 'pelicula', it.ProductionYear ? String(it.ProductionYear) : ''));
    return { tipo: 'peliculas', filas: [{ titulo: nombre || 'Películas', items }] };
  }
  if (tipo === 'tvshows') {
    const r = await jf.items(lib.ItemId, { tipo: 'Series', limite: 300, ordenar: 'SortName' });
    const reales = (r.Items || []).filter((it) => it.Type === 'Series');
    // El anime («Series») aún no tiene Series reconocidas por Jellyfin: agrupación virtual como respaldo.
    // En cuanto se corten los videos largos en capítulos con estructura Serie/Temporada y se reescaneé,
    // Jellyfin las reconoce de verdad y esta rama se ignora automáticamente.
    if (!reales.length && nombre === 'Series' && seriesAnime.length) {
      const items = seriesAnime.map((s) => ({
        Id: 'anime:' + slugAnime(s.nombre), Name: s.nombre, Tipo: 'serie', Virtual: true, ImageTags: null,
        Sub: s.temporadas.reduce((n, t) => n + t.ids.length, 0) + ' video(s)'
      }));
      return { tipo: 'series', filas: [{ titulo: 'Anime', items }] };
    }
    const items = reales.map((it) => resumir(it, 'serie', it.ProductionYear ? String(it.ProductionYear) : ''));
    return { tipo: 'series', filas: [{ titulo: nombre || 'Series', items }] };
  }
  if (tipo === 'homevideos') {
    if (nombre === 'Música') return armarMusica(jf, lib.ItemId);
    const r = await jf.items(lib.ItemId, { tipo: 'Video', limite: 500, ordenar: 'SortName' });
    const items = (r.Items || []).filter((it) => !NO_REPRODUCIBLE.has(it.Type))
      .map((it) => resumir(it, 'video', ''));
    return { tipo: 'videos', filas: [{ titulo: nombre || 'Videos', items }] };
  }
  // Fallback para otros tipos de biblioteca.
  const t = { music: 'Audio', musicvideos: 'MusicVideo', photos: 'Photo', books: 'Book' }[tipo] || 'Video';
  const r = await jf.items(lib.ItemId, { tipo: t, limite: 500, ordenar: 'SortName' });
  const items = (r.Items || []).filter((it) => !NO_REPRODUCIBLE.has(it.Type))
    .map((it) => resumir(it, 'video', ''));
  return { tipo: 'videos', filas: [{ titulo: nombre || 'Videos', items }] };
}

// Vista de inicio de la música: populares (artistas con más videos), recientes, artistas y álbumes.
async function armarMusica(jf, musicaId) {
  const [artistasR, todasR, videosR] = await Promise.all([
    jf.items(musicaId, { tipo: 'Folder', recursivo: false, limite: 1000, ordenar: 'SortName' }),
    jf.items(musicaId, { tipo: 'Folder', recursivo: true, limite: 3000, ordenar: 'SortName', campos: 'ParentId' }),
    jf.items(musicaId, { tipo: 'Video', recursivo: true, limite: 3000, ordenar: 'DateCreated', desc: true, campos: 'ParentId' })
  ]);
  const artistas = artistasR.Items || [];
  const idsArtistas = new Set(artistas.map((a) => a.Id));
  const todas = todasR.Items || [];
  const porCarpeta = {};
  todas.forEach((f) => { porCarpeta[f.Id] = f; });
  const albumes = todas.filter((f) => idsArtistas.has(f.ParentId));
  const videos = videosR.Items || [];

  // video → artista: sube por ParentId hasta la carpeta de nivel artista (del listado no-recursivo).
  function artistaDe(v) {
    let f = porCarpeta[v.ParentId];
    while (f && !idsArtistas.has(f.Id)) f = porCarpeta[f.ParentId];
    return f && idsArtistas.has(f.Id) ? f : null;
  }
  const conteo = {};
  videos.forEach((v) => { const a = artistaDe(v); if (a) conteo[a.Id] = (conteo[a.Id] || 0) + 1; });

  const cuenta = (n) => n + (n === 1 ? ' video' : ' videos');
  const ES_COMODIN = /^(Carpetas originales|Otros)$/i;
  const populares = artistas.filter((a) => !ES_COMODIN.test(a.Name))
    .sort((a, b) => (conteo[b.Id] || 0) - (conteo[a.Id] || 0) || String(a.Name).localeCompare(String(b.Name), 'es'))
    .slice(0, 5).map((a) => resumir(a, 'artista', cuenta(conteo[a.Id] || 0)));
  const recientes = videos.slice(0, 5).map((v) => resumir(v, 'video', ''));
  const filasArtistas = artistas.slice().sort((a, b) => String(a.Name).localeCompare(String(b.Name), 'es'))
    .map((a) => resumir(a, 'artista', cuenta(conteo[a.Id] || 0)));
  const filasAlbumes = albumes.slice().sort((a, b) => String(a.Name).localeCompare(String(b.Name), 'es'))
    .map((al) => resumir(al, 'album', porCarpeta[al.ParentId] ? porCarpeta[al.ParentId].Name : ''));

  return {
    tipo: 'musica',
    filas: [
      { titulo: 'Más populares', items: populares },
      { titulo: 'Más recientes', items: recientes },
      { titulo: 'Artistas', items: filasArtistas },
      { titulo: 'Álbumes', items: filasAlbumes }
    ]
  };
}

// Título aleatorio para «🔀 Aleatorio», con su cola. La unidad de azar depende de la
// biblioteca seleccionada: Películas/Música → un título suelto; Series/Humor → UNA
// serie/comediante al azar y SUS episodios (no un capítulo suelto).
async function armarAleatorio(jf, lib, seriesAnime) {
  const tipo = lib.CollectionType || '';
  if (tipo === 'tvshows') {
    const serie = await serieAleatoria(jf, lib, seriesAnime);
    if (!serie) return { item: null, cola: [] };
    const eps = await episodiosSerie(jf, serie);
    if (!eps.length) return { item: null, cola: [] };
    return { item: resumir(eps[0], 'video', ''), cola: eps.map((it) => resumir(it, 'video', '')) };
  }
  const tipoItem = tipo === 'movies' ? 'Movie' : 'Video';
  let videos = (await jf.items(lib.ItemId, { tipo: tipoItem, limite: 3000 })).Items || [];
  videos = videos.filter((it) => !NO_REPRODUCIBLE.has(it.Type));
  barajar(videos);
  const cola = videos.slice(0, 200).map((it) => resumir(it, 'video', ''));
  return { item: cola[0] || null, cola };
}

function barajar(arr) {
  for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; }
  return arr;
}

// Elige una serie al azar: «Series» usa el agrupamiento virtual de anime; el resto
// (p. ej. Humor) usa las Series reales de Jellyfin (un comediante por serie).
async function serieAleatoria(jf, lib, seriesAnime) {
  const nombre = lib.Name || '';
  if (nombre === 'Series' && seriesAnime.length) {
    const s = seriesAnime[Math.floor(Math.random() * seriesAnime.length)];
    return s ? { Virtual: true, temporadas: s.temporadas } : null;
  }
  const r = await jf.items(lib.ItemId, { tipo: 'Series', limite: 300, ordenar: 'SortName' });
  const reales = (r.Items || []).filter((it) => it.Type === 'Series');
  if (!reales.length) return null;
  const s = reales[Math.floor(Math.random() * reales.length)];
  return { Virtual: false, Id: s.Id };
}

// Episodios de la serie elegida, en orden (temporada → capítulo), listos para reproducir.
async function episodiosSerie(jf, serie) {
  let eps;
  if (serie.Virtual) {
    const ids = serie.temporadas.flatMap((t) => t.ids);
    const porId = {};
    (await jf.itemsPorIds(ids)).forEach((it) => { porId[it.Id] = it; });
    eps = ids.map((id) => porId[id]).filter(Boolean);
  } else {
    const r = await jf.items(serie.Id, { tipo: 'Episode', recursivo: true, limite: 3000 });
    eps = (r.Items || []).slice().sort(ordenarEpisodios);
  }
  return eps.filter((it) => !NO_REPRODUCIBLE.has(it.Type));
}

function ordenarEpisodios(a, b) {
  const orden = (n) => (n != null ? n : 1e9);
  const sa = orden(a.ParentIndexNumber), sb = orden(b.ParentIndexNumber);
  if (sa !== sb) return sa - sb;
  const ea = orden(a.IndexNumber), eb = orden(b.IndexNumber);
  if (ea !== eb) return ea - eb;
  return String(a.Name || '').localeCompare(String(b.Name || ''), 'es');
}

function leerToken(dataDir) {
  try { return fs.readFileSync(path.join(dataDir, 'nesfliz-token.txt'), 'utf8').trim(); } catch { return ''; }
}

export function crearNesfliz({ dataDir, json, cuerpo, cfg = {}, traer = fetch, ahora = Date.now } = {}) {
  const url = cfg.url || 'http://127.0.0.1:0';
  const seriesAnime = Array.isArray(cfg.seriesAnime) ? cfg.seriesAnime : [];
  const token = cfg.token || leerToken(dataDir);
  const usuarioId = cfg.usuarioId || '';

  // Sesión global con persistencia atómica en data/nesfliz-sesion.json (§4.4).
  const archivoSesion = path.join(dataDir, 'nesfliz-sesion.json');
  const sesion = crearSesionNesfliz({
    guardar: (e) => { try { const t = archivoSesion + '.tmp'; fs.writeFileSync(t, JSON.stringify(e)); fs.renameSync(t, archivoSesion); } catch {} },
    cargar: () => { try { return JSON.parse(fs.readFileSync(archivoSesion, 'utf8')); } catch { return null; } }
  });

  const jf = crearNesflizJellyfin({ url, token, usuarioId, perfiles: PERFILES, ahora });

  // Memoria de reproducción y calificaciones (11-12-2026): datos/nesfliz-progreso.json y
  // datos/nesfliz-calificaciones.json. Independiente de la sesión global.
  const progreso = crearProgreso({ dataDir, ahora });

  // Metadatos de un título para saber si es película/capítulo, cuándo empiezan los créditos
  // y si cierra temporada o serie. Se cachean 10 minutos para no golpear Jellyfin en cada /play.
  const cacheMeta = new Map();
  const cacheSeries = new Map();
  const msDeTicks = (t) => Math.round((Number(t) || 0) / 10000);

  async function datosSerie(serieId) {
    const id = String(serieId || '');
    const c = cacheSeries.get(id);
    if (c && ahora() - c.t < 10 * 60_000) return c.valor;
    const [epsR, info, tempsR] = await Promise.all([
      jf.items(id, { tipo: 'Episode', recursivo: true, limite: 5000 }),
      jf.itemsPorIds([id]),
      jf.items(id, { tipo: 'Season', recursivo: false, limite: 100 })
    ]);
    const eps = (epsR.Items || []).slice().sort(ordenarEpisodios);
    const valor = {
      nombre: (info[0] && info[0].Name) || '',
      temporadas: tempsR.Items || [],
      eps: eps.map((e) => ({ Id: e.Id, Name: e.Name, index: e.IndexNumber, seasonIndex: e.ParentIndexNumber, SeasonId: e.SeasonId }))
    };
    cacheSeries.set(id, { t: ahora(), valor });
    return valor;
  }

  async function metaDe(itemId) {
    const id = String(itemId || '');
    const c = cacheMeta.get(id);
    if (c && ahora() - c.t < 10 * 60_000) return c.valor;
    const [it] = await jf.itemsPorIds([id], 'Chapters,RunTimeTicks,SeriesId,SeasonId,ParentIndexNumber,IndexNumber,Path');
    if (!it) return null;
    const duracionMs = msDeTicks(it.RunTimeTicks);
    const meta = {
      tipo: it.Type || '', nombre: it.Name || '', duracionMs, ruta: it.Path || '',
      creditosMs: creditosDeDuracion(duracionMs, it.Chapters)
    };
    // Anime agrupado por Nesfliz (17-12-2026): Jellyfin no le da serie, así que la serie,
    // el siguiente video, la intro y los créditos salen de la lista seriesAnime.
    const anime = it.SeriesId ? null : animeDe(id, seriesAnime);
    // Intro y créditos (15-12-2026): segmentos de Jellyfin si los hay; si no, capítulos.
    if (it.Type === 'Episode' || it.Type === 'Movie' || anime) {
      const segs = jf.segmentos ? await jf.segmentos(id) : [];
      const marcas = marcasDeTitulo({ duracionMs, capitulos: it.Chapters, segmentos: segs });
      meta.creditosMs = marcas.creditosMs;
      meta.creditosFuente = marcas.creditosFuente;
      meta.saltos = marcas.saltos;
    }
    if (it.Type === 'Episode' && it.SeriesId) {
      try {
        const s = await datosSerie(it.SeriesId);
        const idx = s.eps.findIndex((e) => e.Id === id);
        const numTemp = it.ParentIndexNumber != null ? Number(it.ParentIndexNumber) : null;
        // Jellyfin crea «temporadas fantasma» cuando la carpeta mezcla archivos: cada capítulo
        // puede tener su propio SeasonId aunque todos sean T1. La temporada real se busca por
        // número (ParentIndexNumber); si no hay número, se cae al SeasonId del capítulo.
        const temp = (numTemp != null ? s.temporadas.find((t) => t.IndexNumber != null && Number(t.IndexNumber) === numTemp) : null)
          || s.temporadas.find((t) => t.Id === it.SeasonId) || null;
        const mismo = numTemp != null ? s.eps.filter((e) => e.seasonIndex != null && Number(e.seasonIndex) === numTemp)
          : s.eps.filter((e) => e.SeasonId === it.SeasonId);
        meta.serieId = it.SeriesId;
        meta.serieNombre = s.nombre;
        meta.temporadaId = (temp && temp.Id) || it.SeasonId || '';
        meta.temporadaNombre = (temp && temp.Name) || '';
        meta.temporadaNumero = numTemp != null ? numTemp : (temp && temp.IndexNumber != null ? temp.IndexNumber : null);
        meta.episodioNumero = it.IndexNumber != null ? it.IndexNumber : null;
        meta.esUltimoDeTemporada = mismo.length ? mismo[mismo.length - 1].Id === id : idx === s.eps.length - 1;
        meta.esUltimoDeSerie = idx >= 0 ? idx === s.eps.length - 1 : false;
        // Capítulo siguiente (también cruza de temporada) para ofrecerlo en los créditos.
        const sig = siguienteDe(s.eps, id);
        if (sig) {
          meta.siguienteId = sig.Id;
          meta.siguienteNombre = sig.Name || '';
          meta.siguienteTemporada = sig.seasonIndex != null ? Number(sig.seasonIndex) : null;
          meta.siguienteEpisodio = sig.index != null ? Number(sig.index) : null;
        }
      } catch { /* sin datos de la serie: se guarda igual, sin temporada */ }
    }
    if (anime) {
      meta.serieId = 'anime:' + anime.slug;
      meta.serieNombre = anime.serie.nombre;
      // El siguiente que todavía exista en Jellyfin (un archivo movido se salta).
      const resto = anime.lista.slice(anime.i + 1);
      if (resto.length) {
        try {
          const porId = {};
          (await jf.itemsPorIds(resto)).forEach((x) => { porId[x.Id] = x; });
          const sig = resto.map((x) => porId[x]).find(Boolean);
          if (sig) {
            meta.siguienteId = sig.Id;
            meta.siguienteNombre = sig.Name || '';
            meta.siguienteTemporada = null;
            meta.siguienteEpisodio = null;
          }
        } catch { /* sin siguiente: el video se reproduce igual */ }
      }
    }
    cacheMeta.set(id, { t: ahora(), valor: meta });
    return meta;
  }

  // Añade la barra de progreso a una tarjeta (película, capítulo o serie con capítulo empezado).
  function adorno(it) {
    const p = progreso.de(it.Id) || (it.Tipo === 'serie' ? progreso.ultimoDeSerie(it.Id) : null);
    if (!p || !(p.duracionMs > 0) || !(p.posicionMs > 0)) return it;
    it.progreso = {
      posicionMs: p.posicionMs,
      porcentaje: Math.max(1, Math.min(100, Math.round((p.posicionMs / p.duracionMs) * 100)))
    };
    return it;
  }
  function adornarFilas(filas) { (filas || []).forEach((f) => (f.items || []).forEach(adorno)); }

  // Registro de decisiones de transcodificación (§6.4), con retención acotada.
  const archivoTranscode = path.join(dataDir, 'nesfliz-transcodificacion.json');
  function registrarTranscode(d) {
    try {
      let lista = [];
      try { lista = JSON.parse(fs.readFileSync(archivoTranscode, 'utf8')); } catch {}
      if (!Array.isArray(lista)) lista = [];
      lista.push({ en: new Date().toISOString(), ...d });
      const t = archivoTranscode + '.tmp';
      fs.writeFileSync(t, JSON.stringify(lista.slice(-500)));
      fs.renameSync(t, archivoTranscode);
    } catch {}
  }

  // Diagnóstico del reproductor de las pantallas (9-12-2026): cada pantalla manda sus eventos
  // (errores de <video> y hls.js, esperas, cierres, saltos) y quedan en una línea JSON por evento.
  // Se rota al pasar de 2 MB (queda una copia .1). Solo diagnóstico: no toca la sesión.
  const archivoDiag = path.join(dataDir, 'nesfliz-diagnostico.jsonl');
  function registrarDiagnostico(d, req) {
    try {
      const datos = d && typeof d === 'object' ? d : { valor: String(d) };
      let linea = JSON.stringify({ en: new Date().toISOString(), ip: (req.socket && req.socket.remoteAddress) || '', ...datos });
      if (linea.length > 6000) linea = JSON.stringify({ en: new Date().toISOString(), evento: String(datos.evento || ''), recortado: linea.slice(0, 5800) });
      try { if (fs.statSync(archivoDiag).size > 2 * 1024 * 1024) fs.renameSync(archivoDiag, archivoDiag.replace(/\.jsonl$/, '.1.jsonl')); } catch {}
      fs.appendFileSync(archivoDiag, linea + '\n');
    } catch {}
  }
  function leerDiagnostico(n) {
    try {
      const lineas = fs.readFileSync(archivoDiag, 'utf8').trim().split('\n').slice(-Math.min(Math.max(n, 1), 2000));
      return lineas.map((l) => { try { return JSON.parse(l); } catch { return { linea: l }; } });
    } catch { return []; }
  }

  async function manejar(req, res, ruta, url) {
    if (!ruta.startsWith('/t/api/nesfliz/')) return false;
    const sub = ruta.slice('/t/api/nesfliz/'.length);
    const m = req.method;

    if (sub === 'estado' && m === 'GET') {
      try {
        const s = await jf.salud();
        return json(res, 200, { jf: { ok: true, version: s.Version, servidor: s.ServerName }, sesion: sesion.estado() });
      } catch (e) {
        return json(res, 200, { jf: { ok: false, error: e.message }, sesion: sesion.estado() });
      }
    }

    if (sub === 'catalogo' && m === 'GET') {
      try {
        const libs = await jf.bibliotecas();
        // Omitir las bibliotecas con todas sus rutas ausentes.
        const existe = (p) => { try { return fs.existsSync(p); } catch { return true; } };
        const de = libs.filter((l) => l.CollectionType && l.CollectionType !== 'boxsets')
          .filter((l) => { const ps = l.Locations || []; return !ps.length || ps.some(existe); })
          .map((l) => ({ id: l.ItemId, nombre: l.Name, tipo: l.CollectionType }));
        return json(res, 200, { ok: true, bibliotecas: de });
      } catch (e) { return json(res, 502, { ok: false, error: e.message }); }
    }

    if (sub === 'inicio' && m === 'GET') {
      const id = url.searchParams.get('biblioteca') || '';
      if (!id) return json(res, 400, { error: 'Falta la biblioteca.' });
      try {
        const libs = await jf.bibliotecas();
        const lib = libs.find((l) => l.ItemId === id);
        if (!lib) return json(res, 404, { error: 'Biblioteca no encontrada.' });
        const vista = await armarInicio(jf, lib, seriesAnime);
        adornarFilas(vista.filas);
        return json(res, 200, { ok: true, ...vista });
      } catch (e) { return json(res, 502, { ok: false, error: e.message }); }
    }

    // Fila «Continuar viendo»: posiciones guardadas, con el capítulo exacto y sus datos
    // para que la tarjeta reanude en el sitio. Solo películas y capítulos (no música).
    if (sub === 'continuar' && m === 'GET') {
      try {
        // `biblioteca` limita la fila a una categoría (Humor, Series, Música…): cada pestaña
        // recuerda lo suyo. Sin el parámetro se devuelve la lista completa (diagnóstico).
        const filtro = url.searchParams.get('biblioteca') || '';
        const entradas = progreso.lista();
        if (!entradas.length) return json(res, 200, { ok: true, items: [] });
        const infos = await jf.itemsPorIds(entradas.map((e) => e.itemId), 'Path');
        const porId = {};
        infos.forEach((i) => { porId[i.Id] = i; });
        const libs = filtro ? await jf.bibliotecas().catch(() => []) : [];
        const items = entradas.map((e) => {
          const it = porId[e.itemId];
          if (!it) return null;
          if (filtro && bibliotecaDeRuta(it.Path, libs) !== filtro) return null;
          const minutos = Math.max(1, Math.round(((e.duracionMs || 0) - (e.posicionMs || 0)) / 60000));
          const cap = (e.serieNombre || '') + (e.temporadaNumero != null ? ' · T' + e.temporadaNumero : '') +
            (e.episodioNumero != null ? 'E' + e.episodioNumero : '');
          const item = resumir(it, it.Type === 'Movie' ? 'pelicula' : 'video', [cap, minutos + ' min'].filter(Boolean).join(' · '));
          item._continuar = true;
          item.SerieId = e.serieId || it.SeriesId || '';
          if (e.duracionMs > 0) {
            item.progreso = { posicionMs: e.posicionMs, porcentaje: Math.max(1, Math.min(100, Math.round((e.posicionMs / e.duracionMs) * 100))) };
          }
          return item;
        }).filter(Boolean).slice(0, 20);
        return json(res, 200, { ok: true, items });
      } catch (e) { return json(res, 502, { ok: false, error: e.message }); }
    }

    if (sub === 'serie' && m === 'GET') {
      const serieId = url.searchParams.get('serieId') || '';
      if (!serieId) return json(res, 400, { error: 'Falta serieId.' });
      try {
        if (serieId.startsWith('anime:')) {
          const slug = serieId.slice('anime:'.length);
          const s = seriesAnime.find((x) => slugAnime(x.nombre) === slug);
          if (!s) return json(res, 404, { error: 'Serie no encontrada.' });
          const temporadas = [];
          for (const t of s.temporadas) {
            const episodios = (await jf.itemsPorIds(t.ids)).map((it) => adorno(resumir(it, 'video', '')));
            temporadas.push({ Id: slug + ':t' + (temporadas.length + 1), Nombre: t.nombre, episodios });
          }
          return json(res, 200, { ok: true, nombre: s.nombre, temporadas });
        }
        const [tempsR, epsR] = await Promise.all([
          jf.items(serieId, { tipo: 'Season', recursivo: false, limite: 100 }),
          jf.items(serieId, { tipo: 'Episode', recursivo: true, limite: 3000 })
        ]);
        const orden = (n) => (n != null ? n : 1e9);
        const temporadas = (tempsR.Items || []).slice()
          .sort((a, b) => orden(a.IndexNumber) - orden(b.IndexNumber))
          .map((t) => ({ Id: t.Id, Nombre: t.Name || ('Temporada ' + (t.IndexNumber != null ? t.IndexNumber : '')), episodios: [] }));
        const porTemp = {};
        temporadas.forEach((t) => { porTemp[t.Id] = t; });
        (epsR.Items || []).forEach((e) => {
          const t = porTemp[e.SeasonId];
          if (t) t.episodios.push(resumir(e, 'video', e.IndexNumber != null ? String(e.IndexNumber) : '', { _orden: e.IndexNumber != null ? e.IndexNumber : 1e9 }));
        });
        temporadas.forEach((t) => {
          t.episodios.sort((a, b) => (a._orden || 1e9) - (b._orden || 1e9));
          t.episodios.forEach(adorno);
        });
        const info = await jf.itemsPorIds([serieId]);
        return json(res, 200, { ok: true, nombre: (info[0] && info[0].Name) || '', temporadas });
      } catch (e) { return json(res, 502, { ok: false, error: e.message }); }
    }

    if (sub === 'carpeta' && m === 'GET') {
      const carpetaId = url.searchParams.get('carpetaId') || '';
      if (!carpetaId) return json(res, 400, { error: 'Falta carpetaId.' });
      try {
        const [videosR, subR] = await Promise.all([
          jf.items(carpetaId, { tipo: 'Video', recursivo: false, limite: 2000, ordenar: 'SortName' }),
          jf.items(carpetaId, { tipo: 'Folder', recursivo: false, limite: 500, ordenar: 'SortName' })
        ]);
        const videos = (videosR.Items || []).filter((it) => !NO_REPRODUCIBLE.has(it.Type)).map((it) => resumir(it, 'video', ''));
        const subcarpetas = (subR.Items || []).map((it) => resumir(it, 'album', ''));
        const info = await jf.itemsPorIds([carpetaId]);
        return json(res, 200, { ok: true, nombre: (info[0] && info[0].Name) || '', videos, subcarpetas });
      } catch (e) { return json(res, 502, { ok: false, error: e.message }); }
    }

    if (sub === 'aleatorio' && m === 'GET') {
      const id = url.searchParams.get('biblioteca') || '';
      if (!id) return json(res, 400, { error: 'Falta la biblioteca.' });
      try {
        const libs = await jf.bibliotecas();
        const lib = libs.find((l) => l.ItemId === id);
        if (!lib) return json(res, 404, { error: 'Biblioteca no encontrada.' });
        return json(res, 200, { ok: true, ...(await armarAleatorio(jf, lib, seriesAnime)) });
      } catch (e) { return json(res, 502, { ok: false, error: e.message }); }
    }

    if (sub === 'diagnostico' && m === 'POST') {
      try { registrarDiagnostico(await cuerpo(req), req); return json(res, 200, { ok: true }); }
      catch (e) { return json(res, 400, { error: e.message }); }
    }
    if (sub === 'diagnostico' && m === 'GET') return json(res, 200, { ok: true, eventos: leerDiagnostico(Number(url.searchParams.get('n')) || 200) });

    if (sub === 'sesion' && m === 'GET') return json(res, 200, sesion.estado());

    if (sub === 'sesion' && m === 'POST') {
      try { return json(res, 200, sesion.mandar(await cuerpo(req))); }
      catch (e) { return json(res, 400, { error: e.message }); }
    }

    if (sub === 'play' && m === 'GET') {
      const itemId = url.searchParams.get('itemId') || '';
      const pantalla = url.searchParams.get('pantalla') || 'pc';
      if (!itemId) return json(res, 400, { error: 'Falta itemId.' });
      try {
        const d = await jf.playbackInfo(itemId, pantalla);
        // Archivo movido o borrado: Jellyfin lo
        // conserva en su base pero el archivo ya no está donde lo indexó. Mejor decirlo claro
        // que dejar el reproductor en negro.
        let meta = null;
        try { meta = await metaDe(itemId); } catch { /* el título se abre igual */ }
        if (meta && meta.ruta && !fs.existsSync(meta.ruta)) {
          return json(res, 404, {
            ok: false, error: 'El archivo de este video ya no está en su carpeta (¿se movió?).',
            ruta: meta.ruta
          });
        }
        if (d.metodo === 'transcode' || d.metodo === 'directstream') registrarTranscode({ pantalla, itemId, metodo: d.metodo, motivo: d.motivo, codec: d.codec, resolucion: d.resolucion });
        // Nombre del título y metadatos para reanudar/terminar: PlaybackInfo no los trae.
        // `progresoMs` es la última posición guardada de ESTE título (independiente de la sesión).
        const guardado = progreso.de(itemId);
        return json(res, 200, {
          ok: true, streamUrl: '/t/nesfliz-jf' + d.jfPath,
          nombre: (meta && meta.nombre) || '', meta,
          progresoMs: guardado ? guardado.posicionMs : 0,
          ...d
        });
      } catch (e) { return json(res, 502, { ok: false, error: e.message }); }
    }

    // Última posición por título. El cliente manda la posición y los metadatos que recibió
    // en /play; si no vienen (o el servidor se reinició), se reconstruyen desde Jellyfin.
    if (sub === 'progreso' && m === 'GET') return json(res, 200, { ok: true, items: progreso.lista() });
    if (sub === 'progreso' && m === 'POST') {
      try {
        const b = await cuerpo(req);
        if (!b || !b.itemId) return json(res, 400, { error: 'Falta itemId.' });
        let meta = b.meta && typeof b.meta === 'object' ? b.meta : null;
        if (!meta) { try { meta = await metaDe(b.itemId); } catch { /* queda sin metadatos */ } }
        const r = progreso.guardar(b.itemId, {
          posicionMs: b.posicionMs, duracionMs: b.duracionMs, terminado: b.terminado, meta
        });
        return json(res, 200, { ok: true, ...r });
      } catch (e) { return json(res, 400, { error: e.message }); }
    }

    if (sub === 'calificaciones/pendientes' && m === 'GET') {
      return json(res, 200, { ok: true, pendientes: progreso.pendientes() });
    }
    if (sub === 'calificacion' && m === 'POST') {
      try {
        const b = await cuerpo(req);
        if (!b || !b.pendienteId) return json(res, 400, { error: 'Falta pendienteId.' });
        const r = b.omitir ? progreso.omitir(b.pendienteId) : progreso.calificar(b.pendienteId, b.valor);
        return json(res, 200, { ok: true, ...r });
      } catch (e) { return json(res, 400, { error: e.message }); }
    }
    if (sub === 'calificaciones' && m === 'GET') {
      return json(res, 200, { ok: true, items: progreso.calificaciones(), pendientes: progreso.pendientes() });
    }

    return false;
  }

  // Proxy de medios: reenvía /t/nesfliz-jf/<resto> a Jellyfin con la API key en el encabezado.
  function proxyMedia(req, res, ruta) {
    // `ruta` llega como pathname (server.mjs recorta la consulta). Usar req.url para
    // conservar la cadena de consulta (MediaSourceId, PlaySessionId, codec…), sin la cual
    // Jellyfin rechaza el HLS de transcodificación con «mediaSourceId is required».
    const completo = (req.url || ruta || '');
    const i = completo.indexOf('/t/nesfliz-jf');
    const resto = (i >= 0 ? completo.slice(i + '/t/nesfliz-jf'.length) : ruta.slice('/t/nesfliz-jf'.length)) || '/';
    let destino;
    try { destino = new URL(resto, url); } catch { res.writeHead(400); return res.end(); }
    const cabeceras = { Authorization: 'MediaBrowser Token="' + token + '"' };
    for (const [k, v] of Object.entries(req.headers)) if (!SALTOS.has(k)) cabeceras[k] = v;
    cabeceras.host = destino.host;
    const arriba = http.request({ hostname: destino.hostname, port: destino.port, method: req.method, path: destino.pathname + destino.search, headers: cabeceras }, (up) => {
      const fuera = {};
      for (const [k, v] of Object.entries(up.headers)) if (!SALTOS.has(k)) fuera[k] = v;
      res.writeHead(up.statusCode || 502, fuera);
      up.pipe(res);
    });
    arriba.setTimeout(0);
    arriba.on('error', () => { if (!res.headersSent) res.writeHead(502, { 'Content-Type': 'application/json' }); res.end(); });
    res.on('close', () => { if (!res.writableEnded) arriba.destroy(); });
    req.pipe(arriba);
  }

  return { manejar, proxyMedia, sesion, jf, progreso };
}
