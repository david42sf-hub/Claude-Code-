import test from 'node:test';
import assert from 'node:assert/strict';
import * as D from '../ticker/datos.js';

const tk = (instrument_name, last, change, volume_value = '100') => ({ instrument_name, last, change, high: last, low: last, volume_value, timestamp: '2026-12-29T05:16:00Z' });
const hoy = new Date('2026-12-29T00:00:00Z');

test('el catálogo no repite activos y cada clase existe', () => {
  assert.ok(D.CATALOGO.size > 270);
  for (const a of D.CATALOGO.values()) { assert.ok(D.CLASES[a.clase], a.id); assert.ok(a.n && a.s && a.sector, a.id); }
  assert.equal(D.CATALOGO.get('FX:EURUSD').s, 'EUR/USD');
});
test('lee la respuesta del conector como objeto y como texto con JSON', () => {
  const data = [tk('BTCUSD', '49143.47', '0.018')];
  for (const r of [{ structuredContent: { data } }, { payload: `Here is the data ${JSON.stringify({ data })}` }, { content: [{ type: 'text', text: `x ${JSON.stringify({ data })}` }] }]) assert.equal(D.leerRespuesta(r)[0].instrument_name, 'BTCUSD');
  assert.deepEqual(D.leerRespuesta({ payload: 'sin datos' }), []);
  assert.equal(D.leerRespuesta({ payload: data[0] }).length, 1);
});
test('convierte tickers, descarta duplicados, vencidos y estables, y da de alta lo nuevo', () => {
  const cat = new Map(D.CATALOGO);
  const q = D.leerTickers([tk('BTCUSD', '49143.47', '0.0180'), tk('BTCUSDPERP', '49136', '0.018'), tk('NVDAUSDPERP', '142.39', '0.0196'), tk('NUEVAUSDPERP', '10', '0'), tk('BTCUSD261225', '1', '0'), tk('BTCUSD270326', '49266', '0.0018'), tk('USDTUSD', '1', '0'), tk('MALUSD', 'x', '0'), null], cat, hoy);
  assert.deepEqual(Object.keys(q).sort(), ['BTCUSD', 'BTCUSD270326', 'NUEVAUSDPERP', 'NVDAUSDPERP']);
  assert.ok(Math.abs(q.NVDAUSDPERP.c - 1.96) < 1e-9);
  assert.equal(cat.get('NUEVAUSDPERP').sector, 'Otras cotizadas');
  assert.equal(cat.get('BTCUSD270326').s, 'BTC mar27');
});
test('la media por sector ignora lo que no se ha negociado', () => {
  const q = { NVDAUSDPERP: { p: 1, c: 2, v: 5 }, AMDUSDPERP: { p: 1, c: 4, v: 5 }, MUUSDPERP: { p: 1, c: 0, v: 0 } };
  const s = D.sectores('acciones', q); assert.equal(s[0].sector, 'Semiconductores'); assert.equal(s[0].media, 3); assert.equal(s[0].n, 2); assert.equal(s.at(-1).media, null);
  assert.equal(D.sectores('indices', { 'FRED:SP500': { p: 1, c: 1 }, 'FRED:VIXCLS': { p: 1, c: -9 } }).find((x) => x.sector === 'Estados Unidos').media, 1);
});
test('las filas del muro respetan el máximo y solo llevan activos con precio', () => {
  const q = Object.fromEntries([...D.CATALOGO.keys()].filter((id) => !id.startsWith('WEB:')).map((id) => [id, { p: 1, c: 1, v: 1 }]));
  for (const sel of [{ tipo: 'portada' }, { tipo: 'clase', id: 'cripto' }, { tipo: 'clase', id: 'acciones', sector: 'Semiconductores' }, { tipo: 'clase', id: 'bonos' }]) for (const max of [1, 3, 6]) {
    const f = D.filas(sel, q, { max }); assert.ok(f.length >= 1 && f.length <= max); f.forEach((x) => x.ids.forEach((id) => assert.ok(q[id])));
  }
  assert.deepEqual(D.filas({ tipo: 'clase', id: 'futuros', sector: 'Granos' }, q), []);
  assert.deepEqual(D.filas({ tipo: 'lista', id: 'a' }, q, { listas: [{ id: 'a', nombre: 'Yo', ids: ['BTCUSD', 'NOEXISTE'] }] })[0].ids, ['BTCUSD']);
});
test('los precios de la web exigen número, fecha y haber sido pedidos', () => {
  const r = D.limpiarWeb({ precios: [{ id: 'WEB:ES', precio: 7450.25, cambio: 0.3, fecha: '28 dic 2026', fuente: 'CME', url: 'javascript:alert(1)' }, { id: 'WEB:NQ', precio: 28000, cambio: 1 }, { id: 'WEB:ZC', precio: '-', fecha: 'hoy' }, { id: 'BTCUSD', precio: 1, fecha: 'hoy' }] }, ['WEB:ES', 'WEB:NQ', 'WEB:ZC'], 5);
  assert.deepEqual(Object.keys(r), ['WEB:ES']); assert.equal(r['WEB:ES'].url, ''); assert.equal(r['WEB:ES'].t, 5);
  assert.deepEqual(D.limpiarWeb(null, []), {});
});
test('busca por símbolo y por nombre sin acentos', () => {
  assert.equal(D.buscar('nvda')[0].id, 'NVDAUSDPERP'); assert.equal(D.buscar('petroleo')[0].clase, 'futuros'); assert.equal(D.buscar('ORO')[0].id, 'XAUUSDPERP'); assert.deepEqual(D.buscar('  '), []);
});
test('normaliza la configuración guardada', () => {
  const c = D.normalizarConfig({ listas: [{ id: 'a', nombre: 'X', ids: ['BTCUSD', 'BTCUSD', 3] }, null, {}], propios: ['itx.mc', '<>'], ajustes: { velocidad: 99, filas: '2' } });
  assert.deepEqual(c.listas, [{ id: 'a', nombre: 'X', ids: ['BTCUSD'] }]); assert.deepEqual(c.propios, ['ITX.MC']); assert.deepEqual(c.ajustes, { velocidad: 10, filas: 2, rango: true });
  assert.equal(D.normalizarConfig(null).ajustes.velocidad, 4);
});
test('formatea precios de cualquier tamaño y cambios', () => {
  assert.equal(D.precio(49143.47), '49.143'); assert.equal(D.precio(142.39), '142,39'); assert.equal(D.precio(0.000003788), '0,000003788');
  const b = { clase: 'bonos' }, a = { clase: 'cripto', origen: 'spot' };
  assert.equal(D.cambio(b, { c: 1 }), '▲ 1 pb'); assert.equal(D.cambio(a, { c: -1.234 }), '▼ 1,23\u00a0%'); assert.equal(D.cambio(a, { c: null }), '');
});
test('ordena las velas por fecha', () => {
  const v = D.leerVelas({ structuredContent: { data: [{ timestamp: '2026-12-29T05:00:00Z', open: '2', high: '3', low: '1', close: '2' }, { timestamp: '2026-12-29T04:00:00Z', open: '1', high: '3', low: '1', close: '2' }, { timestamp: 'x', open: '1' }] } });
  assert.equal(v.length, 2); assert.equal(v[0].o, 1);
});
