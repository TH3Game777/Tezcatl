import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
const { crearComidasPendientes } = createRequire(import.meta.url)('../App/integraciones/comidas-pendientes.cjs');

test('nota pendiente: idempotente, conserva hora y no registra alimentos', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tezcatl-comidas-'));
  try {
    const archivo = path.join(dir, 'notas.json'), notas = crearComidasPendientes(archivo);
    const primera = notas.crear({ actividad:'tracker-log:prueba:2026-11-30:tarea', titulo:'Desayuno', fecha:'2026-11-30' });
    const repetida = notas.crear({ actividad:'tracker-log:prueba:2026-11-30:tarea', titulo:'Desayuno', fecha:'2026-11-30' });
    assert.deepEqual(repetida, primera);
    assert.match(primera.hora, /^\d\d:\d\d$/);
    assert.equal(primera.pendiente, true);
    assert.equal(primera.kcal, undefined);
    assert.equal(notas.listar('2026-11-30').length, 1);
    notas.resolver(primera.id);
    assert.equal(notas.listar('2026-11-30').length, 0);
    assert.equal(notas.crear({ actividad:'tracker-log:prueba:2026-11-30:tarea', titulo:'Desayuno', fecha:'2026-11-30' }).pendiente, false);
    fs.writeFileSync(archivo, 'datos dañados');
    assert.throws(() => notas.crear({ actividad:'otro', titulo:'Almuerzo', fecha:'2026-11-30' }));
    assert.equal(fs.readFileSync(archivo, 'utf8'), 'datos dañados');
  } finally { fs.rmSync(dir, { recursive:true, force:true }); }
});
