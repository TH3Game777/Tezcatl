// Kuxtal en el comedor: weed (enrolado con cronómetro y encendidos), agua y medicamentos de hoy.
// Kuxtal corre en este mismo PC (servicio local) y guarda todo su estado en un solo documento:
// GET /nutra-api/state → { revision, state }; PUT con la revisión esperada (409 si otro aparato escribió antes).
// Cada registro nuevo o cambiado lleva updatedAt (ms), que Kuxtal usa para fusionar con otros aparatos.
// Aquí se lee, se cambia SOLO lo pedido (igual que lo hace la app de Kuxtal) y se reintenta si hubo choque.
// Así la tablet no necesita Tailscale ni HTTPS. No se modifica Kuxtal.
const ZONA = 'America/Bogota';
const LARGO = 30 * 60; // Kuxtal pregunta la duración real si un enrolado pasa de 30 min

const diaDe = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: ZONA }).format(d);
const horaClave = (d) => new Intl.DateTimeFormat('en-GB', { timeZone: ZONA, hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
const horaTexto = (d) => new Intl.DateTimeFormat('es-CO', { timeZone: ZONA, hour: '2-digit', minute: '2-digit' }).format(d);
const nuevoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

export function crearKuxtal(url) {
  async function traer() {
    const r = await fetch(url + '/nutra-api/state', { signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error('Kuxtal respondió ' + r.status);
    const j = await r.json();
    if (!j.initialized || !j.state) throw new Error('Kuxtal todavía no tiene datos.');
    return j;
  }
  // cambiar(state) modifica el estado y devuelve un mensaje; si devuelve null no hay nada que guardar.
  async function modificar(cambiar) {
    for (let intento = 0; intento < 4; intento++) {
      const { revision, state } = await traer();
      const mensaje = cambiar(state);
      if (mensaje === null) return { state, mensaje: null };
      const r = await fetch(url + '/nutra-api/state', { method: 'PUT', signal: AbortSignal.timeout(10000),
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ revision, state }) });
      if (r.status === 409) continue; // otro aparato guardó en medio: se vuelve a leer y se aplica otra vez
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'Kuxtal respondió ' + r.status);
      return { state, mensaje };
    }
    throw new Error('Kuxtal está ocupado; intente de nuevo.');
  }

  function weed(state) {
    const w = state.weed || {};
    const borrados = new Set((w.deletedEventIds || []).map(String));
    const eventos = (w.events || []).filter((e) => !borrados.has(String(e.id)));
    const hoy = diaDe(new Date());
    const deHoy = eventos.filter((e) => e.start_date === hoy);
    const rolls = deHoy.filter((e) => e.type !== 'light');
    const luces = eventos.filter((e) => e.type === 'light').sort((a, b) => String(b.started_at).localeCompare(String(a.started_at)));
    const tipicas = eventos.filter((e) => e.type !== 'light').sort((a, b) => String(b.started_at).localeCompare(String(a.started_at)))
      .map((e) => Number(e.duration_seconds) || 0).filter((s) => s >= 60 && s <= LARGO).slice(0, 30).sort((a, b) => a - b);
    return {
      activo: w.active ? { inicio: w.active.started_at } : null,
      hoy: { enrolados: rolls.length, segundos: rolls.reduce((s, e) => s + (Number(e.duration_seconds) || 0), 0), encendidos: deHoy.length - rolls.length },
      ultimoEncendido: luces[0] ? luces[0].started_at : null,
      tipicaSegundos: tipicas.length ? tipicas[Math.floor(tipicas.length / 2)] : 600,
      largoSegundos: LARGO
    };
  }
  function agua(state) {
    const hoy = diaDe(new Date());
    const ml = (state.water || []).filter((x) => x.date === hoy).reduce((s, x) => s + (Number(x.ml) || 0), 0);
    return { ml, meta: Math.max(0, Number(state.goals && state.goals.water) || 0) };
  }
  function medicamentos(state) {
    const hoy = diaDe(new Date());
    const logs = state.medicationLogs || [];
    const dosis = [];
    for (const med of state.medications || []) {
      if (med.enabled === false) continue;
      for (const hora of med.times || []) {
        const log = logs.find((l) => l.medicationId === med.id && l.date === hoy && l.scheduledTime === hora);
        dosis.push({ id: med.id, nombre: med.name || 'Medicamento', dosis: med.dose || '', hora, estado: log ? log.status : null });
      }
    }
    return dosis.sort((a, b) => String(a.hora).localeCompare(String(b.hora)));
  }
  const resumen = (state) => ({ weed: weed(state), agua: agua(state), medicamentos: medicamentos(state) });

  return {
    async resumen() { return resumen((await traer()).state); },
    async notaComida({ actividad, titulo, fecha }) {
      const r = await fetch(url + '/nutra-api/comidas-pendientes', { method:'POST', signal:AbortSignal.timeout(10000), headers:{'Content-Type':'application/json'}, body:JSON.stringify({ actividad, titulo, fecha }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.nota?.id || !/^\d{2}:\d{2}$/.test(j.nota.hora || '')) throw new Error(j.error || 'No se pudo guardar la nota en Kuxtal.');
      return j.nota;
    },
    // Mismos registros que crea la app de Kuxtal (startWeedRoll, stopWeedRoll, registerWeedLight, addWater, markMedicationStatus).
    async accion(nombre, b = {}) {
      const ahora = new Date();
      const { state, mensaje } = await modificar((s) => {
        s.weed = s.weed || {}; s.weed.events = s.weed.events || [];
        const subir = () => { s.weed.activeUpdatedAt = Math.max(Date.now(), (Number(s.weed.activeUpdatedAt) || 0) + 1); };
        if (nombre === 'weed-iniciar') {
          if (s.weed.active) return null;
          s.weed.active = { id: nuevoId(), start_date: diaDe(ahora), started_at: ahora.toISOString(), reminder_sent: false };
          subir(); return 'Cronómetro iniciado.';
        }
        if (nombre === 'weed-detener') {
          const a = s.weed.active;
          if (!a) return null;
          const inicio = Date.parse(a.started_at);
          let dur = Math.max(0, Math.floor((ahora - inicio) / 1000)), fin = ahora;
          const pedida = Math.round(Number(b.segundos) || 0);
          if (pedida > 0 && pedida < dur) { dur = pedida; fin = new Date(inicio + dur * 1000); }
          const ev = { id: a.id, type: 'roll', start_date: a.start_date || diaDe(new Date(inicio)), started_at: a.started_at, ended_at: fin.toISOString(), duration_seconds: dur, updatedAt: Date.now() };
          const i = s.weed.events.findIndex((e) => String(e.id) === String(ev.id));
          if (i >= 0) s.weed.events[i] = ev; else s.weed.events.push(ev);
          s.weed.active = null; subir();
          return 'Enrolado guardado en Kuxtal.';
        }
        if (nombre === 'weed-encendido') {
          s.weed.events.push({ id: nuevoId(), type: 'light', start_date: diaDe(ahora), started_at: ahora.toISOString(), ended_at: ahora.toISOString(), duration_seconds: 0, updatedAt: Date.now() });
          return 'Encendido registrado.';
        }
        if (nombre === 'agua') {
          const ml = Math.round(Number(b.ml) || 0);
          if (!(ml > 0 && ml <= 5000)) throw new Error('Cantidad de agua no válida.');
          s.water = s.water || [];
          s.water.push({ id: nuevoId(), date: diaDe(ahora), ml, time: horaTexto(ahora), timeKey: horaClave(ahora), recordedAt: ahora.toISOString(), label: 'Agua', updatedAt: Date.now() });
          return 'Agua registrada: ' + ml + ' ml.';
        }
        if (nombre === 'medicamento') {
          const med = (s.medications || []).find((x) => x.id === b.id);
          if (!med) throw new Error('Ese medicamento no existe en Kuxtal.');
          const hoy = diaDe(ahora), hora = String(b.hora || '');
          s.medicationLogs = s.medicationLogs || [];
          let log = s.medicationLogs.find((l) => l.medicationId === med.id && l.date === hoy && l.scheduledTime === hora);
          const nuevo = !log;
          log = log || { id: nuevoId() };
          Object.assign(log, { date: hoy, medicationId: med.id, medicationName: med.name || log.medicationName || 'Medicamento', dose: med.dose || log.dose || '',
            scheduledTime: hora, status: b.estado === 'no' ? 'not-taken' : 'taken', time: horaTexto(ahora), timeKey: horaClave(ahora), recordedAt: ahora.toISOString(), updatedAt: Date.now() });
          if (nuevo) s.medicationLogs.push(log);
          return log.status === 'taken' ? med.name + ': tomado.' : med.name + ': no tomado.';
        }
        throw new Error('Acción desconocida.');
      });
      return { ...resumen(state), mensaje };
    }
  };
}
