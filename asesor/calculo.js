// Cálculos patrimoniales puros (sin DOM ni red). Todo lo que la app afirma con números sale de aquí:
// el asesor de IA recibe estos resultados y no hace cuentas por su cuenta.

/** Clases de activo que puede elegir el usuario. `cesta` agrupa para el reparto; `diversificado` = ya reparte el riesgo por dentro. */
export const CLASES = {
  bolsa_global: { nombre: 'Fondo o ETF de bolsa mundial', cesta: 'bolsa', diversificado: true },
  bolsa_regional: { nombre: 'Fondo de un país o sector', cesta: 'bolsa', diversificado: false },
  acciones: { nombre: 'Acciones sueltas', cesta: 'acciones', diversificado: false },
  bonos: { nombre: 'Bonos y fondos de renta fija', cesta: 'renta', diversificado: true },
  efectivo: { nombre: 'Efectivo, ahorro y monetarios', cesta: 'renta', diversificado: true },
  inmuebles: { nombre: 'Inmuebles de inversión y REIT', cesta: 'inmuebles', diversificado: false },
  oro: { nombre: 'Oro y materias primas', cesta: 'oro', diversificado: false },
  cripto: { nombre: 'Criptomonedas', cesta: 'cripto', diversificado: false },
  trading: { nombre: 'Cuentas de trading', cesta: 'propio', diversificado: false },
  negocio: { nombre: 'Negocio propio', cesta: 'propio', diversificado: false },
  vivienda: { nombre: 'Vivienda donde vives', cesta: null, diversificado: false },
};

/**
 * Cestas con sus supuestos: `real` = rentabilidad anual compuesta por encima de la inflación, `vol` = volatilidad anual.
 * Son supuestos de planificación deliberadamente prudentes, no predicciones.
 */
export const CESTAS = {
  bolsa: { nombre: 'Bolsa diversificada', real: 0.045, vol: 0.16 },
  acciones: { nombre: 'Acciones sueltas', real: 0.04, vol: 0.28 },
  inmuebles: { nombre: 'Inmobiliario', real: 0.03, vol: 0.15 },
  cripto: { nombre: 'Cripto', real: 0, vol: 0.65 },
  propio: { nombre: 'Trading y negocio', real: 0, vol: 0.4 },
  oro: { nombre: 'Oro', real: 0.01, vol: 0.15 },
  renta: { nombre: 'Bonos y liquidez', real: 0.012, vol: 0.05 },
};
export const ORDEN_CESTAS = Object.keys(CESTAS);
const RIESGO_COMUN = new Set(['bolsa', 'acciones', 'inmuebles', 'cripto', 'propio']);

export const DEUDA_CARA = 8;      // TAE a partir de la cual amortizar gana a invertir
const num = (v) => (Number.isFinite(+v) && v !== null && v !== '' ? +v : 0);
const pos = (v) => Math.max(0, num(v));
const suma = (l, f) => l.reduce((t, x) => t + f(x), 0);

export const PERFIL_VACIO = {
  edad: null, edadJubilacion: null, pais: '', moneda: 'USD', ingresos: null, gastos: null, ingresosVariables: false,
  dependientes: 0, aporte: null, gastoJubilacion: null, otrasRentas: null, tasaRetiro: 4,
  riesgo: 3, caida: 'aguanto', objetivos: '', activos: [], deudas: [],
};

