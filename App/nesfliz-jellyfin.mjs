// Nesfliz · cliente de Jellyfin (arquitectura §3 y §6).
// Catálogo, negociación de entrega por pantalla (DeviceProfile → PlaybackInfo) y
// decisión del método (DirectPlay / DirectStream / Transcode). El proxy HTTP de medios
// y el registro de transcodificación viven en nesfliz.mjs.
//
// Autenticación (verificado en Jellyfin 12.4.0): la API key va en
// `Authorization: MediaBrowser Token="…"`; ni `X-Emby-Token` ni `api_key` en la URL funcionan.
import http from 'node:http';

// ---------------------------------------------------------------- perfiles por pantalla
// Un DeviceProfile de Jellyfin por rol de pantalla. Describe qué contenedores/códecs
// soporta el reproductor real; con eso Jellyfin decide Direct Play, remux o transcode.
const COD_AUDIO = ['aac', 'mp3', 'opus', 'ac3', 'eac3', 'flac'];
const COD_SUBTITULOS = ['vtt', 'srt', 'ass'];

function perfil({ nombre, codecsVideo, contenedoresDirectPlay, maxBitrate = 120_000_000, audio = COD_AUDIO }) {
  return {
    Name: 'Nesfliz-' + nombre,
    MaxStreamingBitrate: maxBitrate,
    MaxStaticBitrate: maxBitrate,
    MusicStreamingTranscodingBitrate: 192_000,
    CodecProfiles: [
      { Type: 'Video', Codec: codecsVideo.join(','), Conditions: [] },
      { Type: 'VideoAudio', Codec: audio.join(','), Conditions: [] }
    ],
    TranscodingProfiles: [
      { Container: 'mp4', Type: 'Video', VideoCodec: 'h264', AudioCodec: 'aac', Protocol: 'hls', Context: 'Streaming',
        TranscodeSeekInfo: 'Auto', CopyTimestamps: false, EnableMpegtsM2TsMode: false, EstimateContentLength: false, EnableSubtitlesInManifest: false }
    ],
    DirectPlayProfiles: contenedoresDirectPlay.map((c) => ({ Container: c, Type: 'Video', VideoCodec: codecsVideo.join(','), AudioCodec: audio.join(',') })),
    ResponseProfiles: [],
    ContainerProfiles: [],
    SubtitleProfiles: COD_SUBTITULOS.map((f) => ({ Format: f, Method: 'Embed' }))
  };
}

// Perfiles iniciales (se corrigen con prueba física en cada pantalla, ver arquitectura §6.1).
export const PERFILES = {
  sala: perfil({ nombre: 'webOS-5', codecsVideo: ['h264', 'hevc', 'vp9'], contenedoresDirectPlay: ['mp4', 'webm'] }),
  tvsnes: perfil({ nombre: 'tizen-6.5', codecsVideo: ['h264', 'hevc', 'vp9'], contenedoresDirectPlay: ['mp4', 'webm'] }),
  comedor: perfil({ nombre: 'android-tablet', codecsVideo: ['h264', 'hevc', 'vp9', 'av1'], contenedoresDirectPlay: ['mp4', 'webm', 'mkv'] }),
  cocina: perfil({ nombre: 'silk-echo', codecsVideo: ['h264'], contenedoresDirectPlay: ['mp4', 'webm'] }),
  tvhabitacion: perfil({ nombre: 'silk-fire-tv', codecsVideo: ['h264'], contenedoresDirectPlay: ['mp4'], audio: ['aac', 'mp3'] }),
  tvviejo: perfil({ nombre: 'androidtv-12', codecsVideo: ['h264', 'hevc', 'vp9'], contenedoresDirectPlay: ['mp4', 'webm'] }),
  pc: perfil({ nombre: 'desktop', codecsVideo: ['h264', 'hevc', 'vp9', 'av1'], contenedoresDirectPlay: ['mp4', 'webm', 'mkv', 'mov'] })
};

