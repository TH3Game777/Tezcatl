'use strict';

// Conserva toda la configuración del televisor y sus accesos directos; solo cambia
// el encendido mediante el botón físico o el botón normal del control remoto.
function configurarInicio(original) {
  if (!original || typeof original !== 'object' || !original.common || !original.common.firstAppByPowerOnReason) {
    throw new Error('La configuración de arranque no tiene la estructura esperada.');
  }
  var copia = JSON.parse(JSON.stringify(original));
  var motivos = copia.common.firstAppByPowerOnReason;
  ['remoteKey', 'localKey'].forEach(function (motivo) {
    if (motivos[motivo] !== '{LAST_APP}') {
      throw new Error('El arranque para ' + motivo + ' ya fue personalizado; no se modificó.');
    }
    motivos[motivo] = 'co.tezcatl.sala';
  });
  return copia;
}

module.exports = { configurarInicio: configurarInicio };
