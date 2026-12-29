// Genera ticker/foto.json: los precios con los que se abre el ticker antes de conectar la fuente en vivo.
// Fuentes públicas sin clave: Crypto.com (acciones, ETF, materias primas y cripto), BCE vía Frankfurter (divisas) y FRED (índices y tipos).
import { execFile } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { CATALOGO, leerRespuesta, leerTickers } from '../ticker/datos.js';

const precios = {};
const rpc = await fetch('https://mcp.crypto.com/market-data/mcp', { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'get_tickers', arguments: {} } }) });
const texto = await rpc.text(), linea = texto.split('\n').find((l) => l.startsWith('data:'))?.slice(5) ?? texto;
for (const [id, q] of Object.entries(leerTickers(leerRespuesta(JSON.parse(linea).result)))) precios[id] = q;

const desde = new Date(Date.now() - 12 * 864e5).toISOString().slice(0, 10);
const fx = await (await fetch(`https://api.frankfurter.dev/v1/${desde}..?base=USD`)).json();
const dias = Object.keys(fx.rates).sort().slice(-2), tasa = (d, k) => (k === 'USD' ? 1 : fx.rates[d][k]);
for (const a of CATALOGO.values()) if (a.origen === 'fx') {
  const [x, y] = dias.map((d) => tasa(d, a.clave.slice(3)) / tasa(d, a.clave.slice(0, 3)));
  precios[a.id] = { p: +y.toPrecision(6), c: (y / x - 1) * 100, h: null, l: null, v: null, t: Date.parse(`${dias[1]}T14:15:00Z`), f: 'BCE' };
}
// FRED corta las conexiones de fetch de Node; con curl responde.
const curl = promisify(execFile);
await Promise.all([...CATALOGO.values()].filter((a) => a.origen === 'fred').map(async (a) => {
  const { stdout } = await curl('curl', ['-sf', '-m', '20', '--retry', '2', `https://fred.stlouisfed.org/graph/fredgraph.csv?id=${a.clave}&cosd=${desde}`]).catch(() => ({ stdout: '' }));
  const [x, y] = stdout.trim().split('\n').slice(1).map((l) => l.split(',')).filter((l) => l[1]?.trim()).slice(-2);
  if (!y) return console.warn('sin respuesta de FRED:', a.clave);
  precios[a.id] = { p: +y[1], c: a.clase === 'bonos' ? (y[1] - x[1]) * 100 : (y[1] / x[1] - 1) * 100, h: null, l: null, v: null, t: Date.parse(`${y[0]}T21:00:00Z`), f: 'FRED' };
}));
for (const q of Object.values(precios)) if (q.c !== null) q.c = +q.c.toFixed(3);
await writeFile(new URL('../ticker/foto.json', import.meta.url), JSON.stringify({ en: Date.now(), precios }).replace(/("[A-Z:0-9]+":\{"p")/g, '\n$1') + '\n');
console.log(Object.keys(precios).length, 'precios');
