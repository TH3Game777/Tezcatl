// Ejecutar desde App con npm test o desde otra carpeta con node Pruebas/ejecutar.mjs.
import { mkdtempSync, readdirSync, realpathSync, rmSync, cpSync, appendFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join, basename } from 'node:path';
import { spawnSync } from 'node:child_process';

const carpeta = dirname(fileURLToPath(import.meta.url));
const publico = dirname(carpeta);
const base = realpathSync.native(tmpdir());
const simular = process.argv.includes('--sin-red');
const adaptador = simular ? './http-simulado.mjs' : './aislar.mjs';
const red = simular ? [] : ['--allow-net'];
console.log(simular ? 'HTTP simulado en memoria sin red' : 'HTTP efímero de bucle local');
const entorno = { ...process.env };
for (const key of Object.keys(entorno)) {
  if (/^(?:TEZCATL_|NODE_|HTTPS?_PROXY|ALL_PROXY)/i.test(key)) delete entorno[key];
}
let total = 0, fallos = 0;
for (const archivo of readdirSync(carpeta).filter(f => f.endsWith('.test.mjs')).sort()) {
  const tmp = mkdtempSync(join(base, 'pantallas-'));
  try {
    const resultado = spawnSync(process.execPath, [
      '--permission', ...red, '--allow-fs-read=' + publico,
      '--allow-fs-read=' + tmp, '--allow-fs-write=' + tmp,
      '--import', adaptador, '--test-isolation=none', '--test', '--test-reporter=tap',
      archivo
    ], {
      env: { ...entorno, TEMP: tmp, TMP: tmp, TMPDIR: tmp, TEZCATL_PRUEBA: '1' },
      cwd: carpeta, encoding: 'utf8', timeout: 45000, windowsHide: true
    });
    const salida = resultado.stdout || '';
    const aprobadas = Number(salida.match(/^# pass (\d+)/m)?.[1] || 0);
    const esperadas = Number(salida.match(/^# tests (\d+)/m)?.[1] || 0);
    total += aprobadas;
    if (resultado.status !== 0 || !esperadas || aprobadas !== esperadas) {
      fallos++;
      console.error(archivo, resultado.error || '', resultado.stderr, salida);
    } else console.log(archivo, aprobadas, 'correctas');
  } finally {
    if (dirname(tmp) !== base || !basename(tmp).startsWith('pantallas-')) throw new Error('Temporal inesperado');
    rmSync(tmp, { recursive:true, force:true, maxRetries:3, retryDelay:200 });
  }
}
console.log('Pruebas aprobadas:', total, '| Archivos con incidencias:', fallos);
if (!total || fallos) process.exitCode = 1;

// En el ensayo se prueba primero la carpeta real y luego una actualización en un clon desechable.
if (!process.exitCode) {
  const tmp = mkdtempSync(join(base,'pantallas-'));
  const ejecutar = (raiz, paso) => {
    const res = spawnSync(process.execPath, [
      '--permission',...red,'--allow-fs-read='+raiz,'--allow-fs-read='+tmp,
      '--allow-fs-write='+join(tmp,'Privado'), '--import', adaptador,'ciclo.mjs', paso
    ], {
      env: {...entorno, TEMP:tmp, TMP:tmp, TMPDIR:tmp, TEZCATL_PRUEBA:'1'},
      cwd:join(raiz,'Pruebas'), encoding:'utf8',timeout:25000,windowsHide:true
    });
    if (res.status !== 0) throw new Error(String(res.error || '') + res.stderr + res.stdout);
    console.log(res.stdout.trim());
  };
  try {
    mkdirSync(join(tmp,'Privado'));
    ejecutar(publico,'inicio');
    const clon = join(tmp,'Público');
    for(const nombre of ['App','Pruebas']) {
      cpSync(join(publico,nombre),join(clon,nombre),{recursive:true,force:false,errorOnExist:true});
    }
    appendFileSync(join(clon,'App','public','nucleo.css'),'\n/* ensayo-actualizado */\n');
    ejecutar(clon,'actualizado');
    ejecutar(publico,'retorno');
  } finally {
    if (dirname(tmp) !== base || !basename(tmp).startsWith('pantallas-')) throw new Error('Temporal inesperado');
    rmSync(tmp,{recursive:true,force:true,maxRetries:3,retryDelay:200});
  }
}
