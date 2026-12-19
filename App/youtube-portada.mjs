// Las preferencias son locales. No se envían a buscadores ni se mezclan con las valoraciones de Google.
import { createHash } from 'node:crypto';

export const valoresIniciales = {
  nombre: 'You(my)Tube',
  favoritos: [], intereses: [], excluir: [], ocultarTerminados: true,
  minutosLargos: 25,
  temas: [
    { titulo: 'Documentales', palabras: ['documental', 'naturaleza', 'historia', 'national geographic'] },
    { titulo: 'Comedia', palabras: ['comedia', 'humor', 'comedy', 'stand up', 'stand-up', 'chistes'] },
    { titulo: 'Tecnología e inteligencia artificial', palabras: ['tecnología', 'inteligencia artificial', 'software', 'chatgpt', 'openai', 'robótica', 'android'] }
  ]
};

const normal = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const error = msg => { throw Object.assign(new Error(msg), { codigo: 400 }); };
const validarObjeto = (obj, claves) => {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj) || Object.keys(obj).some(k => !claves.includes(k))) error('Campo de recomendaciones desconocido.');
};
function validarTexto(s, max = 64) {
  if (typeof s !== 'string' || !s.trim() || s.length > max || /[\x00-\x1f<>]/.test(s)) error('Texto de recomendación inválido o demasiado largo.');
  return s.trim();
}
function textos(arr, n) {
  if (!Array.isArray(arr) || arr.length > n) error('Se esperaba una lista de hasta ' + n + ' valores.');
  return [...new Set(arr.map(s => validarTexto(s)))];
}

// Una edición parcial conserva los campos que no se mencionan. Los arreglos se sustituyen completos.
export function editarPreferencias(actual, cambios) {
  validarObjeto(cambios, Object.keys(valoresIniciales));
  const p = { ...actual, ...cambios };
  if (typeof p.ocultarTerminados !== 'boolean' || !Number.isInteger(p.minutosLargos) || p.minutosLargos < 1 || p.minutosLargos > 360)
    error('Revisa la opción de terminados y la duración (1 a 360 minutos).');
  if (!Array.isArray(p.temas) || p.temas.length > 12) error('Se admiten hasta 12 temas.');
  return {
    nombre: validarTexto(p.nombre, 32),
    favoritos: textos(p.favoritos, 80), intereses: textos(p.intereses, 60), excluir: textos(p.excluir, 60),
    ocultarTerminados: p.ocultarTerminados, minutosLargos: p.minutosLargos,
    temas: p.temas.map(t => {
      validarObjeto(t, ['titulo', 'palabras']);
      const palabras = textos(t.palabras, 24);
      if (!palabras.length) error('Cada tema necesita al menos una palabra.');
      return { titulo: validarTexto(t.titulo, 42), palabras };
    })
  };
}
export const revision = p => createHash('sha256').update(JSON.stringify(p)).digest('hex').slice(0, 16);
const coincide = (v, patrones) => {
  const s = normal(v.titulo + ' ' + v.canal);
  return patrones.some(x => s.includes(normal(x)));
};
const canal = v => v.canalId || normal(v.canal);
const llevarAlFrente = (lista, condicion) => lista.filter(condicion).concat(lista.filter(v => !condicion(v)));

export function componerPortada({ preferencias: p, recientes, historial, pantalla, ahora }) {
  const admisible = v => !coincide(v, p.excluir);
  const vistos = historial.filter(admisible);
  const anteriores = new Map(vistos.map(v => [v.id, v]));
  const retomables = vistos.filter(v => !v.terminado && v.segundos > 30 && v.duracion > v.segundos);
  const novedades = recientes.filter(v => admisible(v) && !(p.ocultarTerminados && (anteriores.get(v.id)?.terminado || v.progreso?.terminado)));
  const nuevos = novedades.filter(v => !anteriores.has(v.id) && !v.progreso?.segundos);
  const favoritos = new Set(p.favoritos.map(normal));
  const favorito = v => favoritos.has(normal(v.canal)) || favoritos.has(normal(v.canalId));
  const habituales = new Set(vistos.filter(v => v.terminado || v.segundos > 30).slice(0, 80).map(canal).filter(Boolean));
  const afinidad = v => favorito(v) || coincide(v, p.intereses) || habituales.has(canal(v));
  const largos = v => v.duracion >= p.minutosLargos * 60;
  const fecha = new Date(ahora - 5 * 3600_000); // Bogotá, UTC-5
  const hora = fecha.getUTCHours();
  const comida = ['comedor', 'cocina'].includes(pantalla) && [7,8,9,12,13,14,18,19,20].includes(hora);
  const descanso = pantalla === 'sala' && ([0,6].includes(fecha.getUTCDay()) || hora >= 19);
  const porMomento = llevarAlFrente(nuevos, v => (comida || descanso) && largos(v));
  const paraTi = llevarAlFrente(porMomento, afinidad);
  const destacado = retomables[0] || paraTi[0] || novedades[0] || vistos[0] || null;
  const filas = [];
  function fila(id, titulo, lista) {
    const videos = lista.filter(v => v.id !== destacado?.id).slice(0, 40);
    if (videos.length) filas.push({ id, titulo, videos });
  }
  fila('seguir', 'Continuar viendo', retomables);
  fila('favoritos', 'Tus canales favoritos', novedades.filter(favorito));
  const primicias = novedades.filter(v => !favorito(v) && v.id !== destacado?.id).slice(0, 4);
  fila('novedades', 'Novedades de tus canales', primicias);
  if (comida || descanso) fila('largos', comida ? 'Para acompañar la comida' : 'Para ver con calma', nuevos.filter(largos));
  // Evitar carruseles consecutivos idénticos incluso si todavía no hay preferencias.
  const sugeridos = paraTi.filter(v => v.id !== destacado?.id && (afinidad(v) || !primicias.includes(v))).slice(0, 10);
  fila('recomendados', 'Para ti', sugeridos);
  fila('pendientes', 'Sin ver en Tezcatl', nuevos.filter(v => !sugeridos.includes(v) && !primicias.includes(v)));
  for (const [i, tema] of p.temas.entries()) fila('tema-' + i, tema.titulo, novedades.filter(v => coincide(v, tema.palabras)));
  if (!comida && !descanso) fila('largos', 'Videos largos', nuevos.filter(largos));
  const antiguos = vistos.filter(v => Date.parse(v.ultimaVez) < ahora - 30 * 86400000 && !(v.segundos > 30 && !v.terminado));
  if (antiguos.length) {
    const inicio = Math.floor(fecha.getTime() / 86400000) % antiguos.length;
    fila('redescubrir', 'Redescubrir', antiguos.slice(inicio).concat(antiguos.slice(0, inicio)));
  }
  fila('recientes', 'Vistos recientemente', vistos.filter(v => !retomables.includes(v)).slice(0, 12));
  return { destacado, filas, continuar: !!retomables.length };
}
