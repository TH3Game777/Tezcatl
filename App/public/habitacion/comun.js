(function () {
  const lineas = {
    inicio:'M3 11 12 3l9 8v10h-6v-7H9v7H3z',
    arriba:'m6 15 6-6 6 6', abajo:'m6 9 6 6 6-6', izquierda:'m15 6-6 6 6 6', derecha:'m9 6 6 6-6 6',
    aviso:'M5 10a7 7 0 1 1 14 0c0 5 2 5 2 7H3c0-2 2-2 2-7m5 10q2 2 4 0',
    movil:'M8 2h8q2 0 2 2v16q0 2-2 2H8q-2 0-2-2V4q0-2 2-2M11 19h2',
    cine:'M3 10h18v9q0 2-2 2H5q-2 0-2-2zm0 0L2 6l18-4 1 4zM7 5l3 3m3-4 3 3m-6 7 4 1.5L10 17z',
    video:'M6 5h12q4 0 4 4v6q0 4-4 4H6q-4 0-4-4V9q0-4 4-4zm4 4 5 3-5 3z',
    musica:'M9 17V6l12-3v12M9 10l12-3M9 17.5a3.5 2.8 0 1 1-7 0 3.5 2.8 0 1 1 7 0M21 15a3.5 2.8 0 1 1-7 0 3.5 2.8 0 1 1 7 0',
    juego:'M7 6h10q4 0 5 10 .5 7-6 0H8q-6.5 7-6 0Q3 6 7 6zm-2 5h4m-2-2v4m8-1h.1m3-2h.1',
    ampliar:'M9 3H3v6m12-6h6v6M3 15v6h6m6 0h6v-6',
    tiempo:'M21 13a9 9 0 1 1-18 0 9 9 0 1 1 18 0M10 1h4M12 9v4l3 2',
    cama:'M3 19V5m0 11h18v3m0-3v-4q0-3-3-3h-6v7M9 11a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
    luna:'M20.8 14A9.2 9.2 0 0 1 10 3a9.2 9.2 0 1 0 10.8 11M17 3v6m-3-3h6',
    ajustes:'M3 6h4m4 0h10M3 17h10m4 0h4M11 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0m6 11a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
    cerrar:'M6 6l12 12M6 18 18 6', volver:'M9 6l-6 6 6 6M3 12h13q5 0 5 6',
    ventana:'M4 21V11a8 8 0 0 1 16 0v10zM12 3v18M4 12h16',
    reposo:'M12 2v9M7 5a9 9 0 1 0 10 0',
    pausa:'M3 5l10 7-10 7zm13 1v12m5-12v12'
  };
  document.querySelectorAll('[data-icono]').forEach(b => {
    b.insertAdjacentHTML('afterbegin','<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="'+lineas[b.dataset.icono]+'"/></svg>');
  });
  async function solicitar(accion, datos, signal) {
    const r = await fetch('/t/api/habitacion/'+accion, { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(datos), signal });
    const d = await r.json();
    if (!r.ok) throw Object.assign(new Error(d.error), { codigo: r.status });
    return d;
  }
  function leer(k, sesion) {
    try { return (sesion ? sessionStorage : localStorage).getItem('tvhabitacion.'+k); } catch { return null; }
  }
  function guardar(k, v, sesion) {
    try { (sesion ? sessionStorage : localStorage).setItem('tvhabitacion.'+k,v); } catch {}
  }
  window.Habitacion = { solicitar, leer, guardar };
})();
