(function () {
  const { solicitar, leer, guardar } = Habitacion;
  const $ = id => document.getElementById(id);
  const boton = (nombre, raiz=document) => raiz.querySelector('[data-accion="'+nombre+'"]');
  const nombres = ['Lago de luna', 'Aurora boreal', 'Faro en la costa'];
  const luces = { normal:'Apagado', tenue:'Tenue', calida:'Cálido', minima:'Mínima' };
  const titulos = { opciones:'Habitación', tiempo:'Temporizador', luz:'Modo nocturno', preparar:'Rutina nocturna', alfred:'Alfred', vinculo:'Control desde el iPhone' };
  const apps = { nesfliz:'/t/nesfliz.html?pantalla=tvhabitacion&v=17', youtube:'/t/youtube.html?pantalla=tvhabitacion&remoto=1&silencio=0',
    musica:'/app/', arcade:'/t/arcade/' };
  const pasos = [[3,'Ordena la habitación'],[5,'Prepara lo de mañana'],[2,'Un momento de silencio']];
  const plazos = [10,15,30,45,60,90,120,0];
  const marco = $('marco');
  let vista='inicio', dialogo='', previo, origen='nesfliz', perfil=leer('perfil') || 'normal', videos=leer('videos')!=='0';
  const conMusica = () => marco.getAttribute('src') === apps.musica;
  let pais=Number(leer('pais'))||0, limite=Number(leer('limite',true))||0, paso=0, fin=0;
  let ocultar, aviso;
  let tv=leer('tv',true), vinculado=!!tv, peticion, proxima;
  function mensaje(texto) {
    $('mensaje').textContent=texto;
    $('mensaje').hidden=false;
    clearTimeout(aviso);
    aviso=setTimeout(()=>{ $('mensaje').hidden=true; },4000);
  }
  function enfocar(el) { if (el) el.focus({preventScroll:true}); }
  function paisaje(n) {
    pais=(n+nombres.length)%nombres.length;
    guardar('pais',pais);
    $('titulo').textContent=nombres[pais];
    $('numero').textContent='0'+(pais+1)+' / 03';
    dibujarPaisaje($('escena'),pais);
  }
  function luz() {
    // La proyección y los reproductores se componen dentro del mismo lienzo.
    const sinFiltro = !videos && ['youtube','nesfliz','musica'].includes(vista);
    $('lienzo').dataset.luz = sinFiltro ? 'normal' : vista==='rutina' && perfil==='normal' ? 'calida' : perfil;
    $('modo').textContent = luces[perfil];
    $('modo').classList.toggle('activo',perfil!=='normal');
    Object.keys(luces).forEach(k=>boton(k).setAttribute('aria-pressed',String(k===perfil)));
    boton('videos').setAttribute('aria-pressed',String(videos));
    $('aplicado').textContent=videos?'Sí':'No';
  }
  function barra() {
    $('flotante').classList.add('visible');
    clearTimeout(ocultar);
    ocultar=setTimeout(()=>$('flotante').classList.remove('visible'),3000);
  }
  function focoPanel() {
    const caja=$(dialogo);
    const objetivo = caja.querySelector('[aria-pressed=true]') || [...caja.querySelectorAll('button')].find(b=>b.offsetWidth);
    enfocar(objetivo || boton('cerrar'));
  }
  function cerrar(devolver=true) {
    if (!dialogo) return;
    if (dialogo==='vinculo' && !vinculado) desvincular();
    $(dialogo).hidden=true;
    dialogo='';
    $('cortina').hidden=true;
    if (!devolver) return;
    if (apps[vista]) enfocar(marco);
    else if (vista==='inicio') enfocar(previo && previo.offsetWidth ? previo : boton(origen));
    else if (vista==='rutina') enfocar(boton('saltar'));
    else { document.activeElement.blur(); barra(); }
  }
  function abrir(nombre) {
    if (!dialogo) previo=document.activeElement;
    cerrar(false);
    dialogo=nombre;
    $('subtitulo').textContent=titulos[nombre];
    $('cortina').hidden=$(nombre).hidden=false;
    if (nombre==='vinculo') {
      mostrarVinculo();
      if (!vinculado) generar();
    }
    if (nombre==='opciones') {
      boton('paisaje',$('opciones')).hidden=vista!=='ventana';
      boton('musica',$('opciones')).hidden=!conMusica() || vista==='musica';
      boton('ventana',$('opciones')).hidden=vista!=='reloj' && vista!=='musica';
      boton('reloj',$('opciones')).hidden=vista==='reloj' || (!!apps[vista] && vista!=='musica');
    }
    if (nombre==='tiempo') actualizar();
    if (nombre==='alfred') Tezcatl.actualizar();
    focoPanel();
  }
  function ir(destino) {
    cerrar(false);
    if (vista===destino && apps[vista]) { enfocar(marco); return; }
    const mantener=conMusica() && ['musica','ventana','reloj'].includes(destino);
    if (!mantener && marco.hasAttribute('src')) {
      // Desmontar SOLO aquí. Evita enviar «detener» a la sesión compartida de Nesfliz.
      marco.removeAttribute('src');
    }
    vista=destino;
    $('inicio').hidden=vista!=='inicio';
    $('visor').hidden=!apps[vista];
    $('ambiente').hidden=!['ventana','reloj','rutina'].includes(vista);
    $('esferas').hidden=vista!=='reloj';
    $('paso').hidden=vista!=='rutina';
    $('negro').hidden=vista!=='negro';
    document.body.classList.toggle('en-negro',vista==='negro');
    $('lienzo').hidden=vista==='negro';
    $('flotante').hidden=['inicio','rutina','negro'].includes(vista);
    $('mensaje').hidden=true;
    if (vista==='ventana') $('ambiente').prepend($('escena'));
    else if ($('escena').parentNode!==$('postal')) $('postal').prepend($('escena'));
    if (vista==='inicio') enfocar(boton(origen,$('inicio')));
    if (vista==='negro') {
      programar(0);
      enfocar($('negro'));
    }
    if (apps[vista]) {
      origen=vista;
      if (!mantener) marco.src=apps[vista];
      enfocar(marco);
    }
    if (vista==='rutina') { iniciarPaso(0,Date.now()); enfocar(boton('saltar')); }
    if (!$('flotante').hidden) barra();
    luz();
  }
  function programar(minutos) {
    limite=minutos ? Date.now()+minutos*60000 : 0;
    guardar('limite',limite,true);
    actualizar();
  }
  function iniciarPaso(i,desde) {
    if (i===pasos.length) return ir('negro');
    paso=i;
    fin=desde+pasos[i][0]*60000;
    $('etapa').textContent='Rutina nocturna · '+(i+1)+' de '+pasos.length;
    $('tarea').textContent=pasos[i][1];
    $('saltar').textContent=i===pasos.length-1?'Terminar':'Siguiente paso';
    actualizar();
  }
  function duracion(ms) {
    const s=Math.ceil(ms/1000);
    return Math.floor(s/60)+':'+String(s%60).padStart(2,'0');
  }
  function actualizar() {
    const t=Date.now();
    if (limite && t>=limite) return ir('negro');
    $('resta').textContent=limite?duracion(limite-t):'Sin activar';
    $('resta').classList.toggle('activo',!!limite);
    if (dialogo==='tiempo') $('temporizado').textContent=limite ? 'Quedan '+duracion(limite-t)+' para detener la reproducción y oscurecer la imagen.' : 'Elige cuándo detener la reproducción y dejar la imagen en negro.';
    if (vista==='rutina') {
      if (t>=fin) return iniciarPaso(paso+1,fin);
      $('cuenta').textContent=duracion(fin-t);
      $('avance').value=1-(fin-t)/(pasos[paso][0]*60000);
    }
  }
  // Vinculación privada. El código caduca o desaparece al cerrar el panel.
  function mostrarVinculo() {
    $('conectado').hidden=!vinculado;
    $('vincular').hidden=vinculado;
    $('telefono').setAttribute('aria-pressed',String(vinculado));
  }
  function desvincular(avisar=true) {
    clearTimeout(proxima);
    if (peticion) peticion.abort();
    if (tv && avisar) solicitar('cerrar',{tv}).catch(()=>{});
    tv=''; guardar('tv','',true); vinculado=false;
    mostrarVinculo();
  }
  async function generar() {
    desvincular();
    $('codigo').textContent='…';
    peticion=new AbortController();
    try {
      const d=await solicitar('crear',{},peticion.signal);
      tv=d.tv;
      $('codigo').textContent=d.codigo;
      esperar();
    } catch(e) { if (e.name!=='AbortError') $('codigo').textContent='Sin conexión'; }
  }
  async function esperar() {
    const clave=tv;
    if (!clave) return;
    peticion=new AbortController();
    try {
      const d=await solicitar('esperar',{tv,vinculado},peticion.signal);
      if (clave!==tv) return;
      if (d.vinculado && !vinculado) {
        vinculado=true; guardar('tv',tv,true); mostrarVinculo();
        if (dialogo==='vinculo') cerrar();
        mensaje('iPhone vinculado');
      }
      d.ordenes.forEach(ejecutar);
      if (clave===tv) proxima=setTimeout(esperar,30);
    } catch(e) {
      if (e.name==='AbortError' || clave!==tv) return;
      if (e.codigo===401) {
        desvincular(false);
        $('codigo').textContent='Caducó';
      } else proxima=setTimeout(esperar,2000);
    }
  }
  function volver() {
    if (dialogo) return cerrar();
    if (vista==='arcade' && marco.contentWindow.location.pathname.includes('/juegos/')) { marco.src=apps.arcade; return; }
    ir('inicio');
  }
  const teclas={arriba:'ArrowUp',abajo:'ArrowDown',izquierda:'ArrowLeft',derecha:'ArrowRight',aceptar:'Enter',volver:'Escape',pausa:'MediaPlayPause'};
  const dirs={ArrowLeft:'izq',ArrowRight:'der',ArrowUp:'arr',ArrowDown:'aba'};
  function ejecutar(accion) {
    if (vista==='negro' && !['inicio','aceptar','volver'].includes(accion)) return;
    if (teclas[accion]) {
      if (accion==='pausa' && conMusica()) return mandarTecla(teclas[accion]);
      if (apps[vista] && !dialogo) return mandarTecla(teclas[accion]);
      if (accion==='volver') return volver();
      if (accion==='aceptar' && (dialogo || vista==='inicio' || vista==='rutina')) {
        if (document.activeElement.tagName==='BUTTON') document.activeElement.click();
        else if (dialogo) focoPanel(); else enfocar(boton(origen));
        return;
      }
      return navegar(teclas[accion]);
    }
    if (titulos[accion]) return abrir(accion);
    if (accion==='cerrar') return cerrar();
    if (accion==='desvincular') { desvincular(); cerrar(); return; }
    if (accion==='nuevo') return generar();
    if (luces[accion] || accion==='videos') {
      if (accion==='videos') { videos=!videos; guardar('videos',videos?'1':'0'); }
      else { perfil=accion; guardar('perfil',perfil); }
      luz();
      if (dialogo!=='luz') mensaje(accion==='videos'?'Filtro en videos '+(videos?'activado':'desactivado'):'Modo nocturno · '+luces[perfil]);
      return;
    }
    if (/^min\d+$/.test(accion)) {
      const minutos=Number(accion.slice(3));
      programar(minutos); cerrar();
      mensaje(minutos?'Descanso en '+minutos+' min · El P64 sigue encendido':'Temporizador cancelado'); return;
    }
    if (accion==='saltar') return iniciarPaso(paso+1,Date.now());
    if (accion==='paisaje' || accion==='anterior') {
      paisaje(pais+(accion==='paisaje'?1:-1));
      if (vista!=='inicio' && vista!=='ventana') ir('ventana');
      cerrar(); return;
    }
    if (apps[accion] || ['inicio','ventana','reloj','rutina','negro'].includes(accion)) {
      if (accion==='ventana') origen='ventana';
      ir(accion);
    }
  }
  function navegar(k) {
    if (vista==='negro') { if (k==='Enter') ir('inicio'); return; }
    if (!dialogo && ['ventana','reloj'].includes(vista)) {
      if (vista==='ventana' && /Left|Right/.test(k)) paisaje(pais+(k==='ArrowLeft'?-1:1));
      else if (k==='Enter' || dirs[k]) abrir('opciones');
      return;
    }
    if (dirs[k]) {
      const raiz=dialogo ? $('panel') : vista==='rutina' ? $('paso') : $('inicio');
      document.querySelectorAll('[data-foco]').forEach(b=>b.removeAttribute('data-foco'));
      raiz.querySelectorAll('button').forEach(b=>b.setAttribute('data-foco',''));
      Tezcatl.mover(dirs[k]);
    }
  }
  // Teclas dentro de módulos del mismo origen. Los reproductores conservan sus
  // manejadores de Atrás y reproducción. El iPhone usa las mismas acciones.
  function mandarTecla(k) {
    const d=marco.contentDocument;
    if (!d) return;
    const foco=d.activeElement || d.body;
    const codigo={ArrowUp:38,ArrowDown:40,ArrowLeft:37,ArrowRight:39,Enter:13,Escape:27}[k]||0;
    const evento=new KeyboardEvent('keydown',{key:k,code:k,which:codigo,keyCode:codigo,bubbles:true,cancelable:true});
    if (foco.dispatchEvent(evento) && k==='Enter' && foco!==d.body) foco.click();
    foco.dispatchEvent(new KeyboardEvent('keyup',{key:k,code:k,which:codigo,keyCode:codigo,bubbles:true}));
  }
  function prepararMarco() {
    const d=marco.contentDocument;
    if (!d || !marco.hasAttribute('src') || d.URL==='about:blank') return;
    const tipo=conMusica()?'musica':vista;
    const visible=b=>!b.disabled && b.getClientRects().length;
    const candidatos=()=>[...d.querySelectorAll('a[href],button,input,[tabindex="0"]')].filter(visible);
    const css=d.createElement('style');
    css.textContent=':focus-visible{outline:3px solid #72d5ff!important;outline-offset:2px}';
    d.head.append(css);
    d.addEventListener('mousemove',e=>{ if(e.clientY<100) barra(); });
    d.addEventListener('keydown',e=>{
      if (e.key==='ContextMenu' || e.key==='F2') { e.preventDefault(); abrir('opciones'); return; }
      if (e.key==='MediaPlayPause' && tipo!=='youtube') {
        const b=d.querySelector(tipo==='nesfliz'?'[data-rep-toggle]':d.querySelector('#npPlayer.is-playing')?'#npPause':'#npPlay');
        if (b && (tipo==='musica' || visible(b))) { e.preventDefault(); b.click(); }
      }
      if ((tipo==='musica'||tipo==='arcade') && ['Backspace','Escape','BrowserBack','GoBack'].includes(e.key) && !/INPUT|TEXTAREA/.test(e.target.tagName)) {
        e.preventDefault(); volver(); return;
      }
      if (dirs[e.key] && (tipo==='musica' || (tipo==='arcade' && !d.URL.includes('/juegos/'))) && !/INPUT|TEXTAREA/.test(e.target.tagName)) {
        const lista=candidatos(), i=lista.indexOf(d.activeElement);
        if (!lista.length) return;
        const paso=/Left|Up/.test(e.key)?-1:1;
        e.preventDefault();
        lista[i<0?0:(i+paso+lista.length)%lista.length].focus();
      }
    },true);
    if (!dialogo && apps[vista]) {
      enfocar(marco);
      if (d.activeElement===d.body && !d.URL.includes('/juegos/')) enfocar(candidatos()[0]);
    }
  }
  marco.addEventListener('load',prepararMarco);
  window.addEventListener('message',e=>{
    if (e.origin!==location.origin || e.source!==marco.contentWindow || !e.data) return;
    if (['nesfliz-volver','youtube-volver','cimarron-volver'].includes(e.data.tezcatl)) ir('inicio');
  });
  document.addEventListener('click',e=>{
    const b=e.target.closest('button[data-accion]');
    if (b) ejecutar(b.dataset.accion);
    else if (e.target===$('cortina')) cerrar();
    else if (e.target.closest('#ambiente') && vista!=='rutina') abrir('opciones');
  });
  document.addEventListener('keydown',e=>{
    const k=e.key;
    if (k==='MediaPlayPause' && conMusica()) { e.preventDefault(); mandarTecla(k); return; }
    if (['Escape','Backspace','GoBack','BrowserBack'].includes(k) && (dialogo || vista!=='inicio')) {
      e.preventDefault(); volver(); return;
    }
    if (k==='ContextMenu' && vista!=='negro') { e.preventDefault(); abrir('opciones'); return; }
    if (dirs[k] || (k==='Enter' && !dialogo && ['ventana','reloj','negro'].includes(vista))) {
      e.preventDefault(); navegar(k);
    }
  });
  $('url').textContent=location.origin+'/mando';
  plazos.forEach(m=>{
    const b=document.createElement('button');
    b.dataset.accion='min'+m;
    b.textContent=m?m+' min':'Cancelar';
    $('plazos').append(b);
  });
  Tezcatl.iniciar({ pantalla:'tvhabitacion', vinetas:$('avisos'), maxVinetas:1, flechas:false, enfocar:false,
    alNucleo(d) {
      $('cantidad').hidden=!d.avisos.length;
      $('cantidad').textContent=d.avisos.length;
      if (dialogo==='alfred' && document.activeElement===document.body) focoPanel();
    }
  });
  paisaje(pais); ir('inicio'); actualizar();
  setInterval(actualizar,1000);
  document.addEventListener('visibilitychange',actualizar);
  window.addEventListener('pageshow',actualizar);
  if (tv) esperar();
})();
