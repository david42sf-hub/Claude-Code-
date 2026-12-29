import test from 'node:test';
import assert from 'node:assert/strict';
import { ORIGINAL } from '../estrategia/datos.js';
import * as M from '../estrategia/motor.js';

const est = () => M.clon(ORIGINAL);
const ahora = { h: 10, m: 0 };
const ticketA = () => ({ setup: 'A', lado: 'largo', rango: 'r15', pasos: { a1: true }, tools: { ema9: 'favor', vwap: 'favor', delta: 'favor' }, no: {} });
const dia = (trades = [], niveles = {}) => ({ trades, niveles });
const t = (puntos) => ({ puntos, neto: puntos * 4 - 3.76 });

test('A entra solo con cierre, VWAP, delta y al menos una EMA', () => {
  assert.equal(M.evaluar(est(), ticketA(), dia(), ahora).estado, 'entra');
  for (const k of ['ema9', 'vwap', 'delta']) { const x = ticketA(); delete x.tools[k]; assert.equal(M.evaluar(est(), x, dia(), ahora).estado, 'espera', k); }
  const x = ticketA(); x.pasos = {}; assert.equal(M.evaluar(est(), x, dia(), ahora).estado, 'espera');
});
test('VWAP en contra descarta largos', () => {
  const x = ticketA(); x.tools.vwap = 'contra'; assert.equal(M.evaluar(est(), x, dia(), ahora).estado, 'no');
});
test('El VWAP en contra descarta largos también en B, pero no cortos', () => {
  const x = { setup: 'B', lado: 'largo', rango: 'r15', pasos: { b1: 1, b2: 1 }, tools: { big: 'favor', vwap: 'contra' } };
  assert.equal(M.evaluar(est(), x, dia(), ahora).estado, 'no');
  x.lado = 'corto'; assert.equal(M.evaluar(est(), x, dia(), ahora).estado, 'entra');
});
test('B no existe en el volumétrico y el rango de 15 no existe antes de las 9:45', () => {
  const x = { setup: 'B', lado: 'corto', rango: 'vol', pasos: { b1: 1, b2: 1 }, tools: { big: 'favor' } };
  assert.equal(M.evaluar(est(), x, dia(), ahora).estado, 'espera');
  assert.equal(M.evaluar(est(), ticketA(), dia(), { h: 9, m: 44 }).estado, 'espera');
  assert.equal(M.evaluar(est(), ticketA(), dia(), { h: 9, m: 45 }).estado, 'entra');
});
test('Reglas de no entrar y límites del día mandan sobre todo', () => {
  const x = ticketA(); x.no = { n2: true }; assert.equal(M.evaluar(est(), x, dia(), ahora).estado, 'no');
  assert.equal(M.evaluar(est(), ticketA(), dia([t(-20), t(-20), t(-20)]), ahora).estado, 'para');
  assert.equal(M.evaluar(est(), ticketA(), dia([t(20), t(-20), t(20), t(-20), t(20)]), ahora).estado, 'para');
  const e = est(); e.riesgo.maxPerdida = 80; assert.equal(M.evaluar(e, ticketA(), dia([t(-20)]), ahora).estado, 'para');
});
test('Stops seguidos: el aviso salta en 2 y una ganancia reinicia', () => {
  assert.ok(M.resumenDia(est(), [t(-20), t(-20)]).aviso);
  assert.equal(M.resumenDia(est(), [t(-20), t(-20), t(20)]).seguidos, 0);
  assert.equal(M.resumenDia(est(), [t(-20), t(0), t(-20)]).seguidos, 2);
});
test('La entrada debe estar en el lado correcto del rango', () => {
  const n = { r15H: '100', r15L: '50' }, x = ticketA(); x.entrada = '90';
  assert.equal(M.evaluar(est(), x, dia([], n), ahora).estado, 'espera');
  x.entrada = '101,5'; assert.equal(M.evaluar(est(), x, dia([], n), ahora).estado, 'entra');
});
test('TP, SL, niveles en medio y equilibrio', () => {
  const p = M.plan(est(), { lado: 'corto', entrada: '100' }, { lonL: '92', asiaL: '70', vwap: '110' });
  assert.deepEqual([p.tp, p.sl, p.estorban.map((x) => x.n)], [80, 120, ['Londres low']]);
  assert.equal(M.neto(ORIGINAL.riesgo, 20), 76.24);
  assert.ok(Math.abs(M.equilibrio(ORIGINAL.riesgo) - 0.5235) < 1e-9);
});
test('Editar la estrategia cambia el veredicto', () => {
  const e = est(); e.setups[0].min = 4; assert.equal(M.evaluar(e, ticketA(), dia(), ahora).estado, 'espera');
  assert.deepEqual(M.cambios(est(), (() => { const z = est(); z.riesgo.sl = 15; z.noEntro.pop(); return z; })()).length, 2);
});
test('El entrenador genera escenarios coherentes en ambos sentidos', () => {
  for (const k of Object.keys(M.TIPOS)) for (let s = 1; s <= 60; s++) for (const esp of [false, true]) {
    const g = M.escenario(k, s * 7919, esp), x = g.v.at(-1), w = g.ind.vwap.at(-1);
    assert.ok(g.v.every((c) => c.h >= Math.max(c.o, c.c) && c.l <= Math.min(c.o, c.c)));
    if (g.accion === 'largo' && k !== 'B') assert.ok(x.c > g.H && x.c > w && x.d > 0);
    if (g.accion === 'corto' && k !== 'B') assert.ok(x.c < g.L && x.c < w && x.d < 0);
    if (k === 'B') assert.ok(x.c < g.H && x.c > g.L && (g.accion === 'corto' ? x.c < x.o && x.d > 0 : x.c > x.o && x.d < 0));
  }
});
test('La respuesta del entrenador sale de la estrategia vigente', () => {
  for (const k of Object.keys(M.TIPOS)) for (let s = 1; s <= 60; s++) for (const esp of [false, true]) {
    const g = M.escenario(k, s * 104729, esp); assert.equal(M.respuesta(est(), g).accion, g.accion, k + s + esp);
  }
  const e = est(); e.setups[0].min = 6; assert.equal(M.respuesta(e, M.escenario('A15', 3, false)).accion, 'fuera');
});
test('Los ejemplos de la estrategia muestran lo que dicen', () => {
  for (const k of M.EJEMPLOS) for (let s = 1; s <= 12; s++) for (const esp of [false, true]) {
    const g = M.ejemplo(k, s, esp), z = esp ? -1 : 1, n = g.v.length - 1, x = g.v[n], t = g.v[n - 1], i = g.ind, ext = (c) => (esp ? c.h : c.l);
    assert.ok(g.v.every((c) => c.h >= Math.max(c.o, c.c) && c.l <= Math.min(c.o, c.c)));
    if (k !== 'ema14no') assert.ok(z * (x.c - x.o) > 0, k);
    const toca = { ema9: i.ema9, ema21: i.ema21, vwapR: i.vwap }[k];
    if (toca) assert.ok(z * (ext(t) - toca[n - 1]) <= 0 && z * (t.c - toca[n - 1]) > 0, k);
    if (k === 'retest') { const b = esp ? g.L : g.H; assert.ok(z * (ext(t) - b) <= 1 && z * (t.c - b) > 0); }
    if (k === 'delta') assert.ok(z * t.d < 0 && z * (t.c - t.o) > 0);
    if (k === 'ema14no') assert.ok(z * (x.c - i.ema14[n]) < 0);
  }
});
test('La continuación no tiene ventaja', () => {
  const g = M.escenario('A15', 5, false); let tp = 0, n = 3000;
  for (let i = 0; i < n; i++) tp += M.continuar(g, 'largo', ORIGINAL.riesgo, i * 31 + 7).res === 'tp';
  assert.ok(Math.abs(tp / n - 0.5) < 0.06, String(tp / n));
});
test('Lee las respuestas de TradeZella', () => {
  const m = M.leerMetricas('=== [1] a ===\nMetric Name,Value\ncumulative_pl,-3.5\ncumulative_total_count,8.0\n\n=== [2] b ===\nMetric Name,Value\n');
  assert.deepEqual(m, { a: { pl: -3.5, total_count: 8 }, b: {} });
  const p = M.leerPlaybooks('## Playbooks\nid,public_uid,title,description,tags,normal_trades_count,missed_trades_count\n12,ab,🟢 Uno,"dos\nlíneas, coma","",7,0\n\n## Rules\nx,y\n');
  assert.deepEqual(p, [{ id: '12', n: 'Uno', trades: 7 }]);
  assert.equal(M.leerNoticias('date,time,country,event\n2027-01-08,08:30,US,Non Farm Payrolls\n')[0].hora, '08:30');
});
