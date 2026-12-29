import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../asesor/calculo.js';

const base = (x = {}) => C.normalizar({
  edad: 35, edadJubilacion: 65, pais: 'España', moneda: 'EUR', ingresos: 4000, gastos: 2500, aporte: 800, gastoJubilacion: 2500, otrasRentas: 500, riesgo: 4,
  activos: [{ nombre: 'Cuenta', clase: 'efectivo', valor: 10000 }, { nombre: 'ETF mundial', clase: 'bolsa_global', valor: 20000 }, { nombre: 'Tesla', clase: 'acciones', valor: 15000 }, { nombre: 'Piso', clase: 'vivienda', valor: 200000 }],
  deudas: [{ nombre: 'Tarjeta', saldo: 3000, tae: 22 }, { nombre: 'Hipoteca', saldo: 120000, tae: 3 }], ...x,
});

test('resumen separa vivienda y reserva de emergencia de lo invertible', () => {
  const r = C.resumen(base());
  assert.equal(r.neto, 122000);
  assert.equal(r.margen, 1500);
  assert.equal(r.colchonObjetivo, 7500);
  assert.equal(r.invertible, 20000 + 15000 + 2500);
  assert.equal(Math.round(Object.values(r.pesos).reduce((a, b) => a + b)), 100);
});

test('el reparto de referencia siempre suma 100, sin negativos, y baja el riesgo al acercarse la meta', () => {
  for (let edad = 20; edad <= 64; edad += 4) for (let riesgo = 1; riesgo <= 5; riesgo++) for (const caida of ['vendo', 'aguanto', 'compro']) {
    const w = Object.values(C.repartoReferencia(base({ edad, riesgo, caida })));
    assert.equal(w.reduce((a, b) => a + b), 100);
    assert.ok(w.every((x) => x >= 0));
  }
  assert.ok(C.repartoReferencia(base({ edad: 63 })).bolsa < C.repartoReferencia(base({ edad: 30 })).bolsa);
  assert.equal(C.repartoReferencia(base({ riesgo: 5, caida: 'vendo' })).cripto, 0);
});

test('detecta posiciones concentradas y calcula el exceso', () => {
  const [a] = C.concentracion(base());
  assert.equal(a.nombre, 'Tesla');
  assert.equal(Math.round(a.peso), 40);
  assert.equal(a.exceso, 15000 - 3750);
  assert.deepEqual(C.concentracion(base({ activos: [{ clase: 'bolsa_global', valor: 50000 }] })), []);
});

test('prioridades: un solo paso "ahora" y la deuda cara va antes que invertir', () => {
  const pasos = C.prioridades(base());
  assert.deepEqual(pasos.map((x) => x.estado), ['hecho', 'hecho', 'ahora', 'hecho', 'hecho', 'despues']);
  assert.equal(pasos[2].falta, 3000);
  assert.equal(C.prioridades(C.normalizar({})).filter((x) => x.estado === 'ahora').length, 1);
  assert.equal(C.mesesColchon(base({ ingresosVariables: true, dependientes: 2 })), 9);
});

test('la proyección es reproducible, ordenada y coherente con el aporte necesario', () => {
  const p = base(), j = C.jubilacion(p);
  assert.equal(j.meta, 600000);
  assert.deepEqual(j.final, C.jubilacion(p).final);
  assert.ok(j.final.p10 < j.final.p50 && j.final.p50 < j.final.p90);
  assert.equal(j.banda.length, 31);
  const conNecesario = C.jubilacion(p, { aporte: j.aporteNecesario });
  assert.ok(Math.abs(conNecesario.exito - 0.75) < 0.01);
  assert.equal(C.jubilacion(base({ edad: 70 })), null);
});

test('la mediana sin volatilidad extra coincide con el interés compuesto', () => {
  const pesos = { renta: 100 }, { real } = C.supuestosMezcla(pesos);
  assert.ok(Math.abs(real - 0.012) < 1e-9);
  const { final } = C.proyectar({ capital: 1000, anos: 20, pesos });
  assert.ok(Math.abs(final.p50 / (1000 * 1.012 ** 20) - 1) < 0.02);
});

test('normalizar tolera basura', () => {
  const p = C.normalizar({ edad: 'x', moneda: '<b>', riesgo: 99, activos: [{ clase: 'nada', valor: -5 }, null], deudas: 'no' });
  assert.equal(p.edad, null); assert.equal(p.moneda, 'USD'); assert.equal(p.riesgo, 5);
  assert.equal(p.activos[0].valor, 0); assert.equal(p.activos.length, 2); assert.deepEqual(p.deudas, []);
});

