// Adaptador local de pruebas sin sockets. Solo para la suite sin red.
import http from 'node:http';
import { Readable, Writable, PassThrough } from 'node:stream';
import { syncBuiltinESMExports } from 'node:module';
const map = new Map();
let counter=28001;
http.Server.prototype.listen=function(port,host,cb){
  if (port!==0 || host!=='127.0.0.1') throw new Error('Dirección fuera del simulador');
  this.id=counter++;
  map.set(this.id,this);
  if(cb)this.once('listening',cb);
  process.nextTick(()=>this.emit('listening'));
  return this;
};
http.Server.prototype.address=function(){return {address:'127.0.0.1',port:this.id,family:'IPv4'}};
http.Server.prototype.close=function(cb){map.delete(this.id);process.nextTick(()=>{this.emit('close');if(cb)cb()});return this};
http.Server.prototype.closeAllConnections=function(){};
function dispatch(opts,body,resolve,reject){
  const srv=map.get(Number(opts.port));
  if(!srv||opts.hostname!=='127.0.0.1') return reject(new Error('Solo se admiten servidores simulados de esta prueba'));
  const req=Readable.from(body?[Buffer.from(body)]:[]);
  Object.assign(req,{socket:{remoteAddress:'127.0.0.1'},headers:{host:'127.0.0.1:'+opts.port,...Object.fromEntries(new Headers(opts.headers||{}))},method:opts.method||'GET',url:opts.path});
  const chunks=[];
  const res=new Writable({write(data,enc,next){chunks.push(Buffer.from(data)); next()}});
  res.statusCode=200;
  res.headers={};
  res.setHeader=function(k,v){this.headers[k.toLowerCase()]=String(v)};
  res.writeHead=function(code,headers={}){this.statusCode=code;this.headersSent=true;for(const [k,v] of Object.entries(headers))this.setHeader(k,v);return this};
  res.on('error',reject);
  res.once('finish',()=>resolve({code:res.statusCode,headers:res.headers,body:Buffer.concat(chunks)}));
  try{srv.emit('request',req,res)}catch(e){reject(e)}
}
globalThis.fetch=async (url,init={})=>{
  const u=new URL(url);
  if(u.protocol!=='http:'||u.hostname!=='127.0.0.1')throw new Error('Servicio externo ausente');
  const r=await new Promise((ok,no)=>dispatch({port:u.port,hostname:u.hostname,path:u.pathname+u.search,method:init.method,headers:init.headers},init.body,ok,no));
  return new Response([204,304].includes(r.code)?null:r.body,{headers:r.headers,status:r.code});
};
http.request=(o,cb)=>{
  const req=new PassThrough(),chunks=[];
  req.on('data',d=>chunks.push(d));
  req.on('end',()=>dispatch(o,Buffer.concat(chunks),r=>{
    const res=Readable.from([r.body]);res.headers=r.headers;res.statusCode=r.code;cb(res);
  },e=>req.emit('error',e)));
  return req;
};
syncBuiltinESMExports();
