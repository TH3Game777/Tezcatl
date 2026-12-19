(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var audio = $('audio'), roomJob = 0, auth = null, queue = [], index = -1, tab = 'albums', offset = 0, current = [], mode = '', request = 0, pageSize = 24, shuffle = false, repeat = 0, cachedList = null;
  function status(s) { $('status').textContent = s; }
  function saved() { try { return JSON.parse(localStorage.getItem('navidromePlayerRememberV1') || sessionStorage.getItem('navidromePlayerSessionV1') || 'null'); } catch (e) { return null; } }
  function url(method, params) {
    if (!auth || !auth.auth) throw Error('Conecta primero con tu música.');
    var u = new URL('/rest/' + method + '.view', location.origin), all = {u: auth.username, t: auth.auth.token, s: auth.auth.salt, v:'1.16.1', c:'TezcatlSala', f:'json'};
    Object.keys(params || {}).forEach(function (k) { all[k] = params[k]; });
    Object.keys(all).forEach(function (k) { u.searchParams.set(k, String(all[k])); });
    return u.toString();
  }
  function api(method, params) { return fetch(url(method,params), {cache:'no-store'}).then(function(r){ if (!r.ok) throw Error('Error de conexión (' + r.status + ').'); return r.json(); }).then(function(d){ var x=d['subsonic-response']; if(!x || x.status!=='ok') throw Error(x && x.error && x.error.message || 'No se pudo consultar la biblioteca.'); return x; }); }
  function array(x) { return x ? (Array.isArray(x) ? x : [x]) : []; }
  function showSession() { $('login').hidden=!!auth; $('library').hidden=!auth; $('loginStatus').textContent=''; if(auth) openTab('albums'); }
  $('loginForm').onsubmit = function(e) {
    e.preventDefault(); var pass=$('password').value, salt='', b=new Uint8Array(16);
    if (!window.crypto || !window.crypto.getRandomValues) { $('loginStatus').textContent='Este navegador no permite iniciar sesión de forma segura.'; return; }
    window.crypto.getRandomValues(b); for(var i=0;i<b.length;i++) salt+=('0'+b[i].toString(16)).slice(-2);
    auth={serverOrigin:location.origin,username:$('user').value.trim(),auth:{salt:salt,token:window.cimarronSalaMd5(pass+salt)}};
    $('loginStatus').textContent='Conectando…';
    api('ping',{}).then(function(){ $('password').value=''; var s=JSON.stringify(auth); sessionStorage.setItem('navidromePlayerSessionV1',s); if($('remember').checked) localStorage.setItem('navidromePlayerRememberV1',s); else localStorage.removeItem('navidromePlayerRememberV1'); showSession(); },function(e){auth=null; $('loginStatus').textContent='No se pudo conectar: '+e.message;});
  };
  $('logout').onclick=function(){ audio.pause(); audio.removeAttribute('src'); auth=null; queue=[]; index=-1; localStorage.removeItem('navidromePlayerRememberV1'); sessionStorage.removeItem('navidromePlayerSessionV1'); showSession(); };
  function render(items, kind, append) {
    var box=$('results'); if(!append) box.textContent='';
    items.forEach(function(item){ var button=document.createElement('button'), title=document.createElement('span'), detail=document.createElement('small');
      title.textContent=item.title || item.name || 'Sin título'; detail.textContent=item.artist || item.albumArtist || (kind==='artist' ? (item.albumCount || 0)+' álbumes' : kind==='playlist' ? (item.songCount || 0)+' canciones' : ''); button.appendChild(title); button.appendChild(detail);
      button.onclick=function(){ if(kind==='song') { selectTracks(current.slice(),current.indexOf(item)); } else if(kind==='album') detailList('getAlbum',{id:item.id},'album','song',item.name); else if(kind==='artist') detailList('getArtist',{id:item.id},'artist','album',item.name); else if(kind==='playlist') detailList('getPlaylist',{id:item.id},'playlist','entry',item.name); }; box.appendChild(button);
    });
  }
  function detailList(method, params, container, prop, name) { var n=++request; $('more').hidden=true; status('Cargando '+name+'…'); api(method,params).then(function(x){if(n!==request)return; var kind=prop==='album'?'album':'song'; current=array((x[container]||{})[prop]); mode=kind; render(current,kind,false); status(name+' · '+current.length+' '+(kind==='song'?'canciones':'álbumes'));},function(e){if(n===request)status(e.message);}); }
  function load(append) {
    var n=++request, method, params={}, container, prop, kind;
    if(!append){offset=0;current=[];cachedList=null;$('results').textContent='';} $('more').hidden=true; status('Cargando biblioteca…');
    if(tab==='albums'){ method='getAlbumList2';params={type:'alphabeticalByName',size:pageSize,offset:offset};container='albumList2';prop='album';kind='album'; }
    else if(tab==='search'){ var q=$('query').value.trim(); if(!q){status('Escribe lo que quieres buscar.');return;} method='search3';params={query:q,songCount:pageSize,songOffset:offset,albumCount:0,artistCount:0};container='searchResult3';prop='song';kind='song'; }
    else if(tab==='playlists'){ method='getPlaylists';container='playlists';prop='playlist';kind='playlist'; }
    else if(tab==='favorites'){ method='getStarred2';container='starred2';prop='song';kind='song'; }
    else if(tab==='artists'){ method='getArtists';container='artists';kind='artist'; }
    else if(tab==='queue'){ current=queue.slice(); render(current,'song',false);status(current.length?'Cola actual · '+current.length+' canciones':'Todavía no hay canciones en la cola.');return; }
    function display(items, pagedLocally){
      if(n!==request)return; var count=items.length; if(pagedLocally)items=items.slice(offset,offset+pageSize);
      current=append?current.concat(items):items; mode=kind; render(items,kind,append); offset+=items.length;
      $('more').hidden=!(pagedLocally?offset<count:(tab==='albums'||tab==='search')&&items.length===pageSize);
      status(current.length?current.length+' resultados · selecciona para abrir o reproducir.':'No hay resultados.');
    }
    if(append && cachedList){display(cachedList,true);return;}
    api(method,params).then(function(x){ if(n!==request)return; var data=x[container]||{}, items=kind==='artist' ? array(data.index).reduce(function(all,group){return all.concat(array(group.artist));},[]) : array(data[prop]);
      var local=tab==='artists'||tab==='playlists'||tab==='favorites'; if(local)cachedList=items; display(items,local);
    },function(e){if(n===request)status(e.message);});
  }
  function openTab(t){tab=t;request++; $('searchForm').hidden=t!=='search'; var tabs=document.querySelectorAll('[data-tab]'); for(var i=0;i<tabs.length;i++)tabs[i].classList.toggle('active',tabs[i].getAttribute('data-tab')===t); load(false);}
  document.querySelectorAll('[data-tab]').forEach(function(b){b.onclick=function(){openTab(b.getAttribute('data-tab'));};});
  $('searchForm').onsubmit=function(e){e.preventDefault();load(false);}; $('more').onclick=function(){load(true);};
  function selectTracks(list,n){if(window.personalMusicMultiroom && window.personalMusicMultiroom.interceptTrackSelection(list,n,false,{}))return;queue=list;playTrack(n,true);}
  function playTrack(n, bypass, prepare){if(n<0||n>=queue.length){status('Terminó la cola.');return;} if(!bypass && window.personalMusicMultiroom && window.personalMusicMultiroom.interceptTrackSelection(queue,n,false,{}))return; index=n;var song=queue[n]; try {audio.src=salaStreamUrl(song);}catch(e){status(e.message);return;} salaNuevaCancion(song);
    $('title').textContent=song.title||'Sin título';$('artist').textContent=(song.artist||'Artista desconocido')+(song.album?' · '+song.album:'');$('star').disabled=false;$('star').textContent=song.starred?'♥ Favorita':'♡ Favorita';
    if(song.coverArt){$('cover').src=url('getCoverArt',{id:song.coverArt,size:160});$('cover').hidden=false;}else $('cover').hidden=true;
    if(window.CimarronSalaLetras)window.CimarronSalaLetras.cargar(song,api); if(prepare){audio.load();status('Preparando audio para la multisala…');return;} status('Reproduciendo en TVSala · '+salaFormato()); var p=audio.play();if(p&&p.catch)p.catch(function(){status('Pulsa Reproducir para habilitar el sonido.');}); return p; }
  function nextTrack(automatic){ if(!queue.length)return; if(automatic && repeat===2){playTrack(index);return;} var n=index+1; if(shuffle && queue.length>1){n=(index+1+Math.floor(Math.random()*(queue.length-1)))%queue.length;} else if(n>=queue.length && repeat===1)n=0; playTrack(n); }
  $('shuffle').onclick=function(){shuffle=!shuffle;this.setAttribute('aria-pressed',String(shuffle));this.textContent='Aleatorio: '+(shuffle?'sí':'no');};
  $('repeat').onclick=function(){repeat=(repeat+1)%3;this.textContent='Repetir: '+['no','cola','una'][repeat];};
  $('previous').onclick=function(){if(audio.currentTime>3)seekTo(0);else playTrack(index-1);}; $('next').onclick=function(){nextTrack(false);};
  $('play').onclick=function(){if(window.personalMusicMultiroom && window.personalMusicMultiroom.isRoomActive()){window.personalMusicMultiroom.control(audio.paused?'resume':'pause');return;}if(index<0){status('Elige una canción de la biblioteca.');return;}if(audio.paused){var p=audio.play();if(p&&p.catch)p.catch(function(){status('No se pudo iniciar el audio.');});}else audio.pause();};
  $('back10').onclick=function(){if(index>=0)seekTo(Math.max(0,audio.currentTime-10));};$('forward10').onclick=function(){if(index>=0&&isFinite(audio.duration))seekTo(Math.min(audio.duration,audio.currentTime+10));};
  function seekTo(seconds){if(window.personalMusicMultiroom && window.personalMusicMultiroom.isRoomActive()){window.personalMusicMultiroom.control('seek',seconds*1000);return;}audio.currentTime=seconds;}
  $('star').onclick=function(){if(index<0)return;var song=queue[index],want=!song.starred;api(want?'star':'unstar',{id:song.id}).then(function(){song.starred=want?new Date().toISOString():null;$('star').textContent=want?'♥ Favorita':'♡ Favorita';status(want?'Añadida a favoritas.':'Quitada de favoritas.');},function(e){status(e.message);});};
  function fmt(s){s=isFinite(s)?Math.floor(s):0;return Math.floor(s/60)+':'+('0'+s%60).slice(-2);} audio.ontimeupdate=function(){$('time').textContent=fmt(audio.currentTime)+' / '+fmt(audio.duration);if(window.CimarronSalaLetras)window.CimarronSalaLetras.posicion(audio.currentTime);}; audio.onplay=function(){$('play').textContent='Pausar';};audio.onpause=function(){$('play').textContent='Reproducir';};audio.onended=function(){if(window.personalMusicMultiroom && window.personalMusicMultiroom.isFollower())return;nextTrack(true);};audio.onerror=function(){if(!audio.getAttribute('src'))return;if(salaErrorFlac())return;status('No se pudo reproducir esta pista. Comprueba la conexión.');};
  $('home').onclick=function(){if(window.parent!==window)window.parent.postMessage({tezcatl:'cimarron-volver'},location.origin);};
  document.addEventListener('keydown',function(e){var k=e.key;if((k==='Backspace'||k==='Escape'||k==='GoBack'||k==='BrowserBack'||e.keyCode===461)&&!(e.target.tagName==='INPUT' && /^(text|search|password|number|email)$/i.test(e.target.type))){e.preventDefault();var dialog=document.getElementById('multiroomDialog');if(dialog && dialog.open){dialog.close();return;}$('home').click();return;}var dirs={ArrowLeft:'l',ArrowRight:'r',ArrowUp:'u',ArrowDown:'d'},dir=dirs[k];if(!dir||(e.target.tagName==='INPUT' && /^(text|search|password|number|email)$/i.test(e.target.type)))return;var nodes=Array.prototype.slice.call(document.querySelectorAll('button,input')).filter(function(x){return x.offsetParent!==null&&!x.disabled;}),a=document.activeElement.getBoundingClientRect(),ax=a.left+a.width/2,ay=a.top+a.height/2,best=null,dist=Infinity;nodes.forEach(function(x){if(x===document.activeElement)return;var r=x.getBoundingClientRect(),dx=r.left+r.width/2-ax,dy=r.top+r.height/2-ay;if(!(dir==='l'?dx< -4:dir==='r'?dx>4:dir==='u'?dy< -4:dy>4))return;var d=(dir==='l'||dir==='r')?Math.abs(dx)+Math.abs(dy)*2.5:Math.abs(dy)+Math.abs(dx)*2.5;if(d<dist){dist=d;best=x;}});if(best){e.preventDefault();best.focus();best.scrollIntoView({block:'nearest'});}});
  // El coordinador y sus mensajes son los de Cimarrón; aquí solo se adapta el audio ligero del TV.
  function roomInfo(){var song=queue[index]||null,ready=!!(song && audio.readyState>=2 && !audio.error),dur=Number(audio.duration)||0,pos=Number(audio.currentTime)||0;return {deviceName:'TVSala',connected:!!auth,track:song,tracks:queue,index:Math.max(0,index),positionMs:Math.floor(pos*1000),state:!song?'idle':audio.paused?'paused':'playing',playbackActive:!!(song&&!audio.paused),shuffleEnabled:shuffle,repeatMode:repeat,mediaReady:ready,readyState:Number(audio.readyState)||0,preparedTrackId:ready?String(song.id):'',prefetchedTrackId:'',bufferedUntilMs:salaBufferMs(),nextTrack:null,remainingMs:Math.max(0,(dur-pos)*1000),buffering:!!(song&&!audio.paused&&audio.readyState<2),rate:Number(audio.playbackRate)||1};}
  function project(p,now){var value=Math.max(0,Number(p.positionMs)||0),off=Number(p.outputOffsetMs)||0;return Math.max(0,value+(p.state==='playing'?(now-(Number(p.measuredAt)||now)-off)*(Number(p.rate)||1):-off));}
  function roomSeek(ms){try{if(isFinite(ms))audio.currentTime=Math.max(0,ms/1000);}catch(e){}}
  function waitRoomReady(){var deadline=Date.now()+12000;return new Promise(function(resolve,reject){function check(){if(audio.error)return reject(Error('El audio no se pudo cargar.'));if(audio.readyState>=2)return resolve(true);if(Date.now()>=deadline)return reject(Error('El audio no quedó listo a tiempo.'));setTimeout(check,100);}check();});}
  function verifyRoomPlaying(token){var before=Number(audio.currentTime)||0, deadline=Date.now()+6000;return new Promise(function(resolve,reject){function check(){if(token!==roomJob)return resolve(false);if(audio.error)return reject(Error('Error al reproducir el audio.'));if(!audio.paused && audio.readyState>=2 && Number(audio.currentTime)>before+0.035)return resolve(true);if(Date.now()>=deadline)return reject(Error('El audio no avanzó en TVSala.'));setTimeout(check,100);}check();});}
  function roomPlayNow(p){var token=++roomJob;roomSeek(project(p,Date.now()));var result;try{result=audio.play();}catch(e){return Promise.reject(e);}return Promise.resolve(result).then(function(){if(token!==roomJob)return false;roomSeek(project(p,Date.now()));return verifyRoomPlaying(token);});}
  function scheduleRoom(at,pos){var token=++roomJob,when=Number(at)||Date.now();return waitRoomReady().then(function(){return new Promise(function(resolve,reject){setTimeout(function(){if(token!==roomJob)return resolve(false);roomSeek((Number(pos)||0)+Math.max(0,Date.now()-when));var started;try{started=audio.play();}catch(e){reject(e);return;}Promise.resolve(started).then(function(){return verifyRoomPlaying(token);}).then(resolve,reject);},Math.max(0,when-Date.now()));});});}
  function setRoomTrack(tracks,n){if(!tracks || !tracks.length)return;queue=tracks.slice();playTrack(Math.max(0,Math.min(Number(n)||0,queue.length-1)),true,true);}
  function applyRoom(c){if(!auth)return Promise.reject(Error('Conecta Navidrome en TVSala.'));var p=c.payload||{}, tracks=Array.isArray(p.tracks)?p.tracks:[], n=Math.max(0,Number(p.index)||0), song=tracks[n], mismatch=song && (!queue[index]||String(queue[index].id)!==String(song.id));
    if(c.type==='stop'){roomJob++;audio.pause();roomSeek(0);return Promise.resolve(true);}
    if(c.type==='prefetch')return Promise.resolve(false);
    if(mismatch || (c.type==='prepare'&&p.restartTrack))setRoomTrack(tracks,n);else if(tracks.length && !p.compact){queue=tracks.slice();index=n;}
    if(c.type==='prepare')return waitRoomReady();
    if(c.type==='pause'){var token=++roomJob,at=Number(p.startAt)||Date.now();return new Promise(function(resolve){setTimeout(function(){if(token===roomJob){audio.pause();roomSeek(project(p,at));}resolve(true);},Math.max(0,at-Date.now()));});}
    if(c.type==='play'||c.type==='resume'||(c.type==='seek'&&p.state==='playing')){audio.pause();return scheduleRoom(p.startAt,p.positionMs);}
    if(c.type==='seek'||(c.type==='sync'&&p.state==='paused')){roomJob++;audio.pause();roomSeek(project(p,Date.now()));return Promise.resolve(true);}
    if(c.type==='sync' && p.state==='playing'){var target=project(p,Date.now());if(mismatch||audio.paused)return scheduleRoom(Date.now(),target);if(audio.readyState>=2&&!audio.seeking)salaCorregir(target);}
    return Promise.resolve(true);
  }
  // 2026-12-04 (el usuario): TVSala toca el FLAC original como el resto de la sala (antes MP3 192k convertido
  // al vuelo, que no deja adelantar con precisión y quedaba ~1 s atrás toda la canción). Solo pasa a MP3 una
  // canción cuyo FLAC falle dos veces (se anota el motivo), o el equipo entero si el navegador no abre FLAC.
  // La sincronía copia la de Cimarrón: velocidad ±2 % para diferencias pequeñas y salto (máx. cada 6 s) si
  // pasa de 0,6 s, aprendiendo cuánto tarda el salto en este TV. Manda diagnóstico a /api/diagnostico.
  var salaVersion='tezcatl-sala-v4',salaMp3={},salaReintento={},salaNoFlac=(function(){try{return !audio.canPlayType('audio/flac')&&!audio.canPlayType('audio/x-flac');}catch(e){return false;}}());
  var salaUltimoSalto=0,salaAdelanto=0,salaRevisarSalto=0,salaDeriva=null,salaVelTimer=0,salaUltimaMuestra=0,salaDiag=[],salaDiagOff=false;
  function salaEsMp3(song){return salaNoFlac||!!(song&&salaMp3[song.id]);}
  function salaStreamUrl(song){return salaEsMp3(song)?url('stream',{id:song.id,format:'mp3',maxBitRate:320}):url('stream',{id:song.id});}
  function salaFormato(){return salaEsMp3(queue[index])?'MP3 (excepción)':'FLAC original';}
  function salaNuevaCancion(song){salaVelocidad(1);salaDeriva=null;salaRevisarSalto=0;salaEvento('cancion',{tipo:salaEsMp3(song)?'mp3':'flac'});}
  function salaVelocidad(r){if(salaVelTimer){clearTimeout(salaVelTimer);salaVelTimer=0;}try{if(audio.playbackRate!==r)audio.playbackRate=r;}catch(e){}}
  function salaBufferMs(){try{var at=Number(audio.currentTime)||0;for(var i=0;i<audio.buffered.length;i++)if(audio.buffered.start(i)<=at+0.1&&audio.buffered.end(i)>=at)return Math.floor(audio.buffered.end(i)*1000);}catch(e){}return 0;}
  function salaSePuede(ms){try{var s=ms/1000;for(var i=0;i<audio.seekable.length;i++)if(audio.seekable.start(i)<=s&&audio.seekable.end(i)>=s)return true;}catch(e){}return false;}
  function salaCorregir(target){
    // v4 (2026-12-04, medido en el LG real): en webOS cada cambio de velocidad hace que el audio se detenga
    // un momento (waiting) → pausas cada 2,5 s. Aquí NO se toca la velocidad: solo saltos, pocos (máx. cada
    // 15 s y si la diferencia pasa de 0,2 s), con el adelanto aprendido de lo que tarda el salto en este TV.
    var now=Date.now(),drift=target-(Number(audio.currentTime)||0)*1000;
    salaVelocidad(1);
    if(salaRevisarSalto&&now-salaRevisarSalto<9000&&now-salaRevisarSalto>2000){salaAdelanto=Math.max(0,Math.min(2500,salaAdelanto+drift*0.7));salaRevisarSalto=0;}
    salaDeriva=salaDeriva===null?drift:salaDeriva*0.5+drift*0.5;
    if(now-salaUltimaMuestra>30000){salaUltimaMuestra=now;salaEvento('sala-deriva',{deriva:Math.round(salaDeriva),adelanto:Math.round(salaAdelanto)});}
    if(Math.abs(drift)>200&&Math.abs(salaDeriva)>200&&now-salaUltimoSalto>15000&&salaSePuede(target+salaAdelanto)){salaUltimoSalto=now;salaRevisarSalto=now;salaDeriva=null;salaEvento('sala-salto',{deriva:Math.round(drift),adelanto:Math.round(salaAdelanto)});roomSeek(target+salaAdelanto);}
  }
  function salaErrorFlac(){
    var song=queue[index];if(!song||salaEsMp3(song))return false;
    var code=Number(audio.error&&audio.error.code)||0,pos=Number(audio.currentTime)||0,src=audio.getAttribute('src'),playing=!audio.paused;
    function seguir(){audio.addEventListener('loadedmetadata',function(){try{if(pos>0)audio.currentTime=pos;}catch(e){}},{once:true});audio.load();if(playing){var p=audio.play();if(p&&p.catch)p.catch(function(){});}}
    if(!salaReintento[song.id]){salaReintento[song.id]=1;salaEvento('error',{codigo:code,accion:'reintento-flac'});audio.src=src;seguir();return true;}
    fetch(src,{headers:{Range:'bytes=0-65535'},cache:'no-store'}).then(function(r){return r.arrayBuffer().then(function(b){var h=String.fromCharCode.apply(null,new Uint8Array(b.slice(0,4)));return 'HTTP '+r.status+(h==='fLaC'?' · cabecera fLaC correcta':' · cabecera '+JSON.stringify(h));});},function(e){return 'sin respuesta: '+(e&&e.message||e);}).then(function(motivo){salaEvento('flac-fallo',{codigo:code,motivo:motivo,resultado:'mp3 esta canción',id:song.id});});
    salaMp3[song.id]=true;audio.src=salaStreamUrl(song);seguir();status('Este FLAC falló en TVSala; suena en MP3 y quedó anotado.');return true;
  }
  function salaEvento(t,datos){if(salaDiagOff)return;var song=queue[index],e={t:t,at:Date.now(),cancion:song?String(song.title||'')+' — '+String(song.artist||''):'',pos:Math.round((Number(audio.currentTime)||0)*10)/10,sala:!!(window.personalMusicMultiroom&&window.personalMusicMultiroom.isRoomActive&&window.personalMusicMultiroom.isRoomActive()),dj:false,ruta:'directa'};Object.keys(datos||{}).forEach(function(k){e[k]=datos[k];});salaDiag.push(e);if(salaDiag.length>200)salaDiag.splice(0,salaDiag.length-200);}
  function salaEnviar(){if(salaDiagOff||!salaDiag.length||!window.fetch)return;var lote=salaDiag.splice(0,60);fetch('/api/diagnostico',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({equipo:'TVSala',version:salaVersion,eventos:lote})}).then(function(r){if(r.status===404||r.status===405)salaDiagOff=true;},function(){salaDiag=lote.concat(salaDiag).slice(-200);});}
  setInterval(salaEnviar,5000);
  audio.addEventListener('playing',function(){salaEvento('suena',{tipo:salaEsMp3(queue[index])?'mp3':'flac'});});
  audio.addEventListener('waiting',function(){salaEvento('waiting',{readyState:Number(audio.readyState)||0});});
  salaEvento('inicio',{unSoloFlac:false,excepcionMp3:salaNoFlac,paso:'ligero',webAudio:false});
  window.personalMusicPlayer={
    isConnected:function(){return !!auth;},open:function(){$('user').focus();},setDeviceName:function(){},multiroomInfo:roomInfo,
    prepareMultiroomTrack:function(list,n){setRoomTrack(list,n);return roomInfo();},waitForMultiroomAudio:waitRoomReady,
    scheduleMultiroomPlayback:scheduleRoom,applyMultiroomCommand:applyRoom,prefetchMultiroomTrack:function(){return false;},
    acceptMultiroomPlayback:function(c){var p=c.payload||{},tracks=Array.isArray(p.tracks)?p.tracks:[],n=Math.max(0,Number(p.index)||0);if(!tracks[n])return Promise.reject(Error('La sala no tiene una canción disponible.'));if(!queue[index]||String(queue[index].id)!==String(tracks[n].id))setRoomTrack(tracks,n);return roomPlayNow(p);},
    prefersLocalRoomStart:function(){return false;},
    runRemoteCommand:function(type,p){p=p||{};if(type==='select'){selectTracks(p.tracks||[],Number(p.index)||0);return Promise.resolve(true);}if(type==='next'){nextTrack(false);return Promise.resolve(true);}if(type==='previous'){$('previous').click();return Promise.resolve(true);}if(type==='play'||type==='resume'||type==='pause'||type==='stop'||type==='seek'){if(window.personalMusicMultiroom&&window.personalMusicMultiroom.isRoomActive()){window.personalMusicMultiroom.control(type==='play'?'resume':type,p.positionMs);return Promise.resolve(true);}if(type==='pause'||type==='stop')audio.pause();else if(type==='seek')roomSeek(p.positionMs);else return Promise.resolve(audio.play());}return Promise.resolve(true);}
  };
  $('multiroom').onclick=function(){if(window.personalMusicMultiroom)window.personalMusicMultiroom.open();else status('Multisala no está disponible. Comprueba la conexión con Cimarrón.');};
  window.addEventListener('message',function(e){if(e.origin===location.origin && e.data && e.data.tezcatl==='cimarron-multisala')$('multiroom').click();});
  try {localStorage.setItem('navidromePlayerDeviceNameV1','TVSala');localStorage.setItem('personalMusicMultiroomNameV1','TVSala');}catch(e){}
  auth=saved();if(!auth||!auth.username||!auth.auth||!auth.auth.token||!auth.auth.salt)auth=null;showSession();
}());