test('ninguna cifra del perfil puede salir en una búsqueda', () => {
  const p = base();
  for (const q of ['invertir 15000 en bolsa', 'invertir 15.000 € hoy', 'tengo $20,000.00 en ETF', 'gano 4 000 al mes']) assert.ok(C.cifraPrivada(q, p), q);
  for (const q of ['rentabilidad bono 10 años diciembre 2026', 'S&P 500 PER actual', 'límite de aportación 24500']) assert.ok(!C.cifraPrivada(q, p), q);
});

// ---------- Agente ----------
import * as A from '../asesor/agente.js';

/** Imita `sample`: el modelo "llama" a las herramientas que indique el guion. */
function falso(guion, { webSearch = true, tools = true } = {}) {
  const llamadas = [];
  const f = async (input, opts = {}) => {
    llamadas.push({ input, opts });
    if (opts.webSearch) return { text: 'Bono a 10 años: 4,1 % (28 dic 2026)', truncated: false, sources: [{ url: 'https://ejemplo.com', title: 'x' }, { url: 'javascript:alert(1)', title: 'malo' }] };
    const salidas = [];
    for (const [nombre, arg] of guion) { const h = opts.tools?.find((x) => x.name === nombre); try { salidas.push(await h.execute(arg, { signal: new AbortController().signal })); } catch (e) { salidas.push(`Error: ${e.message}`); } }
    return { text: 'ok', truncated: false, salidas };
  };
  f.limits = async () => ({ maxPromptBytes: 262144, ...(tools ? { tools: { maxCount: 8 } } : {}), ...(webSearch ? { webSearch: { maxSearches: 5 } } : {}) });
  f.llamadas = llamadas;
  return f;
}

test('las búsquedas web nunca llevan la ficha ni importes personales', async () => {
  const s = falso([['investigar', { consulta: 'bonos a 10 años' }], ['investigar', { consulta: 'dónde invertir 15000' }]]);
  const fuentes = [];
  const r = await A.consultar(s, base(), [{ role: 'user', content: 'hola' }], { onFuentes: (f) => fuentes.push(...f) });
  const web = s.llamadas.filter((c) => c.opts.webSearch);
  assert.equal(web.length, 1);
  assert.ok(!/Tesla|15000|FICHA/.test(JSON.stringify(web[0].input)));
  assert.match(r.salidas[1], /importe personal/);
  assert.deepEqual(fuentes.map((f) => f.url), ['https://ejemplo.com']);
});

test('sin búsqueda web no se ofrece la herramienta y se avisa al asesor', async () => {
  const s = falso([], { webSearch: false });
  await A.consultar(s, base(), [{ role: 'user', content: 'hola' }]);
  assert.ok(!s.llamadas[0].opts.tools.some((x) => x.name === 'investigar'));
  assert.match(s.llamadas[0].input[0].content, /NO tienes búsqueda web/);
});

test('hay un tope de búsquedas y la proyección usa los cálculos propios', async () => {
  const s = falso([...Array(6).fill(['investigar', { consulta: 'oro' }]), ['proyectar_jubilacion', { aporte: 2000 }]]);
  const { salidas } = await A.consultar(s, base(), [{ role: 'user', content: 'hola' }]);
  assert.equal(s.llamadas.filter((c) => c.opts.webSearch).length, 4);
  assert.match(salidas[5], /máximo/);
  assert.equal(salidas[6].probabilidadPct, Math.round(C.jubilacion(base(), { aporte: 2000 }).exito * 100));
});

test('aplicarPropuesta actualiza por nombre, añade lo nuevo y normaliza', () => {
  const q = A.aplicarPropuesta(base(), { edad: 40, clave: 'x', activos: [{ nombre: 'tesla', valor: 9000 }, { nombre: 'Oro', clase: 'oro', valor: 1000 }], deudas: [{ nombre: 'Coche', saldo: 5000 }] });
  assert.equal(q.edad, 40); assert.equal(q.clave, undefined);
  assert.equal(q.activos.length, 5); assert.equal(q.activos[2].valor, 9000); assert.equal(q.activos[2].clase, 'acciones');
  assert.equal(q.deudas.at(-1).tae, 0);
});

test('los datos de mercado se validan: sin enlaces peligrosos ni informes vacíos', () => {
  const d = (n) => ({ nombre: n, valor: '1', url: 'javascript:x' });
  assert.equal(A.limpiarMercado({ datos: ['a', 'b', 'c', 'd'].map(d) }).datos[0].url, '');
  assert.throws(() => A.limpiarMercado({ datos: [] }));
  assert.throws(() => A.limpiarIdeas({}));
  assert.equal(A.limpiarIdeas({ ideas: [{ nombre: 'x', tesis: 'y', riesgo: 99 }] }).ideas[0].riesgo, 5);
});
