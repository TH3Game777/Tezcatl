import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { configurarInicio } = require('../App/webos/sala-boot/boot-config.cjs');

test('solo cambia el arranque con botón normal, conservando HDMI y accesos directos', () => {
  const original = { common: { firstApp: { firstAppInNormal: '{LAST_INPUT_APP}' }, firstAppByPowerOnReason: {
    remoteKey: '{LAST_APP}', localKey: '{LAST_APP}', netflix: 'netflix', amazon: 'amazon'
  } }, otros: { valor: true } };
  const resultado = configurarInicio(original);
  assert.equal(resultado.common.firstAppByPowerOnReason.remoteKey, 'co.tezcatl.sala');
  assert.equal(resultado.common.firstAppByPowerOnReason.localKey, 'co.tezcatl.sala');
  assert.equal(resultado.common.firstAppByPowerOnReason.netflix, 'netflix');
  assert.equal(resultado.common.firstApp.firstAppInNormal, '{LAST_INPUT_APP}');
  assert.equal(original.common.firstAppByPowerOnReason.remoteKey, '{LAST_APP}');
});

test('rechaza configuraciones desconocidas o ya personalizadas', () => {
  assert.throws(() => configurarInicio({}), /estructura/);
  assert.throws(() => configurarInicio({ common: { firstAppByPowerOnReason: { remoteKey: 'otra.app', localKey: '{LAST_APP}' } } }), /personalizado/);
});