/** Deja un perfil siempre utilizable, venga de la base de datos, de un formulario o de la IA. */
export function normalizar(p = {}) {
  const lim = (v, a, b) => (v === null || v === undefined || v === '' || !Number.isFinite(+v) ? null : Math.min(b, Math.max(a, +v)));
  const txt = (v, n) => String(v ?? '').slice(0, n);
  return {
    edad: lim(p.edad, 16, 100), edadJubilacion: lim(p.edadJubilacion, 30, 100),
    pais: txt(p.pais, 60), moneda: /^[A-Z]{3}$/.test(p.moneda) ? p.moneda : 'USD',
    ingresos: lim(p.ingresos, 0, 1e9), gastos: lim(p.gastos, 0, 1e9), ingresosVariables: !!p.ingresosVariables,
    dependientes: Math.round(lim(p.dependientes, 0, 20) ?? 0), aporte: lim(p.aporte, 0, 1e9),
    gastoJubilacion: lim(p.gastoJubilacion, 0, 1e9), otrasRentas: lim(p.otrasRentas, 0, 1e9), tasaRetiro: lim(p.tasaRetiro, 2, 8) ?? 4,
    riesgo: Math.round(lim(p.riesgo, 1, 5) ?? 3), caida: ['vendo', 'aguanto', 'compro'].includes(p.caida) ? p.caida : 'aguanto',
    objetivos: txt(p.objetivos, 4000),
    activos: (Array.isArray(p.activos) ? p.activos : []).slice(0, 60).map((a, i) => ({
      id: txt(a?.id || `a${i}`, 40), nombre: txt(a?.nombre, 80), clase: CLASES[a?.clase] ? a.clase : 'efectivo', valor: pos(a?.valor),
    })),
    deudas: (Array.isArray(p.deudas) ? p.deudas : []).slice(0, 40).map((d, i) => ({
      id: txt(d?.id || `d${i}`, 40), nombre: txt(d?.nombre, 80), saldo: pos(d?.saldo), tae: Math.min(500, pos(d?.tae)),
    })),
  };
}

export const mesesColchon = (p) => (p.ingresosVariables ? 6 : 3) + (p.dependientes > 0 ? 3 : 0);

/** Foto actual: patrimonio, margen mensual, colchón y reparto de lo invertible (sin vivienda ni reserva de emergencia). */
export function resumen(p) {
  const total = suma(p.activos, (a) => a.valor), deuda = suma(p.deudas, (d) => d.saldo);
  const efectivo = suma(p.activos.filter((a) => a.clase === 'efectivo'), (a) => a.valor);
  const gastos = num(p.gastos), colchonObjetivo = gastos * mesesColchon(p);
  const reserva = Math.min(efectivo, colchonObjetivo);
  const importes = Object.fromEntries(ORDEN_CESTAS.map((k) => [k, 0]));
  for (const a of p.activos) { const c = CLASES[a.clase].cesta; if (c) importes[c] += a.valor; }
  importes.renta -= reserva;
  const invertible = suma(ORDEN_CESTAS, (k) => importes[k]);
  const pesos = Object.fromEntries(ORDEN_CESTAS.map((k) => [k, invertible ? (importes[k] / invertible) * 100 : 0]));
  return {
    total, deuda, neto: total - deuda, efectivo, reserva, colchonObjetivo, mesesCubiertos: gastos ? efectivo / gastos : null,
    margen: p.ingresos === null || p.gastos === null ? null : p.ingresos - p.gastos,
    tasaAhorro: p.ingresos && p.gastos !== null ? ((p.ingresos - p.gastos) / p.ingresos) * 100 : null,
    importes, invertible, pesos,
  };
}

/** Reparto de referencia (suma 100): el horizonte marca cuánto riesgo cabe y la tolerancia le pone techo. */
export function repartoReferencia(p) {
  const anos = p.edad !== null && p.edadJubilacion !== null ? Math.max(0, p.edadJubilacion - p.edad) : 15;
  const porHorizonte = anos >= 25 ? 90 : anos >= 15 ? 80 : anos >= 10 ? 65 : anos >= 5 ? 45 : anos >= 3 ? 25 : 10;
  let techo = [25, 45, 65, 80, 95][p.riesgo - 1];
  if (p.caida === 'vendo') techo = Math.min(techo, 45);
  const riesgo = Math.min(porHorizonte, techo);
  const cripto = p.riesgo >= 4 && riesgo >= 65 ? (p.riesgo === 5 ? 5 : 3) : 0;
  const acciones = p.riesgo >= 4 && riesgo >= 65 ? 5 : 0;
  const inmuebles = Math.round(riesgo * 0.08);
  const oro = riesgo >= 25 ? 5 : 0;
  const bolsa = riesgo - cripto - acciones - inmuebles;
  return { bolsa, acciones, inmuebles, cripto, propio: 0, oro, renta: 100 - riesgo - oro };
}

