const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

function crearComidasPendientes(archivo) {
  function leer() {
    if (!fs.existsSync(archivo)) return [];
    const contenido = JSON.parse(fs.readFileSync(archivo, 'utf8'));
    if (!Array.isArray(contenido)) throw new Error('No se pudieron leer las notas pendientes.');
    return contenido;
  }
  function guardar(notas) {
    fs.mkdirSync(path.dirname(archivo), { recursive: true });
    const temporal = archivo + '.' + crypto.randomUUID() + '.tmp';
    try { fs.writeFileSync(temporal, JSON.stringify(notas, null, 2), { mode: 0o600 }); fs.renameSync(temporal, archivo); }
    finally { try { fs.unlinkSync(temporal); } catch {} }
  }
  function crear(datos) {
    const actividad = String(datos?.actividad || '').trim();
    const titulo = String(datos?.titulo || '').trim();
    const fecha = String(datos?.fecha || '');
    if (!actividad || actividad.length > 300 || !titulo || titulo.length > 160 || !/^\d{4}-\d{2}-\d{2}$/.test(fecha) || new Date(fecha + 'T00:00:00Z').toISOString().slice(0, 10) !== fecha) throw new Error('Datos de comida no válidos.');
    const id = crypto.createHash('sha256').update(actividad).digest('hex');
    const notas = leer(), anterior = notas.find((x) => x.id === id);
    if (anterior) return anterior;
    const ahora = new Date();
    const nota = { id, actividad, titulo, fecha, hora: new Intl.DateTimeFormat('en-GB', {timeZone:'America/Bogota',hour:'2-digit',minute:'2-digit',hour12:false}).format(ahora), registradaEn: ahora.toISOString(), pendiente: true };
    notas.push(nota); guardar(notas); return nota;
  }
  function listar(fecha) { return leer().filter((x) => x.fecha === fecha && x.pendiente); }
  function resolver(id) {
    if (!/^[a-f0-9]{64}$/.test(String(id || ''))) throw new Error('Nota no válida.');
    const notas = leer(), nota = notas.find((x) => x.id === id);
    if (!nota) throw new Error('No se encontró la nota.');
    if (nota.pendiente) { nota.pendiente = false; nota.resueltaEn = new Date().toISOString(); guardar(notas); }
    return nota;
  }
  return { crear, listar, resolver };
}
module.exports = { crearComidasPendientes };