// ---------------------------------------------------------------- cliente
export function crearNesflizJellyfin({ url, token, usuarioId, perfiles = PERFILES, ahora = Date.now } = {}) {
  if (!url || !token || !usuarioId) throw new Error('Faltan url, token o usuarioId de Jellyfin.');
  const cabeceras = { Authorization: 'MediaBrowser Token="' + token + '"' };
  const cache = { bibliotecas: { t: 0, valor: null } };

  // Petición HTTP sin keep-alive (agent:false): evita que Node reutilice conexiones
  // viejas a Jellyfin y se cuelgue (la causa de los timeouts en el servidor).
  function peticion(ruta, metodo, cuerpo, ms) {
    return new Promise((ok, mal) => {
      const u = new URL(ruta, url);
      const datos = cuerpo ? JSON.stringify(cuerpo) : null;
      const req = http.request({
        hostname: u.hostname, port: u.port || 80, path: u.pathname + u.search, method: metodo,
        headers: { ...cabeceras, Connection: 'close', ...(datos ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(datos) } : {}) },
        agent: false, timeout: ms
      }, (res) => {
        let buf = '';
        res.on('data', (c) => { buf += c; });
        res.on('end', () => {
          if (res.statusCode >= 200 && res.statusCode < 300) { try { ok(buf ? JSON.parse(buf) : {}); } catch { ok({}); } }
          else mal(new Error('Jellyfin respondió ' + res.statusCode + ' en ' + ruta));
        });
      });
      req.on('error', (e) => mal(new Error('Jellyfin no responde en ' + ruta + ': ' + (e.message || e))));
      req.on('timeout', () => req.destroy(new Error('Jellyfin tardó demasiado en ' + ruta)));
      if (datos) req.write(datos);
      req.end();
    });
  }

  function get(ruta, ms = 20_000) { return peticion(ruta, 'GET', null, ms); }
  function post(ruta, cuerpo, ms = 25_000) { return peticion(ruta, 'POST', cuerpo, ms); }

  async function salud() { return get('/System/Info/Public'); }

  async function bibliotecas(recargar = false) {
    if (!recargar && ahora() - cache.bibliotecas.t < 5 * 60_000 && cache.bibliotecas.valor) return cache.bibliotecas.valor;
    const valor = await get('/Library/VirtualFolders');
    cache.bibliotecas = { t: ahora(), valor };
    return valor;
  }

  // Items de una biblioteca o de un contenedor (títulos). opts:
  // { tipo, buscar, limite, inicio, recursivo (true por defecto), ordenar, desc, campos }.
  async function items(bibliotecaId, opts = {}) {
    const p = new URLSearchParams({ parentId: bibliotecaId, limit: String(opts.limite || 100), startIndex: String(opts.inicio || 0) });
    // Jellyfin usa recursive=true por defecto: se fija explícito para no traer subcarpetas de más.
    p.set('recursive', opts.recursivo === false ? 'false' : 'true');
    if (opts.tipo) p.set('includeItemTypes', opts.tipo);
    if (opts.buscar) p.set('searchTerm', opts.buscar);
    if (opts.ordenar) p.set('sortBy', opts.ordenar);
    if (opts.desc) p.set('sortOrder', 'Descending');
    if (opts.campos) p.set('fields', opts.campos);
    return get('/Items?' + p.toString());
  }

  // Trae varios items por sus ids (Jellyfin acepta Ids separadas por coma).
  // `campos` añade Fields=... (p. ej. Chapters,RunTimeTicks,SeriesId,SeasonId).
  async function itemsPorIds(ids, campos = '') {
    if (!ids || !ids.length) return [];
    let ruta = '/Items?Ids=' + ids.map(encodeURIComponent).join(',') + '&limit=' + ids.length;
    if (campos) ruta += '&fields=' + encodeURIComponent(campos);
    const r = await get(ruta);
    return r.Items || [];
  }

  // Segmentos de Jellyfin (intro, resumen, créditos…) de un título (15-12-2026). Solo
  // existen si un plugin los detectó (p. ej. Intro Skipper). Si el servidor no tiene la
  // función o falla, devuelve una lista vacía: el reproductor sigue funcionando igual.
  async function segmentos(itemId) {
    try {
      const r = await get('/MediaSegments/' + encodeURIComponent(itemId) +
        '?includeSegmentTypes=Intro&includeSegmentTypes=Recap&includeSegmentTypes=Outro', 8_000);
      return Array.isArray(r && r.Items) ? r.Items : [];
    } catch { return []; }
  }

  // Negocia la entrega de un título para una pantalla (§6.2).
  // Devuelve { metodo, motivo, jfPath, mediaSourceId, playSessionId, codec, resolucion }.
  async function playbackInfo(itemId, pantalla) {
    const perfil = perfiles[pantalla] || perfiles.pc || PERFILES.pc;
    const resp = await post('/Items/' + encodeURIComponent(itemId) + '/PlaybackInfo', {
      UserId: usuarioId,
      DeviceProfile: perfil,
      EnableDirectPlay: true,
      EnableDirectStream: true,
      EnableTranscoding: true,
      AllowVideoStreamCopy: true,
      AllowAudioStreamCopy: true,
      AutoOpenLiveStream: false
    });
    const ms = (resp.MediaSources || [])[0];
    if (!ms) throw new Error('Jellyfin no devolvió una fuente para ' + itemId);

    const video = (ms.MediaStreams || []).find((s) => s.Type === 'Video') || {};
    let metodo, jfPath, motivo;
    if (ms.SupportsDirectPlay) {
      metodo = 'directplay'; motivo = 'compatible';
      jfPath = '/Videos/' + encodeURIComponent(itemId) + '/stream?Static=true&MediaSourceId=' + encodeURIComponent(ms.Id || '');
    } else if (ms.SupportsDirectStream) {
      metodo = 'directstream'; motivo = 'remux/contenedor';
      jfPath = '/Videos/' + encodeURIComponent(itemId) + '/stream.' + encodeURIComponent((ms.Container || '').split(',')[0] || 'mp4') + '?Static=false&MediaSourceId=' + encodeURIComponent(ms.Id || '');
    } else if (ms.SupportsTranscoding) {
      metodo = 'transcode'; motivo = 'video debe convertirse';
      jfPath = limpiarApiKey(ms.TranscodingUrl || '');
    } else {
      throw new Error('Ningún método de entrega disponible para ' + itemId + '.');
    }

    return {
      metodo, motivo, jfPath,
      mediaSourceId: ms.Id || '', playSessionId: resp.PlaySessionId || '',
      codec: video.Codec || '', resolucion: (video.Width && video.Height) ? video.Width + 'x' + video.Height : '',
      contenedor: ms.Container || ''
    };
  }

  // Quita el parámetro ApiKey de la URL de transcode (el proxy añade el encabezado Authorization).
  function limpiarApiKey(u) {
    try {
      const x = new URL(u, 'http://x');
      x.searchParams.delete('api_key'); x.searchParams.delete('ApiKey');
      return x.pathname + x.search;
    } catch { return u; }
  }

  return { salud, bibliotecas, items, itemsPorIds, playbackInfo, segmentos, cabeceras, url };
}