/** Avisos de "todo en la misma cesta". Peso sobre lo invertible salvo que se diga otra cosa. */
export function concentracion(p, r = resumen(p)) {
  const avisos = [];
  if (!r.invertible) return avisos;
  const pct = (v) => (v / r.invertible) * 100;
  for (const a of p.activos) {
    const c = CLASES[a.clase];
    if (!c.cesta || c.diversificado) continue;
    const peso = pct(a.valor), limite = a.clase === 'bolsa_regional' ? 25 : a.clase === 'inmuebles' ? 40 : 10;
    if (peso > limite) avisos.push({ tipo: 'posicion', cesta: c.cesta, nombre: a.nombre || c.nombre, peso, limite, exceso: a.valor - (limite / 100) * r.invertible });
  }
  for (const [cesta, limite] of [['acciones', 20], ['cripto', 10], ['propio', 15]]) {
    if (r.pesos[cesta] > limite && !avisos.some((x) => x.cesta === cesta)) avisos.push({ tipo: 'cesta', cesta, nombre: CESTAS[cesta].nombre, peso: r.pesos[cesta], limite, exceso: r.importes[cesta] - (limite / 100) * r.invertible });
  }
  const anos = p.edad !== null && p.edadJubilacion !== null ? p.edadJubilacion - p.edad : 0;
  const parado = r.efectivo - r.reserva;
  if (anos > 10 && pct(parado) > 30) avisos.push({ tipo: 'parado', cesta: 'renta', nombre: 'Efectivo sin invertir', peso: pct(parado), limite: 30, exceso: parado - 0.3 * r.invertible });
  return avisos.sort((a, b) => b.peso - a.peso);
}

/** Orden de trabajo de un planificador: caja, colchón, deuda cara, colchón completo, invertir, repartir. */
export function prioridades(p, r = resumen(p)) {
  const caras = p.deudas.filter((d) => d.saldo > 0 && d.tae >= DEUDA_CARA).sort((a, b) => b.tae - a.tae);
  const saldoCaro = suma(caras, (d) => d.saldo), hayGastos = num(p.gastos) > 0, hayFlujo = r.margen !== null;
  const avisos = concentracion(p, r);
  const pasos = [
    { id: 'margen', ok: hayFlujo && r.margen > 0, falta: hayFlujo ? Math.max(0, -r.margen) : null },
    { id: 'colchon_inicial', ok: hayGastos && r.efectivo >= num(p.gastos), falta: Math.max(0, num(p.gastos) - r.efectivo) },
    { id: 'deuda_cara', ok: !saldoCaro, falta: saldoCaro, deudas: caras },
    { id: 'colchon', ok: hayGastos && r.efectivo >= r.colchonObjetivo, falta: Math.max(0, r.colchonObjetivo - r.efectivo), meses: mesesColchon(p) },
    { id: 'invertir', ok: num(p.aporte) > 0, falta: null },
    { id: 'repartir', ok: r.invertible > 0 && !avisos.length, falta: null, avisos },
  ];
  let actual = false;
  return pasos.map(({ ok, ...x }) => { const estado = ok ? 'hecho' : actual ? 'despues' : 'ahora'; if (!ok) actual = true; return { ...x, estado }; });
}

/** Rentabilidad real compuesta y volatilidad de una mezcla (los activos de riesgo se mueven juntos; bonos y oro, casi por su cuenta). */
export function supuestosMezcla(pesos) {
  const w = ORDEN_CESTAS.map((k) => num(pesos[k]) / 100);
  let varianza = 0, media = 0;
  ORDEN_CESTAS.forEach((a, i) => {
    media += w[i] * (CESTAS[a].real + CESTAS[a].vol ** 2 / 2);
    ORDEN_CESTAS.forEach((b, j) => {
      const corr = i === j ? 1 : RIESGO_COMUN.has(a) && RIESGO_COMUN.has(b) ? 0.6 : 0.1;
      varianza += w[i] * w[j] * CESTAS[a].vol * CESTAS[b].vol * corr;
    });
  });
  return { real: media - varianza / 2, vol: Math.sqrt(varianza) };
}

// Aleatoriedad con semilla: el mismo perfil da siempre el mismo resultado.
function generador(semilla) {
  let s = semilla >>> 0;
  const u = () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u());
}
const cuantil = (orden, q) => { const i = (orden.length - 1) * q, b = Math.floor(i); return orden[b] + (orden[Math.min(b + 1, orden.length - 1)] - orden[b]) * (i - b); };

