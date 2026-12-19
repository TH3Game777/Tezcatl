// Las letras guardadas en el catálogo se filtran en el PC para no cargar todo el catálogo en el televisor.
export function crearLetrasCimarron({ origen, traer = fetch, ahora = Date.now }) {
  let actualizado = 0, indiceId = new Map(), indiceClave = new Map(), pendiente = null;
  async function cargar() {
    if (actualizado && ahora() - actualizado < 60000) return;
    if (pendiente) return pendiente;
    pendiente = (async () => {
      const r = await traer(new URL('/api/catalog', origen), { signal: AbortSignal.timeout(12000) });
      if (!r.ok) throw Error('No se pudo consultar el catálogo.');
      const catalogo = await r.json(), porId = new Map(), porClave = new Map();
      for (const s of catalogo.songs || []) {
        const letra = { texto: String(s.lyricsText || ''), instrumental: !!s.instrumental };
        if (!letra.texto && !letra.instrumental) continue;
        if (s.navidromeId) porId.set(String(s.navidromeId), letra);
        if (s.key) porClave.set(String(s.key), letra);
      }
      indiceId = porId; indiceClave = porClave; actualizado = ahora();
    })().finally(() => { pendiente = null; });
    return pendiente;
  }
  return async function consultar(id, clave) {
    await cargar();
    return indiceClave.get(String(clave || '')) || indiceId.get(String(id || '')) || { texto: '', instrumental: false };
  };
}
