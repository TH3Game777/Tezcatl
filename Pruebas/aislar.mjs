// Solo se aceptan conexiones TCP hacia servidores efímeros de este mismo proceso.
import net from 'node:net';
import dgram from 'node:dgram';
import { syncBuiltinESMExports } from 'node:module';

const locales = new Set();
const escuchar = net.Server.prototype.listen;
const conectar = net.Socket.prototype.connect;
function bloquear() {
  throw new Error('La prueba solo admite servidores efímeros propios en 127.0.0.1.');
}
net.Server.prototype.listen = function (puerto, host, ...args) {
  if (puerto !== 0 || host !== '127.0.0.1') bloquear();
  this.once('listening', () => locales.add(this));
  this.once('close', () => locales.delete(this));
  return escuchar.call(this, puerto, host, ...args);
};
net.Socket.prototype.connect = function (...args) {
  const a = Array.isArray(args[0]) ? args[0] : args;
  const { host, port } = typeof a[0] === 'object' ? a[0] : { host: a[1], port: a[0] };
  if (host !== '127.0.0.1' || ![...locales].some(s => s.listening && s.address()?.port === Number(port))) bloquear();
  return conectar.apply(this, args);
};
dgram.createSocket = bloquear;
syncBuiltinESMExports();
