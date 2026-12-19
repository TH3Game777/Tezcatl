// Reproductor del comedor (notas «App comedor» C1, C2, C4, C5 y C6 de Quipu, aprobado el 8 dic 2026).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const vt = readFileSync(new URL('../App/public/videoteca.js', import.meta.url), 'utf8');
const comedor = readFileSync(new URL('../App/public/comedor.html', import.meta.url), 'utf8');

test('videoteca: sin imagen en imagen del navegador y con ventanita propia que conserva la cola', () => {
  new vm.Script(vt); // sintaxis válida
  assert.match(vt, /<video[^>]*disablepictureinpicture/);
  assert.match(vt, /data-rep-mini/);
  assert.match(vt, /data-rep-grande/);
  assert.match(vt, /function achicarRep\(si\)/);
  // Atrás con el video grande lo achica en vez de cortarlo.
  assert.match(vt, /!rep\.classList\.contains\('mini'\)\) return achicarRep\(true\)/);
  // Con la ventanita abierta el catálogo sí se vuelve a pintar.
  assert.match(vt, /rep\.classList\.contains\('mini'\)\) \{ pintar\(\)/);
});

test('comedor: el reloj del enrolado flota sobre los videos con sus botones y la hora', () => {
  for (const id of ['weedChip', 'weedChipReloj', 'weedChipHora', 'weedChipRol', 'weedChipLuz', 'weedChipLargo'])
    assert.ok(comedor.includes('id="' + id + '"'), id);
  assert.match(comedor, /\.capa\.abierta ~ \.weed-chip \{ display: flex; \}/);
  const scripts = [...comedor.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
  scripts.forEach(s => new vm.Script(s));
});

test('cocina: lavandería con tiempo general, jabón, suavizante y remojo (C11)', () => {
  const cocina = readFileSync(new URL('../App/public/cocina.html', import.meta.url), 'utf8');
  assert.ok(cocina.includes('id="lavanderia"'));
  for (const t of ['Echar el jabón', 'Echar el suavizante', 'Ropa en remojo', 'tz-lavanderia', 'pintarLav();'])
    assert.ok(cocina.includes(t), t);
  const scripts = [...cocina.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
  scripts.forEach(s => new vm.Script(s));
});
