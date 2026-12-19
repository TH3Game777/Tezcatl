// Tezcatl · YouTube: módulo compartido por todas las pantallas (pedido por el usuario el 26-11-2026).
// - Navegación con su cuenta de Google por la YouTube Data API v3 (gratis, cuota diaria): búsqueda,
//   suscripciones, novedades de sus canales (por los RSS públicos, sin gastar cuota), sus listas y «Me gusta».
// - Historial propio en data/youtube-historial.json: link, título, canal, fechas, progreso. Se llena con lo que
//   se ve en Tezcatl y con el importador de Google Takeout (manual o revisando una carpeta cada pocas horas).
// - Los videos que no permiten verse incrustados se marcan (status.embeddable) para mostrar «Ver en YouTube».
// La autorización se hace UNA vez desde el PC (http://127.0.0.1:4195/t/api/youtube/conectar): Google solo
// acepta direcciones de loopback para clientes OAuth tipo «App de escritorio». El permiso queda en
// data/youtube-token.json y todas las pantallas usan la API a través del PC. Node puro, sin dependencias.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { leerTakeout } from './takeout.mjs';
import { componerPortada, editarPreferencias, revision, valoresIniciales } from './youtube-portada.mjs';

const ALCANCE = 'https://www.googleapis.com/auth/youtube.readonly';
const EDICION = 'https://www.googleapis.com/auth/youtube.force-ssl';
const API = 'https://www.googleapis.com/youtube/v3/';
const PANTALLAS = ['cocina', 'comedor', 'sala', 'tvsnes', 'tvviejo', 'tvhabitacion', 'pc'];
const miniatura = (id) => `https://i.ytimg.com/vi/${id}/mqdefault.jpg`;
const enlace = (id) => `https://www.youtube.com/watch?v=${id}`;
const segundosIso = (d) => { const m = /P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/.exec(d || ''); return m ? (+m[1] || 0) * 86400 + (+m[2] || 0) * 3600 + (+m[3] || 0) * 60 + (+m[4] || 0) : 0; };
const minuto = (iso) => String(iso).slice(0, 16);
const texto = (v, max = 300) => String(v == null ? '' : v).slice(0, max);

