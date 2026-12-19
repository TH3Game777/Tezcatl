// Quipu en el comedor: lo del día (Mi día y tareas, recordatorios y eventos de hoy) y marcarlos hechos.
// Quipu corre en este PC (servicio local) con el mismo código de sincronización que ya usa Tezcatl.
// Se lee con GET /api/sync (incremental) y se guarda con POST /api/sync, igual que la app de Quipu:
// así el cambio llega a todos los aparatos. No se modifica Quipu.
// Las reglas de qué cuenta como «de hoy» y cómo se completa algo que se repite son las de Quipu
// (src/App.tsx: todayTasks, todayReminders, completeItem; src/recurrence.ts: occursOn, nextOccurrence).
import crypto from 'node:crypto';

const ZONA = 'America/Bogota';
const hoyBogota = () => new Intl.DateTimeFormat('en-CA', { timeZone: ZONA }).format(new Date());

// ---------- repeticiones (copia de src/recurrence.ts de Quipu)
const partes = (k) => k.split('-').map(Number);
const diasEn = (y, m) => new Date(y, m, 0).getDate();
const diaSemana = (k) => { const [y, m, d] = partes(k); return (new Date(y, m - 1, d).getDay() + 6) % 7; };
const clave = (d) => [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
const mover = (k, n) => { const [y, m, d] = partes(k); return clave(new Date(y, m - 1, d + n)); };
export const repite = (i) => Boolean(i.recurrence && i.recurrence !== 'none' && i.recurrence !== 'external');
export function ocurreEn(i, k) {
  if (!i.date) return false;
  if (k === i.date) return true;
  if (!repite(i) || k < i.date || i.completed) return false;
  if (i.repeatUntil && k > i.repeatUntil) return false;
  const [, sm, sd] = partes(i.date), [y, m, d] = partes(k);
  switch (i.recurrence) {
    case 'daily': return true;
    case 'weekdays': return diaSemana(k) < 5;
    case 'weekly': return (i.repeatDays?.length ? i.repeatDays : [diaSemana(i.date)]).includes(diaSemana(k));
    case 'monthly': return d === Math.min(sd, diasEn(y, m));
    case 'yearly': return m === sm && d === Math.min(sd, diasEn(y, m));
    default: return false;
  }
}
export function siguiente(i) {
  if (!i.date || !repite(i)) return undefined;
  const abierto = { ...i, completed: false };
  for (let k = mover(i.date, 1), n = 0; n < 800; k = mover(k, 1), n++) {
    if (i.repeatUntil && k > i.repeatUntil) return undefined;
    if (ocurreEn(abierto, k)) return k;
  }
  return undefined;
}

export function crearQuipuHoy({ url, token }) {
  const items = new Map();
  let secuencia = 0;
  const cab = () => ({ 'Content-Type': 'application/json', 'X-Sync-Token': token() });

  async function actualizar() {
    for (let vueltas = 0; vueltas < 50; vueltas++) {
      const r = await fetch(`${url}/api/sync?since=${secuencia}&limit=2000`, { headers: cab(), signal: AbortSignal.timeout(10000) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'Quipu respondió ' + r.status);
      for (const it of j.records || []) {
        const previo = items.get(it.id);
        if (!previo || Number(it.serverVersion) >= Number(previo.serverVersion)) items.set(it.id, it);
      }
      secuencia = Number(j.sequence) || secuencia;
      if (!j.more) return;
    }
  }

  function delDia() {
    const hoy = hoyBogota();
    const vivos = [...items.values()].filter((i) => !i.deleted && !i.conflictOf);
    const eventos = vivos.filter((i) => i.type === 'event' && (ocurreEn(i, hoy)
      || (i.date && i.endDate && hoy > i.date && (hoy < i.endDate || (hoy === i.endDate && i.endTime && i.endTime !== '00:00')))))
      .sort((a, b) => (ocurreEn(a, hoy) ? a.time || '' : '').localeCompare(ocurreEn(b, hoy) ? b.time || '' : ''))
      .map((i) => ({ id: i.id, titulo: i.title, hora: ocurreEn(i, hoy) && i.time ? i.time + (i.endTime && i.endTime !== i.time ? '–' + i.endTime : '') : 'Todo el día', lugar: i.location || '' }));
    const recordatorios = vivos.filter((i) => i.type === 'reminder' && !i.completed && i.date && i.date <= hoy)
      .sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.time || '').localeCompare(b.time || ''))
      .map((i) => ({ id: i.id, titulo: i.title, hora: i.time || '', vencido: i.date < hoy }));
    const tareas = vivos.filter((i) => i.type === 'task' && !i.completed
      && (i.myDay === hoy || Boolean(i.date && i.date <= hoy) || i.reminderAt?.slice(0, 10) === hoy))
      .sort((a, b) => Number(Boolean(b.important)) - Number(Boolean(a.important)) || (a.reminderAt || '').localeCompare(b.reminderAt || ''))
      .map((i) => ({ id: i.id, titulo: i.title, lista: i.listName || 'Tareas', importante: Boolean(i.important), vencida: Boolean(i.date && i.date < hoy) }));
    const semana = new Date(hoy + 'T00:00:00Z').getUTCDay();
    const seguimiento = [];
    for (const tracker of vivos.filter((i) => i.type === 'tracker' && i.tracker)) {
      const cfg = tracker.tracker;
      if (!['routine', 'habit'].includes(cfg.kind) || !cfg.start || hoy < cfg.start || !Array.isArray(cfg.weekdays) || !cfg.weekdays.includes(semana)) continue;
      const actividades = cfg.kind === 'habit' ? [{ title: tracker.title }] : (Array.isArray(cfg.tasks) ? cfg.tasks : []);
      for (const tarea of actividades) {
        const id = `tracker-log:${tracker.id}:${hoy}` + (tarea.id ? `:${tarea.id}` : '');
        const previo = items.get(id);
        const entrada = previo && !previo.deleted && !previo.conflictOf ? previo.trackerEntry : null;
        const resultado = entrada?.outcome || (entrada?.value === 1 ? 'completed' : entrada?.value === 0 && !entrada?.routineTaskId ? 'missed' : '');
        const ventanas = [cfg, tarea];
        const ventana = ventanas.find((v) => v.startTime && v.endTime && /^\d\d:\d\d$/.test(v.startTime) && /^\d\d:\d\d$/.test(v.endTime) && v.startTime < v.endTime);
        const esCuidado = /^onix$/i.test(String(cfg.group || '').trim()) && ventana && /pase|salida|aliment|comida|dar de comer|cepill|aseo|bañ|jugar|juego|entren|agua/i.test(`${tracker.title} ${tarea.title}`);
        if (!resultado && esCuidado && vivos.some((i) => i.onixStay && i.onixStay.start <= `${hoy}T${ventana.startTime}` && i.onixStay.end >= `${hoy}T${ventana.endTime}`)) continue;
        seguimiento.push({ id, trackerId: tracker.id, taskId: tarea.id || '', titulo: tarea.title || tracker.title, grupo: cfg.group || '', inicio: ventana?.startTime || '', fin: ventana?.endTime || '', resultado });
      }
    }
    seguimiento.sort((a, b) => (a.inicio || '24:00').localeCompare(b.inicio || '24:00') || a.fin.localeCompare(b.fin));
    return { hoy, eventos, recordatorios, tareas, seguimiento };
  }

  async function enviar(cambios) {
    const r = await fetch(`${url}/api/sync`, { method: 'POST', headers: cab(), signal: AbortSignal.timeout(10000), body: JSON.stringify({ changes: cambios }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || 'Quipu respondió ' + r.status);
    return j;
  }

  return {
    async hoy() { await actualizar(); return delDia(); },
    async completarSeguimiento(id, opciones = {}) {
      await actualizar();
      const actividad = delDia().seguimiento.find((a) => a.id === id);
      if (!actividad) throw new Error('Esta actividad ya no está programada para hoy.');
      if (actividad.resultado) return { ...delDia(), mensaje: 'La actividad ya tiene un resultado.' };
      const previo = items.get(id), ahora = new Date().toISOString();
      const hora = /^\d{2}:\d{2}$/.test(opciones.hora || '') ? opciones.hora : '';
      const registro = { id, type: 'trackerLog', title: actividad.titulo, body: hora ? 'Hora: ' + hora + ' · Tezcatl' : '', tags: [],
        trackerEntry: { trackerId: actividad.trackerId, day: hoyBogota(), value: 1, ...(actividad.taskId ? { routineTaskId: actividad.taskId } : {}), outcome: 'completed' },
        createdAt: previo?.createdAt || ahora, updatedAt: ahora, serverVersion: Number(previo?.serverVersion) || 0 };
      const respuesta = await enviar([{ opId: 'tezcatl:' + crypto.randomUUID(), baseVersion: Number(previo?.serverVersion) || 0, item: registro, ...(previo ? { base: previo } : {}) }]);
      if ((respuesta.acknowledged || [])[0]?.conflictId) throw new Error('La actividad cambió en otro dispositivo.');
      if (!(respuesta.acknowledged || []).length || (respuesta.rejected || []).length) throw new Error('Quipu no aceptó el registro de la actividad.');
      await actualizar();
      return { ...delDia(), mensaje: 'Actividad registrada en Quipu.' };
    },
    // Marca hecha una tarea o un recordatorio. Si se repite, queda la copia hecha y se crea la siguiente,
    // como hace Quipu al tocar el círculo.
    async completar(id) {
      await actualizar();
      const it = items.get(id);
      if (!it || it.deleted || (it.type !== 'task' && it.type !== 'reminder')) throw new Error('Eso ya no está en Quipu.');
      if (it.completed) return { ...delDia(), mensaje: null };
      const ahora = new Date().toISOString();
      const hecho = { ...it, completed: true, completedAt: ahora, updatedAt: ahora };
      const cambios = [{ opId: 'tezcatl:' + crypto.randomUUID(), baseVersion: Number(it.serverVersion) || 0, item: hecho, base: it }];
      const proxima = siguiente(it);
      if (proxima) {
        cambios.push({ opId: 'tezcatl:' + crypto.randomUUID(), baseVersion: 0, item: { ...it, id: crypto.randomUUID(), createdAt: ahora, updatedAt: ahora, serverVersion: 0,
          date: proxima, myDay: undefined, completed: false, completedAt: undefined,
          steps: (it.steps || []).map((s) => ({ ...s, id: crypto.randomUUID(), completed: false })),
          reminderAt: it.reminderAt ? `${proxima}T${it.reminderAt.slice(11, 16)}` : undefined } });
      }
      const j = await enviar(cambios);
      if ((j.acknowledged || [])[0]?.conflictId) throw new Error('Alguien la cambió al mismo tiempo; Quipu guardó una copia en conflicto.');
      await actualizar();
      return { ...delDia(), mensaje: '«' + it.title + '» quedó hecho en Quipu.' + (proxima ? ' Vuelve el ' + proxima + '.' : '') };
    }
  };
}
