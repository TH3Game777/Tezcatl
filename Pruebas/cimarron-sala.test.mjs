import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

test('TVSala abre un álbum y reproduce su cola localmente', async () => {
  const elements = new Map(), calls = [], tabs = [];
  function element(id) {
    if (!elements.has(id)) elements.set(id, {
      id, children: [], hidden: false, disabled: false, value: '', textContent: '', offsetParent: {},
      classList: { toggle() {} },
      appendChild(child) { this.children.push(child); },
      setAttribute(k,v) { this[k]=v; }, getAttribute(k) { return this[k]; }, removeAttribute(k) { delete this[k]; },
      play() { this.paused=false; this.played=true; setTimeout(() => { if (!this.paused) this.currentTime += 0.1; }, 120); return Promise.resolve(); }, pause() { this.paused=true; }, load() { this.readyState=4; this.currentTime=0; }, readyState:4, currentTime:0,
      canPlayType() { return ''; }, // Simula el equipo sin FLAC para la ruta MP3.
      addEventListener() {}, focus() {}, scrollIntoView() {}, getBoundingClientRect() { return {left:0,top:0,width:10,height:10}; },
    });
    return elements.get(id);
  }
  ['albums','artists','playlists','favorites','search','queue'].forEach(t => {let b=element('tab-'+t); b['data-tab']=t; tabs.push(b);});
  const document = {getElementById:element, createElement:() => ({appendChild() {}, textContent:''}), querySelectorAll:sel=>sel==='[data-tab]'?tabs:[], addEventListener() {}, activeElement:element('home')};
  const session = JSON.stringify({username:'prueba',auth:{token:'token',salt:'salt'}});
  const storage = {getItem:key=>key==='navidromePlayerRememberV1'?session:null, setItem(){},removeItem(){}};
  const fetch = async url => { let u = new URL(url); calls.push(u.pathname); let data = u.pathname.includes('getAlbumList2') ? {albumList2:{album:[{id:'album1',name:'Disco'}]}} : u.pathname.includes('getAlbum.view') ? {album:{song:[{id:'s1',title:'Uno',artist:'Artista'},{id:'s2',title:'Dos'}]}} : {}; return {ok:true,json:async()=>({'subsonic-response':{status:'ok',...data}})}; };
  const context = {document, window:{parent:null,addEventListener(){}}, location:{origin:'http://localhost'}, localStorage:storage, sessionStorage:storage, fetch, URL, Uint8Array, Date, Promise, Array, Object, String, Math, isFinite, console, setTimeout, clearTimeout}; context.window.parent=context.window;
  context.setInterval = () => 0; // Sin envío periódico de diagnósticos en el simulador.
  vm.runInNewContext(readFileSync(new URL('../App/public/cimarron-sala.js',import.meta.url),'utf8'),context);
  const flush = () => new Promise(resolve=>setImmediate(resolve));
  await flush(); assert.deepEqual(calls,['/rest/getAlbumList2.view']); assert.equal(element('results').children.length,1);
  element('results').children[0].onclick(); await flush();
  // textContent vacía los hijos en el DOM real; en este simulador se conservan.
  const songs=element('results').children.slice(-2); songs[0].onclick();
  assert.equal(element('title').textContent,'Uno'); assert.equal(new URL(element('audio').src).searchParams.get('id'),'s1'); assert.equal(new URL(element('audio').src).searchParams.get('format'),'mp3'); assert.equal(element('audio').played,true);
  element('next').onclick(); assert.equal(element('title').textContent,'Dos');
  const player=context.window.personalMusicPlayer, track={id:'sala',title:'Invitada'};
  const accepted=await player.acceptMultiroomPlayback({payload:{tracks:[track],index:0,state:'playing',positionMs:0,measuredAt:Date.now()}});
  assert.equal(accepted,true); assert.equal(player.multiroomInfo().track.id,'sala'); assert.equal(player.multiroomInfo().state,'playing');
  await player.applyMultiroomCommand({type:'pause',payload:{state:'paused',positionMs:1000,startAt:Date.now()}});
  assert.equal(element('audio').paused,true); assert.equal(element('audio').currentTime,1);
  let intercepted=false;context.window.personalMusicMultiroom={interceptTrackSelection(){intercepted=true;return true;}};
  songs[0].onclick(); assert.equal(intercepted,true); assert.equal(player.multiroomInfo().track.id,'sala');
});
