(function () {
  const { solicitar, leer, guardar } = Habitacion;
  const $=id=>document.getElementById(id);
  let movil=leer('movil'), cola=Promise.resolve(), aviso;
  function estado(texto,clase) {
    $('estado').textContent=texto;
    $('estado').className=clase||'';
    $('entrada').hidden=!!movil;
    $('control').hidden=!movil;
  }
  function salir() {
    movil=''; guardar('movil','');
    estado('Sin vincular');
    $('pin').value='';
  }
  function fallo(e) {
    if (e.codigo===401) salir();
    if (!e.codigo) estado('Sin conexión','error');
    $('mensaje').textContent=e.codigo ? e.message : 'No hay conexión con Tezcatl. Revisa la red de casa.';
    $('mensaje').hidden=false;
    clearTimeout(aviso);
    aviso=setTimeout(()=>{ $('mensaje').hidden=true; },4000);
  }
  async function comprobar() {
    const actual=movil;
    if (!actual || document.hidden) return;
    try {
      const r=await solicitar('estado',{movil});
      if (actual===movil) estado(r.activa?'Vinculado':'Sin pantalla',r.activa?'ok':'error');
    } catch(e) { if (actual===movil) fallo(e); }
  }
  $('entrada').onsubmit=async e=>{
    e.preventDefault();
    const b=e.target.querySelector('button');
    b.disabled=true;
    try {
      const d=await solicitar('vincular',{codigo:$('pin').value.trim()});
      movil=d.movil;
      guardar('movil',movil);
      $('mensaje').hidden=true;
      estado('Vinculado','ok');
    } catch(err) { fallo(err); }
    finally { b.disabled=false; }
  };
  $('salir').onclick=async()=>{
    try { await solicitar('salir',{movil}); salir(); }
    catch(e) { fallo(e); }
  };
  $('control').addEventListener('click',e=>{
    const b=e.target.closest('button');
    if (!b || !movil) return;
    const orden=b.id==='programar'?'min'+$('minutos').value:b.dataset.orden;
    if (!orden) return;
    const actual=movil, inicio=Date.now();
    cola=cola.then(async()=>{
      if (movil!==actual || Date.now()-inicio>2500) return;
      const controller=new AbortController();
      const tiempo=setTimeout(()=>controller.abort(),3000);
      try { await solicitar('orden',{movil,orden},controller.signal); estado('Vinculado','ok'); }
      finally { clearTimeout(tiempo); }
    }).catch(fallo);
  });
  if (movil) { estado('Conectando'); comprobar(); }
  setInterval(comprobar,8000);
  document.addEventListener('visibilitychange',comprobar);
})();
