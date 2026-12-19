import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

test('Sala muestra las actividades recibidas de Quipu', async () => {
  const html = fs.readFileSync(new URL('../App/public/sala.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const codigo = html.match(/  function cargarSeguimiento\(\) \{[\s\S]*?\n  \}\n  document\.addEventListener\('click'/)[0].replace(/\n  document\.addEventListener\('click'$/, '');
  const lista = { innerHTML: '', scrollTop: 12, contains: () => false };
  const elementos = { '#listaSeguimiento': lista, '#esperaLista': {}, '#resumenSala': {} };
  const contexto = { document: { activeElement: {} }, $: selector => elementos[selector], T: { esc: String, pedir: () => Promise.resolve({ seguimiento: [{ id: '1', titulo: 'Pasear', inicio: '08:00' }] }) } };
  vm.runInNewContext(codigo + '\ncargarSeguimiento();', contexto);
  await new Promise(resolve => setImmediate(resolve));
  assert.match(lista.innerHTML, /Pasear/);
  assert.match(elementos['#esperaLista'].innerHTML, /Pasear/);
  assert.equal(elementos['#resumenSala'].textContent, '');
  assert.equal(lista.scrollTop, 12);
});