/**
 * Proyección hasta la jubilación en dinero de hoy: 2000 futuros posibles.
 * Devuelve la banda 10/50/90 por año, la probabilidad de llegar a la meta y el aporte mensual que la alcanza en 3 de cada 4 futuros.
 */
export function proyectar({ capital = 0, aporteMensual = 0, anos, pesos, meta = 0, n = 2000, semilla = 7 }) {
  const T = Math.max(0, Math.min(80, Math.round(num(anos))));
  const { real, vol } = supuestosMezcla(pesos), z = generador(semilla);
  const mu = Math.log(1 + real), C = pos(capital), A = pos(aporteMensual) * 12;
  const porAno = Array.from({ length: T + 1 }, () => new Array(n));
  const necesarios = new Array(n);
  for (let k = 0; k < n; k++) {
    let inicial = 1, unidad = 0;                 // valor final de 1 invertido hoy y de 1 al año repartido en el tiempo
    porAno[0][k] = C;
    for (let t = 1; t <= T; t++) {
      const f = Math.exp(mu + vol * z());
      inicial *= f; unidad = unidad * f + Math.sqrt(f);   // aportes a mitad de año, de media
      porAno[t][k] = C * inicial + A * unidad;
    }
    necesarios[k] = unidad ? Math.max(0, (meta - C * inicial) / unidad / 12) : (C >= meta ? 0 : Infinity);
  }
  const exito = meta > 0 ? porAno[T].filter((v) => v >= meta).length / n : null;
  const caminos = Array.from({ length: Math.min(28, n) }, (_, k) => porAno.map((v) => v[k]));   // muestra para dibujar, antes de ordenar
  const banda = porAno.map((v, ano) => { v.sort((a, b) => a - b); return { ano, p10: cuantil(v, 0.1), p50: cuantil(v, 0.5), p90: cuantil(v, 0.9) }; });
  necesarios.sort((a, b) => a - b);
  return { banda, caminos, final: banda[T], exito, aporteNecesario: meta > 0 && T > 0 ? cuantil(necesarios, 0.75) : null, supuestos: { real, vol }, anos: T, meta, aportado: C + A * T };
}

export const metaJubilacion = (p) => (p.gastoJubilacion === null ? 0 : Math.max(0, p.gastoJubilacion - num(p.otrasRentas)) * 12 / (p.tasaRetiro / 100));

/** Capital que cuenta para la jubilación: lo invertible sin cuentas de trading ni negocio, que no se pueden dar por seguras. */
export function jubilacion(p, cambios = {}) {
  const q = normalizar({ ...p, ...cambios }), r = resumen(q);
  if (q.edad === null || q.edadJubilacion === null || q.edadJubilacion <= q.edad) return null;
  const capital = cambios.capital !== undefined ? pos(cambios.capital) : r.invertible - r.importes.propio;
  return { capital, ...proyectar({ capital, aporteMensual: q.aporte ?? 0, anos: q.edadJubilacion - q.edad, pesos: repartoReferencia(q), meta: metaJubilacion(q) }) };
}

/** Datos que faltan para poder aconsejar en serio. */
export function faltan(p) {
  const f = [];
  if (p.edad === null) f.push('edad');
  if (!p.pais) f.push('país de residencia fiscal');
  if (p.ingresos === null) f.push('ingresos');
  if (p.gastos === null) f.push('gastos');
  if (!p.activos.length) f.push('ahorros e inversiones');
  if (p.edadJubilacion === null) f.push('edad de jubilación');
  if (p.gastoJubilacion === null) f.push('gasto deseado al jubilarte');
  return f;
}

/** ¿Lleva un texto alguna cifra personal? Impide que un importe del perfil salga en una búsqueda web. */
export function cifraPrivada(texto, p) {
  const privadas = new Set([p.ingresos, p.gastos, p.aporte, p.gastoJubilacion, p.otrasRentas, ...p.activos.map((a) => a.valor), ...p.deudas.map((d) => d.saldo), resumen(p).total, resumen(p).neto]
    .filter((v) => v >= 1000).map((v) => String(Math.round(v))));
  const vistas = String(texto).match(/\d[\d.,\s]*\d|\d/g) || [];
  return vistas.some((s) => {
    const limpio = s.trim().replace(/[.,]\d{1,2}$/, '').replace(/[.,\s]/g, '');
    return privadas.has(limpio);
  });
}