export function crearYoutube({ dataDir, cfg = {}, puerto = 4195, json, cuerpo, esLocal, avisar = () => {}, ahora = () => Date.now(), traer = fetch }) {
  const archivoHist = path.join(dataDir, 'youtube-historial.json');
  const archivoToken = path.join(dataDir, 'youtube-token.json');
  const leerArchivo = (a, vacio) => { try { return JSON.parse(fs.readFileSync(a, 'utf8')); } catch { return vacio; } };
  const escribir = (a, v) => { const t = a + '.tmp'; fs.writeFileSync(t, JSON.stringify(v)); fs.renameSync(t, a); };

  // ---------------------------------------------------------- ajustes de administración (data/youtube-admin.json)
  // Qué se muestra y qué no, por pantalla o global. Se administra desde el PC en /t/youtube-admin.html.
  const archivoAdmin = path.join(dataDir, 'youtube-admin.json');
  const AJUSTES_DEFECTO = {
    pestanas: { novedades: true, suscripciones: true, listas: true, historial: true, buscar: true },
    pestanasPantalla: {}, // { cocina: { buscar: false }, ... } solo lo que difiera del global
    inicio: '',           // vista inicial (novedades | historial | suscripciones | listas | buscar); vacío = automático
    safeSearch: 'none',   // none | moderate | strict
    region: 'CO', idioma: 'es', novedadesMinimo: 180, // segundos mínimos en Novedades (0 = todo)
    ocultarMusica: true, ocultarNoEmbebible: false,
    bloqueados: { canales: [], palabras: [] }
  };
  const PESTANAS = Object.keys(AJUSTES_DEFECTO.pestanas);
  const ajustes = { ...AJUSTES_DEFECTO, pestanas: { ...AJUSTES_DEFECTO.pestanas }, pestanasPantalla: {}, bloqueados: { canales: [], palabras: [] } };
  function aplicarAjustes(nuevo) {
    for (const k of Object.keys(nuevo || {})) {
      const v = nuevo[k];
      if (v && typeof v === 'object' && !Array.isArray(v) && ajustes[k] && typeof ajustes[k] === 'object' && !Array.isArray(ajustes[k])) ajustes[k] = { ...ajustes[k], ...v };
      else ajustes[k] = v;
    }
  }
  aplicarAjustes(leerArchivo(archivoAdmin, {}));
  const guardarAjustes = () => escribir(archivoAdmin, ajustes);
  const archivoPreferencias = path.join(dataDir, 'youtube-preferencias.json');
  let preferencias = editarPreferencias(valoresIniciales, leerArchivo(archivoPreferencias, {}));
  const archivoPantallas = path.join(dataDir, 'youtube-pantallas.json');
  let vinculadas = leerArchivo(archivoPantallas, {});
  let vinculacion;
  const huella = s => crypto.createHash('sha256').update(s).digest('hex');
  function auditar(accion, origen, resultado) {
    fs.appendFileSync(path.join(dataDir, 'youtube-auditoria.jsonl'), JSON.stringify({ en: new Date(ahora()).toISOString(), accion, origen, resultado }) + '\n');
  }

  // ---------------------------------------------------------- historial (en memoria, se guarda cada 20 s si cambió)
  const hist = Object.assign({ videos: {}, busquedas: [], importaciones: [], takeoutVisto: {} }, leerArchivo(archivoHist, {}));
  let sucio = false;
  const marcar = () => { sucio = true; };
  function guardarYa() { if (sucio) { escribir(archivoHist, hist); sucio = false; } }
  const reloj = setInterval(guardarYa, 20_000); reloj.unref?.();
  process.once('exit', guardarYa);

  function entrada(id) {
    return hist.videos[id] || (hist.videos[id] = { id, titulo: '', canal: '', canalId: '', vistas: [], ultimaVez: '', segundos: 0, duracion: 0, terminado: false, fuentes: {} });
  }
  function agregarVista(e, iso) {
    const k = minuto(iso);
    if (e.vistas.some((v) => minuto(v) === k)) return false;
    e.vistas.push(iso); e.vistas.sort().reverse();
    if (e.vistas.length > 200) e.vistas.length = 200;
    if (!e.ultimaVez || iso > e.ultimaVez) e.ultimaVez = iso;
    return true;
  }
  const progreso = (id) => { const e = hist.videos[id]; return e && (e.segundos || e.terminado) ? { segundos: e.segundos, duracion: e.duracion, terminado: e.terminado } : null; };
  const publico = (e) => ({ id: e.id, titulo: e.titulo || '(sin título)', canal: e.canal, canalId: e.canalId, url: enlace(e.id), miniatura: miniatura(e.id),
    ultimaVez: e.ultimaVez, veces: e.vistas.length, segundos: e.segundos, duracion: e.duracion, terminado: e.terminado,
    fuentes: Object.keys(e.fuentes), embebible: e.embebible ?? null, musica: !!e.musica, pantalla: e.pantalla || '' });

  function registrarVisto(b, fuente = 'tezcatl') {
    const id = /^[\w-]{11}$/.test(b.id || '') ? b.id : null;
    if (!id) throw new Error('Falta el id del video.');
    const e = entrada(id);
    if (b.titulo) e.titulo = texto(b.titulo);
    if (b.canal) e.canal = texto(b.canal, 120);
    if (/^UC[\w-]{22}$/.test(b.canalId || '')) e.canalId = b.canalId;
    if (typeof b.embebible === 'boolean') e.embebible = b.embebible;
    const n = new Date(ahora()).toISOString();
    // Una vista nueva si es la primera o pasó media hora desde la anterior; si no, solo se actualiza el progreso.
    // b.sinVista: solo se anota un dato (p. ej. que no permite incrustarse) sin contarlo como visto.
    if (b.sinVista) { marcar(); return publico(e); }
    if (!e.ultimaVez || ahora() - Date.parse(e.ultimaVez) > 30 * 60_000) { agregarVista(e, n); e.fuentes[fuente] = (e.fuentes[fuente] || 0) + 1; }
    else e.ultimaVez = n;
    const seg = Math.max(0, Number(b.segundos) || 0), dur = Math.max(0, Number(b.duracion) || 0);
    if (dur) e.duracion = Math.round(dur);
    if (b.segundos !== undefined) { e.segundos = Math.round(seg); e.terminado = e.duracion > 0 && seg / e.duracion > 0.92; }
    if (PANTALLAS.includes(b.pantalla)) e.pantalla = b.pantalla;
    marcar();
    return publico(e);
  }
  function anotarBusqueda(q, en = new Date(ahora()).toISOString()) {
    if (hist.busquedas.some((x) => x.texto === q && minuto(x.en) === minuto(en))) return false;
    hist.busquedas.push({ texto: texto(q, 200), en });
    return true;
  }

  // ---------------------------------------------------------- importador de Takeout
  function importar(ruta) {
    if (!ruta || !fs.existsSync(ruta)) throw new Error('No encuentro esa ruta en el PC: ' + ruta);
    const t = leerTakeout(ruta);
    let nuevas = 0, videosNuevos = 0, busq = 0;
    for (const v of t.vistos) {
      if (!hist.videos[v.id]) videosNuevos++;
      const e = entrada(v.id);
      if (!e.titulo && v.titulo) e.titulo = texto(v.titulo);
      if (!e.canal && v.canal) e.canal = texto(v.canal, 120);
      if (!e.canalId && v.canalId) e.canalId = v.canalId;
      if (v.musica) e.musica = true;
      if (agregarVista(e, v.en)) { nuevas++; e.fuentes.takeout = (e.fuentes.takeout || 0) + 1; }
    }
    for (const b of t.busquedas) if (anotarBusqueda(b.texto, b.en)) busq++;
    hist.busquedas.sort((a, b) => (a.en < b.en ? 1 : -1));
    if (hist.busquedas.length > 20000) hist.busquedas.length = 20000;
    const fechas = t.vistos.map((v) => v.en).sort();
    const resumen = { en: new Date(ahora()).toISOString(), ruta, archivos: t.archivos, vistasLeidas: t.vistos.length, vistasNuevas: nuevas, videosNuevos, busquedasNuevas: busq,
      desde: fechas[0] || null, hasta: fechas[fechas.length - 1] || null };
    hist.importaciones.unshift(resumen); hist.importaciones.length = Math.min(hist.importaciones.length, 50);
    marcar(); guardarYa();
    return resumen;
  }
  // Revisión periódica: si cfg.takeout es una carpeta, cada archivo nuevo de Takeout que aparezca ahí se importa solo.
  function revisarCarpeta() {
    const dir = cfg.takeout;
    if (!dir) return [];
    let ents; try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return []; }
    const hechos = [];
    for (const e of ents) {
      const p = path.join(dir, e.name);
      if (!(e.isDirectory() || /\.zip$/i.test(e.name) || /(historial|history).*\.(json|html)$/i.test(e.name))) continue;
      let st; try { st = fs.statSync(p); } catch { continue; }
      const firma = String(Math.round(st.mtimeMs));
      if (hist.takeoutVisto[p] === firma) continue;
      try { hechos.push(importar(p)); } catch (err) { hechos.push({ ruta: p, error: err.message }); }
      hist.takeoutVisto[p] = firma; marcar();
    }
    guardarYa();
    return hechos;
  }
  if (cfg.takeout && !process.env.TEZCATL_PRUEBA) {
    setTimeout(revisarCarpeta, 15_000).unref?.();
    setInterval(revisarCarpeta, (cfg.revisarTakeoutHoras || 6) * 3600_000).unref?.();
  }

  // ---------------------------------------------------------- OAuth con Google (cliente «App de escritorio», loopback)
  // Las credenciales pueden ir en tezcatl.config.json → youtube.clienteId/clienteSecreto o, mejor (no queda en git),
  // en data/google-cliente.json: el mismo JSON que Google deja descargar al crear el cliente OAuth.
  if (!cfg.clienteId) {
    const g = leerArchivo(path.join(dataDir, 'google-cliente.json'), null);
    const c = g && (g.installed || g.web);
    if (c?.client_id) cfg = { ...cfg, clienteId: c.client_id, clienteSecreto: c.client_secret };
  }
  let token = leerArchivo(archivoToken, null);
  const pendientes = new Map(); // state → { verificador, redirect }
  const configurado = () => !!(cfg.clienteId && cfg.clienteSecreto);
  // Mientras la app de Google esté «en prueba», Google retira el permiso a los 7 días. Se detecta (invalid_grant),
  // se guarda como vencido, las pantallas muestran cómo reconectar y Alfred lo avisa una vez.
  const SIETE_DIAS = 7 * 86400_000;
  const enlaceConectar = `http://127.0.0.1:${puerto}/t/api/youtube/conectar`;
  const errVencido = () => Object.assign(new Error('El permiso de YouTube venció (Google lo pide cada 7 días mientras la app esté en prueba). En el PC abra ' + enlaceConectar), { codigo: 401, vencido: true });
  function marcarVencido() {
    if (token?.vencido) return;
    token = { ...token, vencido: true, vencioEn: new Date(ahora()).toISOString(), access_token: null };
    escribir(archivoToken, token);
    cache.clear();
    try { avisar('El permiso de YouTube venció, señor. Para renovarlo abra ' + enlaceConectar + ' en el PC (toma un minuto).'); } catch {}
  }
  function vigencia() {
    if (!token?.refresh_token) return {};
    if (token.vencido) return { vencido: true, vencioEn: token.vencioEn };
    const vence = cfg.enPrueba === false || !token.desde ? null : new Date(Date.parse(token.desde) + SIETE_DIAS).toISOString();
    return { vence, porVencer: !!vence && Date.parse(vence) - ahora() < 86400_000 };
  }
  async function acceso() {
    if (!token?.refresh_token) return null;
    if (token.vencido) throw errVencido();
    if (token.access_token && token.expira > ahora() + 60_000) return token.access_token;
    const r = await traer('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, signal: AbortSignal.timeout(10000),
      body: new URLSearchParams({ client_id: cfg.clienteId, client_secret: cfg.clienteSecreto, refresh_token: token.refresh_token, grant_type: 'refresh_token' }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      if (j.error === 'invalid_grant') { marcarVencido(); throw errVencido(); }
      throw new Error('Google no renovó el permiso: ' + (j.error_description || j.error || r.status));
    }
    token = { ...token, scope: token.scope === EDICION && (!j.scope || j.scope.split(/\s+/).includes(EDICION)) ? EDICION : ALCANCE, access_token: j.access_token, expira: ahora() + (j.expires_in || 3600) * 1000 };
    escribir(archivoToken, token);
    return token.access_token;
  }

  if (!process.env.TEZCATL_PRUEBA) {
    const revisar = () => { if (token?.refresh_token && !token.vencido) { if (token.access_token) token.expira = 0; acceso().catch(() => {}); } };
    setTimeout(revisar, 20_000).unref?.();
    setInterval(revisar, 3 * 3600_000).unref?.();
  }

  // ---------------------------------------------------------- llamadas a la API (con caché en memoria)
  const cache = new Map();
  async function yt(recurso, params, { minutos = 30, cuenta = false } = {}) {
    const clave = recurso + '?' + new URLSearchParams(params);
    const c = cache.get(clave);
    if (c && ahora() - c.t < minutos * 60_000) return c.v;
    const at = await acceso();
    const qs = new URLSearchParams(params);
    if (!at) {
      if (cuenta || !cfg.apiKey) throw Object.assign(new Error(configurado() ? 'Falta autorizar tu cuenta de Google: abre http://127.0.0.1:' + puerto + '/t/api/youtube/conectar en el PC.' : 'Faltan las credenciales de Google (data/google-cliente.json).'), { codigo: 409 });
      qs.set('key', cfg.apiKey);
    }
    const r = await traer(API + recurso + '?' + qs, { headers: at ? { Authorization: 'Bearer ' + at } : {}, signal: AbortSignal.timeout(10000) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      const razon = j.error?.errors?.[0]?.reason || '';
      if (/quota/i.test(razon)) throw new Error('Se acabó la cuota diaria de YouTube (se renueva a las 2 a. m. hora de Colombia).');
      throw new Error('YouTube respondió ' + r.status + (j.error?.message ? ': ' + j.error.message : ''));
    }
    cache.set(clave, { t: ahora(), v: j });
    if (cache.size > 500) cache.delete(cache.keys().next().value);
    return j;
  }
  // Completa una lista de ids con duración, canal y si permite incrustarse (1 unidad de cuota por cada 50).
  async function detalles(ids) {
    const unicos = [...new Set(ids.filter(Boolean))];
    const mapa = new Map();
    for (let i = 0; i < unicos.length; i += 50) {
      const j = await yt('videos', { part: 'snippet,contentDetails,status', id: unicos.slice(i, i + 50).join(','), maxResults: 50 }, { minutos: 360 });
      for (const v of j.items || []) mapa.set(v.id, v);
    }
    return unicos.map((id) => {
      const v = mapa.get(id);
      if (!v) return null; // privado o eliminado
      const s = v.snippet || {};
      const out = { id, titulo: s.title, canal: s.channelTitle, canalId: s.channelId, miniatura: s.thumbnails?.medium?.url || miniatura(id), portada: s.thumbnails?.maxres?.url || s.thumbnails?.standard?.url || s.thumbnails?.high?.url, url: enlace(id),
        publicado: s.publishedAt, duracion: segundosIso(v.contentDetails?.duration), embebible: v.status?.embeddable !== false,
        vivo: s.liveBroadcastContent === 'live', progreso: progreso(id) };
      if (hist.videos[id] && hist.videos[id].embebible !== out.embebible) { hist.videos[id].embebible = out.embebible; marcar(); }
      return out;
    }).filter(Boolean);
  }

  // ---------------------------------------------------------- administración: filtros y pestañas efectivas
  const pestanasPara = (pantalla) => ({ ...ajustes.pestanas, ...(ajustes.pestanasPantalla[pantalla] || {}) });
  const filtrar = (videos) => {
    const b = ajustes.bloqueados || {};
    const canales = new Set((b.canales || []).map((s) => String(s).toLowerCase()));
    const palabras = (b.palabras || []).map((s) => String(s).toLowerCase()).filter(Boolean);
    return videos.filter((v) => {
      if (canales.has(String(v.canalId || '').toLowerCase())) return false;
      if (palabras.length && palabras.some((p) => (v.titulo + ' ' + v.canal).toLowerCase().includes(p))) return false;
      if (ajustes.ocultarNoEmbebible && v.embebible === false) return false;
      return true;
    });
  };
  const normalizarAjustes = (entrada) => {
    const e = entrada || {};
    const out = {};
    if (e.pestanas && typeof e.pestanas === 'object') {
      const p = {}; for (const k of PESTANAS) if (typeof e.pestanas[k] === 'boolean') p[k] = e.pestanas[k]; out.pestanas = p;
    }
    if (e.pestanasPantalla && typeof e.pestanasPantalla === 'object') {
      const pp = {};
      for (const [pant, tab] of Object.entries(e.pestanasPantalla)) {
        if (!PANTALLAS.includes(pant) || !tab || typeof tab !== 'object') continue;
        const t = {}; for (const k of PESTANAS) if (typeof tab[k] === 'boolean') t[k] = tab[k]; pp[pant] = t;
      }
      out.pestanasPantalla = pp;
    }
    if (typeof e.inicio === 'string') out.inicio = e.inicio.slice(0, 24);
    if (['none', 'moderate', 'strict'].includes(e.safeSearch)) out.safeSearch = e.safeSearch;
    if (/^[A-Za-z]{2}$/.test(e.region || '')) out.region = e.region.toUpperCase();
    if (/^[a-z]{2}([-_][A-Za-z]{2})?$/.test(e.idioma || '')) out.idioma = e.idioma.replace('_', '-').toLowerCase();
    const min = Number(e.novedadesMinimo);
    if (Number.isFinite(min) && min >= 0) out.novedadesMinimo = Math.round(min);
    if (typeof e.ocultarMusica === 'boolean') out.ocultarMusica = e.ocultarMusica;
    if (typeof e.ocultarNoEmbebible === 'boolean') out.ocultarNoEmbebible = e.ocultarNoEmbebible;
    if (e.bloqueados && typeof e.bloqueados === 'object') {
      const limpiar = (arr, re, max) => [...new Set((Array.isArray(arr) ? arr : []).map((s) => String(s).trim()).filter((s) => re.test(s)))].slice(0, max);
      if (e.bloqueados.canales !== undefined) { (out.bloqueados = out.bloqueados || {}).canales = limpiar(e.bloqueados.canales, /^UC[\w-]{22}$/, 500); }
      if (e.bloqueados.palabras !== undefined) { (out.bloqueados = out.bloqueados || {}).palabras = limpiar(e.bloqueados.palabras, /^.{1,80}$/, 500); }
    }
    return out;
  };

  async function buscar(q, pagina) {
    const j = await yt('search', { part: 'snippet', type: 'video', q, maxResults: 24, regionCode: ajustes.region, relevanceLanguage: ajustes.idioma, safeSearch: ajustes.safeSearch, ...(pagina ? { pageToken: pagina } : {}) }, { minutos: 360 });
    if (!pagina && anotarBusqueda(q)) marcar();
    return { videos: filtrar(await detalles((j.items || []).map((x) => x.id?.videoId))), siguiente: j.nextPageToken || null };
  }
  async function suscripciones(pagina) {
    const j = await yt('subscriptions', { part: 'snippet', mine: 'true', maxResults: 50, order: 'alphabetical', ...(pagina ? { pageToken: pagina } : {}) }, { minutos: 60, cuenta: true });
    return { canales: (j.items || []).map((s) => ({ id: s.snippet.resourceId.channelId, titulo: s.snippet.title, miniatura: s.snippet.thumbnails?.medium?.url || s.snippet.thumbnails?.default?.url })), siguiente: j.nextPageToken || null };
  }
  async function todasLasSuscripciones() {
    const out = []; let p = null;
    do { const r = await suscripciones(p); out.push(...r.canales); p = r.siguiente; } while (p && out.length < 500);
    return out;
  }
  async function lista(id, pagina) {
    if (id === 'megusta') {
      const j = await yt('videos', { part: 'id', myRating: 'like', maxResults: 24, ...(pagina ? { pageToken: pagina } : {}) }, { minutos: 15, cuenta: true });
      return { videos: filtrar(await detalles((j.items || []).map((x) => x.id))).map(v => ({ ...v, valoracion: 'like' })), siguiente: j.nextPageToken || null };
    }
    if (id === 'vertarde') {
      // «Ver más tarde» es la lista especial WL; la API no la devuelve en playlists.list.
      const j = await yt('playlistItems', { part: 'contentDetails', playlistId: 'WL', maxResults: 24, ...(pagina ? { pageToken: pagina } : {}) }, { minutos: 15, cuenta: true });
      return { videos: filtrar(await detalles((j.items || []).map((x) => x.contentDetails?.videoId))), siguiente: j.nextPageToken || null };
    }
    const j = await yt('playlistItems', { part: 'contentDetails', playlistId: id, maxResults: 24, ...(pagina ? { pageToken: pagina } : {}) }, { minutos: 30 });
    return { videos: filtrar(await detalles((j.items || []).map((x) => x.contentDetails?.videoId))), siguiente: j.nextPageToken || null };
  }
  async function listas() {
    const propias = [];
    let pagina;
    do {
      const j = await yt('playlists', { part: 'snippet,contentDetails', mine: 'true', maxResults: 50, ...(pagina ? { pageToken: pagina } : {}) }, { minutos: 30, cuenta: true });
      propias.push(...(j.items || []));
      pagina = j.nextPageToken;
    } while (pagina && propias.length < 500);
    const especiales = [{ id: 'megusta', titulo: 'Me gusta', cantidad: null, miniatura: '' }, { id: 'vertarde', titulo: 'Ver más tarde', cantidad: null, miniatura: '' }];
    return especiales.concat(propias.map((p) => ({ id: p.id, titulo: p.snippet.title, cantidad: p.contentDetails?.itemCount, miniatura: p.snippet.thumbnails?.medium?.url || '' })));
  }
  // El canal: sus subidas son la lista «UU» + el resto del id (truco documentado de la API; ahorra una llamada).
  const canal = (id, pagina) => lista('UU' + id.slice(2), pagina);
  // Novedades: los RSS públicos de cada canal suscrito (sin cuota), unidos por fecha.
  const rss = new Map();
  async function rssCanal(id, hasta) {
    const previo = rss.get(id);
    if (previo && ahora() - previo.t < 30 * 60_000) return previo.videos;
    const quedan = hasta - Date.now();
    if (quedan <= 0) return previo?.videos ?? null;
    try {
      const r = await traer('https://www.youtube.com/feeds/videos.xml?channel_id=' + id, { signal: AbortSignal.timeout(Math.min(8000, quedan)) });
      if (r.status === 404 || r.status === 410) {
        rss.set(id, { t: ahora(), videos: [] });
        return [];
      }
      if (!r.ok) return previo?.videos ?? null;
      const x = await r.text();
      if (!/<feed(?=[\s/>])/.test(x)) return previo?.videos ?? null;
      const videos = [...x.matchAll(/<entry(?:\s[^>]*)?>([\s\S]*?)<\/entry>/g)].map(([, entrada]) => ({
        id: /<yt:videoId>([\w-]{11})</.exec(entrada)?.[1],
        fecha: Date.parse(/<published>([^<]+)</.exec(entrada)?.[1]) || 0
      })).filter((e) => e.id);
      rss.set(id, { t: ahora(), videos });
      return videos;
    } catch { return previo?.videos ?? null; }
  }
  async function cargarNovedades() {
    const canales = await todasLasSuscripciones();
    const hasta = Date.now() + 12_000;
    const fuentes = new Array(canales.length);
    let siguiente = 0;
    await Promise.all(Array.from({ length: Math.min(12, canales.length) }, async () => {
      while (siguiente < canales.length) {
        const i = siguiente++;
        fuentes[i] = await rssCanal(canales[i].id, hasta);
      }
    }));
    const canalesConError = fuentes.filter((f) => f === null).length;
    const candidatos = fuentes.filter(Boolean).flat().sort((a, b) => b.fecha - a.fecha);
    const ids = [...new Set(candidatos.map((v) => v.id))];
    const videos = [];
    // Se quitan los cortos y los videos privados antes de alcanzar el límite de 40.
    for (let i = 0; i < ids.length && videos.length < 40; i += 50) {
      const lote = await detalles(ids.slice(i, i + 50));
      videos.push(...filtrar(lote).filter((v) => v.duracion > ajustes.novedadesMinimo || v.vivo));
    }
    return { videos: videos.slice(0, 40), parcial: canalesConError > 0, canalesConError };
  }
  let novedadesPendientes;
  function novedades() {
    if (!novedadesPendientes) novedadesPendientes = cargarNovedades().finally(() => { novedadesPendientes = null; });
    return novedadesPendientes;
  }

  function historial(url) {
    const q = (url.searchParams.get('q') || '').toLowerCase();
    const filtro = url.searchParams.get('filtro') || 'todos';
    const por = Math.min(100, Number(url.searchParams.get('por')) || 40);
    const pagina = Math.max(0, Number(url.searchParams.get('pagina')) || 0);
    let l = filtrar(Object.values(hist.videos).filter((e) => e.vistas.length));
    if (q) l = l.filter((e) => (e.titulo + ' ' + e.canal).toLowerCase().includes(q));
    if (filtro === 'empezados') l = l.filter((e) => e.segundos > 30 && !e.terminado);
    if (filtro === 'tezcatl') l = l.filter((e) => e.fuentes.tezcatl);
    if (url.searchParams.get('musica') !== '1' && ajustes.ocultarMusica) l = l.filter((e) => !e.musica);
    l.sort((a, b) => (a.ultimaVez < b.ultimaVez ? 1 : -1));
    return { total: l.length, pagina, videos: l.slice(pagina * por, pagina * por + por).map(publico) };
  }

  // ---------------------------------------------------------- páginas pequeñas del flujo de autorización
  const pagina = (res, titulo, cuerpoHtml, codigo = 200) => {
    res.writeHead(codigo, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(`<!doctype html><html lang="es-CO"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="theme-color" content="#07131d"><link rel="stylesheet" href="/t/youtube-tema.css"><title>${titulo}</title><body style="max-width:640px;margin:10vh auto;padding:0 16px"><h1 style="color:var(--aqua);margin-bottom:16px">${titulo}</h1>${cuerpoHtml}</body></html>`);
  };
  const esLoopback = (req) => /^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/.test(req.headers.host || '');
  const desdePC = req => esLocal(req) && esLoopback(req) && !req.headers['x-forwarded-for'];
  const mismoOrigen = req => {
    const h = req.headers;
    return (!h.origin || h.origin === 'http://' + h.host || h.origin === 'https://' + h.host)
      && (!h['sec-fetch-site'] || ['same-origin', 'none'].includes(h['sec-fetch-site']));
  };
  const aceptaCambio = req => mismoOrigen(req) && /^application\/json\b/i.test(req.headers['content-type'] || '');
  const puedeEditar = () => !!token?.refresh_token && !token.vencido && (token.scope || '').split(/\s+/).includes(EDICION);
  function dispositivo(req) {
    if (desdePC(req)) return 'pc';
    const cookie = /(?:^|;\s*)tezVideo=([\da-f]{64})(?:;|$)/.exec(req.headers?.cookie || '');
    const equipo = cookie && vinculadas[huella(cookie[1])];
    return equipo?.vence > ahora() ? equipo.pantalla : '';
  }
  function vincular(req, res, b) {
    if (!vinculacion || vinculacion.hasta <= ahora() || vinculacion.intentos-- <= 0 || b.codigo !== vinculacion.codigo)
      throw Object.assign(new Error('Código incorrecto o vencido. Genera otro en el PC.'), { codigo: 403 });
    vinculacion = null;
    const llave = crypto.randomBytes(32).toString('hex');
    const pantalla = PANTALLAS.includes(b.pantalla) ? b.pantalla : 'navegador';
    vinculadas = Object.fromEntries(Object.entries(vinculadas).filter(([, d]) => d.vence > ahora()));
    vinculadas[huella(llave)] = { pantalla, vence: ahora() + 90 * 86400000 };
    escribir(archivoPantallas, vinculadas);
    res.setHeader('Set-Cookie', 'tezVideo=' + llave + '; HttpOnly; SameSite=Strict; Path=/t/api/youtube/; Max-Age=7776000' + (req.socket?.encrypted ? '; Secure' : ''));
    auditar('vincular', pantalla, 'ok');
    return { ok: true };
  }

  async function cambiarCuenta(recurso, parametros, datos) {
    const at = await acceso();
    if (!at || !puedeEditar()) throw Object.assign(new Error('Autoriza las valoraciones y listas desde el PC.'), { codigo: 403 });
    const r = await traer(API + recurso + '?' + new URLSearchParams(parametros), {
      method: 'POST', headers: { Authorization: 'Bearer ' + at, ...(datos ? { 'Content-Type': 'application/json' } : {}) },
      ...(datos ? { body: JSON.stringify(datos) } : {}), signal: AbortSignal.timeout(12000)
    });
    const j = r.status === 204 ? {} : await r.json().catch(() => ({}));
    if (!r.ok) {
      const motivo = j.error?.errors?.[0]?.reason || '';
      const msg = /quota/i.test(motivo) ? 'YouTube agotó la cuota diaria.' : /insufficientPermissions/.test(motivo)
        ? 'Vuelve a autorizar la edición desde el PC.' : 'YouTube rechazó el cambio (' + r.status + ').';
      throw Object.assign(new Error(msg), { codigo: r.status });
    }
    for (const k of cache.keys()) if (/^(playlists|playlistItems|videos\/getRating)\?|[?&]myRating=/.test(k)) cache.delete(k);
    return j;
  }
  const idVideo = id => typeof id === 'string' && /^[\w-]{11}$/.test(id);
  const denegar = (mensaje, codigo = 403) => { throw Object.assign(new Error(mensaje), { codigo }); };
  async function accion(sub, b) {
    if (sub === 'crear-lista') {
      const title = typeof b.titulo === 'string' && b.titulo.trim();
      if (!title || title.length > 100 || /[<>]/.test(title)) denegar('Revisa el nombre de la lista.', 400);
      const nueva = await cambiarCuenta('playlists', { part: 'snippet,status' }, { snippet: { title }, status: { privacyStatus: 'private' } });
      if (!nueva.id) denegar('YouTube no confirmó la lista. Revisa tus listas antes de repetir.', 502);
      return { ok: true, lista: { id: nueva.id, titulo: title } };
    }
    if (!idVideo(b.id)) denegar('Revisa el video.', 400);
    if (sub === 'valorar') {
      if (!['like', 'dislike', 'none'].includes(b.valoracion)) denegar('Valoración inválida.', 400);
      await cambiarCuenta('videos/rate', { id: b.id, rating: b.valoracion });
      return { ok: true, valoracion: b.valoracion };
    }
    if (typeof b.lista !== 'string' || !/^[\w-]{10,64}$/.test(b.lista) || !(await listas()).some(l => l.id === b.lista)) denegar('Selecciona una lista propia.', 400);
    const existe = await yt('playlistItems', { part: 'id', playlistId: b.lista, videoId: b.id, maxResults: 1 }, { cuenta: true, minutos: 0 });
    if (existe.items?.length) return { ok: true, existia: true };
    await cambiarCuenta('playlistItems', { part: 'snippet' }, { snippet: { playlistId: b.lista, resourceId: { kind: 'youtube#video', videoId: b.id } } });
    return { ok: true };
  }

  async function portada(url) {
    const pantalla = url.searchParams.get('pantalla') || '';
    const p = pestanasPara(pantalla);
    const historialVisible = p.historial ? filtrar(Object.values(hist.videos).filter(e => e.vistas.length && (!ajustes.ocultarMusica || !e.musica)))
      .sort((a, b) => b.ultimaVez.localeCompare(a.ultimaVez)).map(publico) : [];
    const red = p.novedades && url.searchParams.get('local') !== '1' && token?.refresh_token && !token.vencido;
    const r = red ? await novedades() : { videos: [] };
    return { ...componerPortada({ preferencias, recientes: r.videos, historial: historialVisible, pantalla, ahora: ahora() }),
      parcial: !!r.parcial, revision: revision(preferencias) };
  }

  // ---------------------------------------------------------- rutas: devuelve true si atendió la petición
  async function manejar(req, res, ruta, url) {
    if (!ruta.startsWith('/t/api/youtube/')) return false;
    const sub = ruta.slice('/t/api/youtube/'.length);
    const m = req.method;
    const responder = async (fn) => { try { json(res, 200, await fn()); } catch (e) { json(res, e.codigo || 502, { error: e.message, vencido: !!e.vencido }); } return true; };

    if (sub === 'estado' && m === 'GET') {
      return responder(async () => {
        const pantalla = url.searchParams.get('pantalla') || '';
        return { configurado: configurado(), conectado: !!token?.refresh_token && !token.vencido, ...vigencia(), enlaceConectar, clavePublica: !!cfg.apiKey, historial: Object.keys(hist.videos).length,
          coleccion: preferencias.nombre, revision: revision(preferencias), edicion: puedeEditar(), vinculada: !!dispositivo(req), pc: desdePC(req),
          busquedas: hist.busquedas.length, ultimaImportacion: hist.importaciones[0] || null, carpetaTakeout: cfg.takeout || '',
          ajustes: { pestanas: pestanasPara(pantalla), inicio: ajustes.inicio || '' } };
      });
    }
    if (sub === 'conectar' && m === 'GET') {
      if (!esLocal(req)) { pagina(res, 'Conectar YouTube', '<p>La autorización se hace desde el PC: abra <b>http://127.0.0.1:' + puerto + '/t/api/youtube/conectar</b> en el navegador del PC.</p>', 403); return true; }
      if (!configurado()) { pagina(res, 'Faltan las credenciales', '<p>Guarde el JSON que descargó de Google Cloud (cliente OAuth «App de escritorio») como <code>data\\google-cliente.json</code> dentro de la carpeta de Tezcatl, reinicie Tezcatl y vuelva a abrir esta página.</p>', 409); return true; }
      const editar = url.searchParams.get('editar') === '1';
      if (!esLoopback(req)) { res.writeHead(302, { Location: enlaceConectar + (editar ? '?editar=1' : '') }); res.end(); return true; }
      const state = crypto.randomBytes(16).toString('hex');
      const verificador = crypto.randomBytes(32).toString('base64url');
      const redirect = `http://127.0.0.1:${puerto}/t/api/youtube/oauth`;
      for (const [k, v] of pendientes) if (ahora() - v.t > 10 * 60_000) pendientes.delete(k); // limpia intentos viejos
      pendientes.set(state, { verificador, redirect, editar, t: ahora() });
      const q = new URLSearchParams({ client_id: cfg.clienteId, redirect_uri: redirect, response_type: 'code', scope: editar ? EDICION : ALCANCE, access_type: 'offline', prompt: 'consent', state,
        code_challenge: crypto.createHash('sha256').update(verificador).digest('base64url'), code_challenge_method: 'S256' });
      res.writeHead(302, { Location: 'https://accounts.google.com/o/oauth2/v2/auth?' + q }); res.end();
      return true;
    }
    if (sub === 'oauth' && m === 'GET') {
      const s = url.searchParams.get('state') || '';
      const p = pendientes.get(s);
      if (!p || !esLocal(req) || ahora() - p.t > 10 * 60_000) { if (p) pendientes.delete(s); pagina(res, 'No se pudo conectar', '<p>El enlace venció. Vuelva a abrir /t/api/youtube/conectar en el PC.</p>', 400); return true; }
      pendientes.delete(s);
      if (url.searchParams.get('error')) { pagina(res, 'No se conectó', '<p>Google respondió: ' + texto(url.searchParams.get('error'), 80).replace(/</g, '') + '</p>', 400); return true; }
      const r = await traer('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ code: url.searchParams.get('code') || '', client_id: cfg.clienteId, client_secret: cfg.clienteSecreto, redirect_uri: p.redirect, grant_type: 'authorization_code', code_verifier: p.verificador }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.refresh_token) { pagina(res, 'No se pudo conectar', '<p>' + texto(j.error_description || j.error || 'Google no entregó el permiso permanente.', 200).replace(/</g, '') + '</p>', 400); return true; }
      if (p.editar && !(j.scope || '').split(/\s+/).includes(EDICION)) { pagina(res, 'Permiso incompleto', '<p>Google no confirmó el permiso de edición. Se conserva tu conexión anterior.</p>', 403); return true; }
      // Una nueva autorización puede seleccionar otro perfil. No hereda vínculos de escritura.
      vinculadas = {}; vinculacion = null; escribir(archivoPantallas, vinculadas);
      token = { refresh_token: j.refresh_token, scope: p.editar ? EDICION : ALCANCE, access_token: j.access_token, expira: ahora() + (j.expires_in || 3600) * 1000, desde: new Date(ahora()).toISOString() };
      escribir(archivoToken, token);
      cache.clear();
      pagina(res, 'YouTube conectado', '<p>' + (puedeEditar() ? 'Ya puedes valorar videos y guardar en listas. Vincula las otras pantallas desde el PC.' : 'Puedes ver tus suscripciones y listas.') + '</p><a style="color:#72d5ff" href="/t/youtube-admin.html">Volver a los ajustes</a>');
      return true;
    }
    if (sub === 'desconectar' && m === 'POST') {
      if (!desdePC(req) || !mismoOrigen(req)) { json(res, 403, { error: 'Solo desde el PC.' }); return true; }
      vinculadas = {}; vinculacion = null; escribir(archivoPantallas, vinculadas);
      token = null; try { fs.unlinkSync(archivoToken); } catch {}
      cache.clear(); json(res, 200, { ok: true }); return true;
    }
    if (sub === 'portada' && m === 'GET') return responder(() => portada(url));
    if (sub === 'preferencias' && (m === 'GET' || m === 'POST')) return responder(async () => {
      if (!desdePC(req) || !mismoOrigen(req)) denegar('Solo desde el PC.');
      if (m === 'GET') return { preferencias, revision: revision(preferencias) };
      if (!aceptaCambio(req)) denegar('Solicitud no permitida.');
      const b = await cuerpo(req);
      if (b.revision !== revision(preferencias)) denegar('Cambió la selección. Vuelve a cargar antes de guardar.', 409);
      const nueva = editarPreferencias(preferencias, b.cambios);
      if (b.aplicar === true) {
        const origen = b.origen === 'orquesta' ? 'orquesta' : 'panel';
        if (revision(nueva) !== revision(preferencias)) {
          escribir(archivoPreferencias + '.anterior', preferencias);
          escribir(archivoPreferencias, nueva);
          preferencias = nueva;
          auditar('preferencias', origen, revision(nueva));
        }
      }
      return { preferencias: nueva, revision: revision(nueva), aplicado: b.aplicar === true };
    });
    if (sub === 'valoracion' && m === 'GET') return responder(async () => {
      const id = url.searchParams.get('id');
      if (!idVideo(id)) denegar('Video inválido.', 400);
      const r = await yt('videos/getRating', { id }, { minutos: 2, cuenta: true });
      return { valoracion: r.items?.find(item => item.videoId === id)?.rating || 'none' };
    });
    if (['codigo', 'revocar', 'vincular', 'valorar', 'crear-lista', 'guardar'].includes(sub) && m === 'POST') return responder(async () => {
      if (!aceptaCambio(req)) denegar('Origen o formato no permitido.');
      if (sub === 'codigo' || sub === 'revocar') {
        if (!desdePC(req)) denegar('Solo desde el PC.');
        if (sub === 'revocar') {
          vinculacion = null; vinculadas = {}; escribir(archivoPantallas, vinculadas);
          auditar(sub, 'pc', 'ok'); return { ok: true };
        }
        vinculacion = { codigo: String(crypto.randomInt(100000, 1000000)), hasta: ahora() + 300000, intentos: 5 };
        return { codigo: vinculacion.codigo };
      }
      const b = await cuerpo(req);
      if (sub === 'vincular') return vincular(req, res, b);
      const origen = dispositivo(req);
      if (!origen || !puedeEditar()) denegar('Autoriza Google y vincula esta pantalla desde el PC.');
      try {
        const r = await accion(sub, b);
        auditar(sub, origen, 'ok'); return r;
      } catch (e) { auditar(sub, origen, e.codigo || 'error'); throw e; }
    });
    if (sub === 'admin' && m === 'GET') {
      if (!esLocal(req)) { json(res, 403, { error: 'Solo desde el PC.' }); return true; }
      json(res, 200, { ajustes }); return true;
    }
    if (sub === 'admin' && m === 'POST') {
      if (!desdePC(req) || !aceptaCambio(req)) { json(res, 403, { error: 'Solo desde el PC.' }); return true; }
      const b = await cuerpo(req);
      try { aplicarAjustes(normalizarAjustes(b.ajustes || b)); guardarAjustes(); cache.clear(); json(res, 200, { ok: true, ajustes }); }
      catch (e) { json(res, 400, { error: e.message }); }
      return true;
    }

    if (sub === 'buscar' && m === 'GET') {
      const q = (url.searchParams.get('q') || '').trim();
      if (!q) { json(res, 400, { error: 'Escriba qué buscar.' }); return true; }
      return responder(() => buscar(q.slice(0, 120), url.searchParams.get('pagina')));
    }
    if (sub === 'novedades' && m === 'GET') return responder(novedades);
    if (sub === 'suscripciones' && m === 'GET') return responder(async () => (url.searchParams.get('todas') === '1' ? { canales: await todasLasSuscripciones(), siguiente: null } : suscripciones(url.searchParams.get('pagina'))));
    if (sub === 'listas' && m === 'GET') return responder(async () => ({ listas: await listas() }));
    let r = /^canal\/(UC[\w-]{22})$/.exec(sub);
    if (r && m === 'GET') return responder(() => canal(r[1], url.searchParams.get('pagina')));
    r = /^lista\/(megusta|vertarde|[\w-]{10,64})$/.exec(sub);
    if (r && m === 'GET') return responder(() => lista(r[1], url.searchParams.get('pagina')));
    r = /^video\/([\w-]{11})$/.exec(sub);
    if (r && m === 'GET') return responder(async () => { const [v] = await detalles([r[1]]); if (!v) throw Object.assign(new Error('Ese video no existe o es privado.'), { codigo: 404 }); return v; });

    if (sub === 'historial' && m === 'GET') { json(res, 200, historial(url)); return true; }
    if (sub === 'busquedas' && m === 'GET') { json(res, 200, { busquedas: hist.busquedas.slice(0, 50) }); return true; }
    if (sub === 'visto' && m === 'POST') {
      const b = await cuerpo(req);
      try { json(res, 200, { ok: true, video: registrarVisto(b) }); } catch (e) { json(res, 400, { error: e.message }); }
      return true;
    }
    r = /^historial\/([\w-]{11})$/.exec(sub);
    if (r && m === 'DELETE') { delete hist.videos[r[1]]; marcar(); json(res, 200, { ok: true }); return true; }
    if (sub === 'takeout' && m === 'GET') { json(res, 200, { carpeta: cfg.takeout || '', importaciones: hist.importaciones }); return true; }
    if (sub === 'takeout' && m === 'POST') {
      if (!esLocal(req)) { json(res, 403, { error: 'La importación se pide desde el PC.' }); return true; }
      const b = await cuerpo(req);
      return responder(async () => (b.ruta ? importar(String(b.ruta)) : { revisadas: revisarCarpeta() }));
    }
    json(res, 404, { error: 'Ruta de YouTube no encontrada.' });
    return true;
  }

  return { manejar, importar, revisarCarpeta, registrarVisto, guardarYa, nombreColeccion: () => preferencias.nombre, cerrar: () => { clearInterval(reloj); guardarYa(); } };
}
