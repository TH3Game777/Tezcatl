import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

function inicio() {
  let now = 1000, next = 0;
  const timers = new Map(), intervals = [], images = [], documentEvents = {}, windowEvents = {};
  const elements = {};
  function element(id) {
    return elements[id] ||= { hidden: id === 'tezcatl-view', textContent: '', children: [], className: '', style: {},
      addEventListener() {}, focus() {}, scrollIntoView() {}, contentWindow: {} };
  }
  const document = { hidden: false, getElementById: element, addEventListener: (name, fn) => { documentEvents[name] = fn; } };
  const window = { HomeChooser: { ownAppId: () => 'sala', getInfo: () => new Promise(() => {}) },
    addEventListener: (name, fn) => { windowEvents[name] = fn; }, focus() {} };
  function Image() { images.push(this); }
  class Clock extends Date { static now() { return now; } }
  function setTimeoutFake(fn, ms) { const id = ++next; timers.set(id, { fn, at: now + ms }); return id; }
  function advance(ms) {
    const until = now + ms;
    while (true) {
      const due = [...timers].filter(([, t]) => t.at <= until).sort((a, b) => a[1].at - b[1].at)[0];
      if (!due) break;
      now = due[1].at; timers.delete(due[0]); due[1].fn();
    }
    now = until;
  }
  vm.runInNewContext(fs.readFileSync(new URL('../App/webos/sala-launcher/launcher.js', import.meta.url), 'utf8'), {
    window, document, Image, Date: Clock, Math, Promise, console, encodeURIComponent,
    setTimeout: setTimeoutFake, clearTimeout: id => timers.delete(id), setInterval: (fn, ms) => intervals.push({ fn, ms })
  });
  documentEvents.DOMContentLoaded();
  function success(index) { images[index].onload(); }
  function ready() {
    const token = decodeURIComponent(element('tezcatl-frame').src.split('carga=')[1]);
    windowEvents.message({ origin: 'http://pantalla-b.invalid', source: element('tezcatl-frame').contentWindow,
      data: { tezcatl: 'sala-lista', carga: token } });
  }
  return { element, images, success, ready, advance, documentEvents, windowEvents, check: () => intervals.find(x => x.ms === 15000).fn() };
}

test('solo muestra Sala cuando confirma la carga; reintenta si la página no responde', () => {
  const tv = inicio();
  tv.success(1);
  assert.equal(tv.element('tezcatl-view').hidden, true);
  assert.match(tv.element('tezcatl-frame').src, /\/sala\?inicio=webos/);
  tv.advance(12000);
  assert.equal(tv.element('tezcatl-frame').src, 'about:blank');
  assert.match(tv.element('connection-status').textContent, /volverá a intentar/);
  // El próximo control periódico inicia una nueva carga; el servidor sí responde.
  tv.check();
  tv.success(3);
  tv.ready();
  assert.equal(tv.element('tezcatl-view').hidden, false);
  assert.equal(tv.element('connection-status').hidden, true);
});

test('si se usa el menú local durante la carga no lo interrumpe al llegar la respuesta', () => {
  const tv = inicio();
  tv.success(1);
  tv.documentEvents.keydown({ keyCode: 39, preventDefault() {} });
  tv.ready();
  assert.equal(tv.element('tezcatl-view').hidden, true);
  assert.equal(tv.element('tezcatl-frame').src, 'about:blank');
});

test('si arranca sin servidor vuelve a abrir Sala cuando la conexión regresa', () => {
  const tv = inicio();
  tv.images.slice(0, 3).forEach(img => img.onerror());
  assert.match(tv.element('connection-status').textContent, /no responde/);
  tv.check();
  tv.success(4);
  assert.equal(tv.element('tezcatl-view').hidden, true);
  tv.ready();
  assert.equal(tv.element('tezcatl-view').hidden, false);
});

test('al iniciar espera el menú principal y no cancela la carga por teclas ajenas a la navegación', () => {
  const tv = inicio();
  assert.equal(tv.element('opening').hidden, false);
  assert.match(tv.element('opening').style.backgroundImage, /^url\("fondos\/(costa|montanas|cascadas)\.jpg"\)$/);
  assert.ok(tv.element('opening-credit').textContent);
  tv.success(1);
  tv.documentEvents.keydown({ keyCode: 447, preventDefault() {} });
  tv.ready();
  assert.equal(tv.element('opening').hidden, true);
  assert.equal(tv.element('tezcatl-view').hidden, false);
});

test('si no hay conexión, permite acceder a las aplicaciones tras la espera', () => {
  const tv = inicio();
  tv.images.slice(0, 3).forEach(img => img.onerror());
  tv.advance(12000);
  assert.equal(tv.element('opening').hidden, true);
  assert.match(tv.element('connection-status').textContent, /no responde/);
});
