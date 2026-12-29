// Lógica pura de la app: sin DOM, para poder probarla con `npm test`.
export const PUNTO = { NQ: 20, MNQ: 2 };
export const RANGO = { vol: 'volumétrico', r15: 'rango de 15 min' };
export const clon = (o) => JSON.parse(JSON.stringify(o));
export const num = (v) => { if (v === null || v === undefined || String(v).trim() === '') return null; const n = Number(String(v).replace(',', '.')); return Number.isFinite(n) ? n : null; };
export const min = (hhmm) => { const [h, m] = String(hhmm || '').split(':').map(Number); return (h || 0) * 60 + (m || 0); };

/** Fecha y hora en Nueva York. */
export function nuevaYork(d = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', weekday: 'short' }).formatToParts(d).map((x) => [x.type, x.value]));
  const h = +p.hour, m = +p.minute, s = +p.second;
  return { dia: `${p.year}-${p.month}-${p.day}`, h, m, s, seg: h * 3600 + m * 60 + s, finde: p.weekday === 'Sat' || p.weekday === 'Sun' };
}

/** Minuto del día en que un rango ya está cerrado. El volumétrico es una vela de 1 minuto. */
export function listoEn(est, rango) {
  const p = est.prep.find((x) => x.nivel === rango);
  return p ? min(p.hora) + (rango === 'vol' ? 1 : 0) : 0;
}
export const hhmm = (m) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;

// ---------- riesgo ----------
export const neto = (r, puntos, contratos = r.contratos) => puntos * PUNTO[r.inst] * contratos - r.comision * contratos;
/** Acierto mínimo para no perder dinero si gano TP y pierdo SL completos. */
export function equilibrio(r) {
  const g = neto(r, r.tp, 1), p = -neto(r, -r.sl, 1);
  return g > 0 ? p / (g + p) : 1;
}
export function resumenDia(est, trades) {
  const total = trades.reduce((s, t) => s + t.neto, 0);
  let seguidos = 0;
  for (let i = trades.length - 1; i >= 0; i--) { if (trades[i].puntos < 0) seguidos++; else if (trades[i].puntos > 0) break; }
  const r = est.riesgo;
  let paro = null;
  if (r.maxPerdida && total <= -r.maxPerdida) paro = `Llegaste a tu pérdida máxima diaria (${r.maxPerdida} $).`;
  else if (r.maxStops && seguidos >= r.maxStops) paro = `Llevas ${seguidos} stops seguidos y tu máximo es ${r.maxStops}.`;
  else if (r.maxTrades && trades.length >= r.maxTrades) paro = `Ya hiciste ${trades.length} trades y tu máximo es ${r.maxTrades}.`;
  const aviso = !paro && r.avisoStops && seguidos >= r.avisoStops ? `Llevas ${seguidos} stops seguidos. Tu regla te permite parar aquí.` : null;
  return { total, seguidos, n: trades.length, paro, aviso };
}

// ---------- veredicto ----------
export const NIVELES = [
  ['asiaH', 'Asia high'], ['asiaL', 'Asia low'], ['lonH', 'Londres high'], ['lonL', 'Londres low'],
  ['volH', 'Volumétrico high'], ['volL', 'Volumétrico low'], ['r15H', 'Rango 15 high'], ['r15L', 'Rango 15 low'], ['vwap', 'VWAP'],
];
export function plan(est, t, niveles) {
  const e = num(t.entrada); if (e === null || !t.lado) return null;
  const s = t.lado === 'largo' ? 1 : -1, r = est.riesgo, tp = e + s * r.tp, sl = e - s * r.sl;
  const estorban = NIVELES.map(([k, n]) => ({ n, p: num(niveles[k]) })).filter((x) => x.p !== null && (x.p - e) * s > 0 && (tp - x.p) * s > 0)
    .map((x) => ({ ...x, d: Math.abs(x.p - e) })).sort((a, b) => a.d - b.d);
  return { e, tp, sl, estorban };
}

/** Aplica la estrategia al ticket. estado: para | no | espera | entra */
export function evaluar(est, t, dia, ahora) {
  const { paro } = resumenDia(est, dia.trades || []);
  if (paro) return { estado: 'para', motivos: [paro] };
  const bloqueos = est.noEntro.filter((n) => t.no?.[n.id]).map((n) => n.t);
  if (bloqueos.length) return { estado: 'no', motivos: bloqueos };
  const su = est.setups.find((s) => s.id === t.setup && s.activo);
  if (!su) return { estado: 'espera', motivos: ['Elige el setup que estás viendo.'] };
  if (!t.lado) return { estado: 'espera', motivos: ['Elige largo o corto.'] };
  const espera = [], no = [];
  if (!su.rangos.includes(t.rango)) espera.push('Elige el rango que estás operando.');
  else {
    const m = listoEn(est, t.rango);
    if (ahora.h * 60 + ahora.m < m) espera.push(`El ${RANGO[t.rango]} se completa a las ${hhmm(m)}.`);
  }
  for (const h of est.tools) if (h.veto && (h.veto === t.lado || h.veto === 'ambos') && t.tools?.[h.id] === 'contra') no.push(`${h.nombre} en contra: descarto ${t.lado === 'largo' ? 'largos' : 'cortos'}.`);
  for (const p of su.pasos) if (p.tipo === 'condicion' && !t.pasos?.[p.id]) espera.push(p.t);
  let favor = 0;
  for (const h of est.tools) {
    const rol = su.roles[h.id] || 'no', v = t.tools?.[h.id];
    if (rol === 'no') continue;
    if (v === 'favor') favor++;
    else if (rol === 'clave') {
      if (v === 'contra') { if (!no.some((x) => x.startsWith(h.nombre + ' '))) no.push(`${h.nombre} en contra, y en este setup es obligatorio.`); }
      else espera.push(`Falta ${h.nombre} a favor.`);
    }
  }
  if (favor < su.min) espera.push(`Confluencias a favor: ${favor} de ${su.min}.`);
  const e = num(t.entrada), H = num(dia.niveles?.[t.rango + 'H']), L = num(dia.niveles?.[t.rango + 'L']);
  if (e !== null && H !== null && L !== null && H > L) {
    if (su.zona === 'fuera' && (t.lado === 'largo' ? e < H : e > L)) espera.push(`Tu entrada (${e}) no está fuera del rango ${L} a ${H}.`);
    if (su.zona === 'dentro' && (e > H || e < L)) espera.push(`Tu entrada (${e}) no está dentro del rango ${L} a ${H}.`);
  }
  if (no.length) return { estado: 'no', motivos: no, favor };
  if (espera.length) return { estado: 'espera', motivos: espera, favor };
  return { estado: 'entra', motivos: su.pasos.filter((p) => p.tipo === 'entrada').map((p) => p.t), favor };
}

// ---------- comparación de versiones ----------
const RIESGO = { inst: 'Instrumento', contratos: 'Contratos', comision: 'Comisión', tp: 'TP', sl: 'SL', maxTrades: 'Trades al día', avisoStops: 'Aviso de stops', maxStops: 'Stops seguidos', maxPerdida: 'Pérdida máxima' };
export function cambios(a, b) {
  const out = [];
  if (a.nombre !== b.nombre || a.idea !== b.idea) out.push('Idea central');
  for (const k in RIESGO) if (a.riesgo[k] !== b.riesgo[k]) out.push(`${RIESGO[k]}: ${a.riesgo[k] ?? 'sin definir'} → ${b.riesgo[k] ?? 'sin definir'}`);
  for (const [k, n] of [['prep', 'Preparación'], ['tools', 'Herramienta'], ['setups', 'Setup'], ['noEntro', 'No entro'], ['defs', 'Definición']]) {
    const A = new Map(a[k].map((x) => [x.id, x])), B = new Map(b[k].map((x) => [x.id, x]));
    const nom = (x) => { const s = x.nombre || x.titulo || x.t || 'sin texto'; return s.length > 44 ? s.slice(0, 42) + '…' : s; };
    for (const [id, x] of B) if (!A.has(id)) out.push(`${n} añadida: ${nom(x)}`); else if (JSON.stringify(A.get(id)) !== JSON.stringify(x)) out.push(`${n}: ${nom(x)}`);
    for (const [id, x] of A) if (!B.has(id)) out.push(`${n} quitada: ${nom(x)}`);
    if (![...A.keys()].some((i) => !B.has(i)) && A.size === B.size && [...A.keys()].join() !== [...B.keys()].join()) out.push(`${n}: orden cambiado`);
  }
  if (JSON.stringify(a.tzSinPlan) !== JSON.stringify(b.tzSinPlan)) out.push('Playbooks sin plan');
  return out;
}

// ---------- entrenador: velas simuladas de 1 minuto ----------
export const TIPOS = {
  Avol: { setup: 'A', rango: 'vol', regla: 'a1', n: 'Ruptura del volumétrico' },
  A15: { setup: 'A', rango: 'r15', regla: 'a1', n: 'Ruptura del rango de 15' },
  B: { setup: 'B', rango: 'r15', regla: 'b2', n: 'Ruptura fallida' },
  Nvol: { no: 'n1', rango: 'vol', n: 'Volumétrico rechazado' },
  Nvwap: { no: 'n2', rango: 'r15', n: 'Pegado al VWAP' },
  Nbarrido: { no: 'n3', rango: 'r15', n: 'Barrido de Londres' },
  Ndebil: { setup: 'A', falla: true, rango: 'r15', n: 'Ruptura sin confluencia' },
};
export function azar(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const q = (x) => Math.round(x * 4) / 4;
const PRE = 22, BASE = 21000;

function crear(tipo, R) {
  const u = (a, b) => a + R() * (b - a), v = [];
  let c = BASE - (tipo === 'Nvwap' ? 0 : u(8, 26));
  const add = (o, cl, up, dn, vol, d, big) => { v.push({ o: q(o), c: q(cl), h: q(Math.max(o, cl) + up), l: q(Math.min(o, cl) - dn), v: Math.round(vol), d: Math.round(d), big }); c = cl; };
  for (let i = 0; i < PRE; i++) { const n = c + (BASE - c) * 0.12 + u(-5, 5); add(c, n, u(0.5, 4), u(0.5, 4), u(250, 700), (n - c) * u(6, 16)); }
  const abre = u(16, 26); add(c, c + abre, u(4, 10), u(5, 12), u(5200, 7600), abre * u(18, 30));
  const H = () => Math.max(...v.slice(PRE).map((x) => x.h)), L = () => Math.min(...v.slice(PRE).map((x) => x.l));
  const marcas = []; let niveles = {};
  if (tipo === 'Avol' || tipo === 'Nvol') {
    const h = v[PRE].h, l = v[PRE].l, k = 2 + Math.floor(R() * 4);
    for (let i = 0; i < k; i++) { const n = l + (h - l) * u(0.5, 0.85); add(c, n, Math.min(u(1, 4), h - Math.max(c, n) - 0.5), u(1, 5), u(1500, 2600), (n - c) * u(15, 40)); }
    if (tipo === 'Avol') { const n = h + u(5, 9); marcas.push(v.length); add(c, n, u(0.5, 2.5), u(0.5, 3), u(4300, 6200), u(700, 1300)); }
    else { add(c, h + u(2, 5), u(2, 6), u(1, 3), u(2600, 3600), u(150, 420)); marcas.push(v.length); add(c, h - u(8, 14), u(1, 4), u(1, 4), u(2800, 3900), -u(300, 800)); }
  } else {
    const alto = tipo === 'Nvwap' ? 11 : u(20, 30), centro = c - (tipo === 'Nvwap' ? 0 : 6);
    for (let i = 1; i < 15; i++) {
      const fin = i > 10 && tipo !== 'Nvwap' ? 0.55 : 0, n = centro + alto * (fin + u(-0.55, 0.55) * (fin ? 0.5 : 1));
      add(c, n, u(1, 5), u(1, 5), u(1500, 3000) * (1 - i * 0.02), (n - c) * u(15, 45));
    }
    const h = H();
    if (tipo === 'Nvwap') { for (let i = 0; i < 6; i++) { const n = centro + u(-5, 5); add(c, n, u(1, 4), u(1, 4), u(900, 1500), (n - c) * u(10, 40)); } marcas.push(v.length - 1); }
    else {
      const m = h - u(4, 9); add(c, m, Math.max(0, Math.min(u(1, 3), h - Math.max(c, m) - 1)), u(1, 4), u(1600, 2400), (m - c) * u(15, 40));
      if (tipo === 'A15') { marcas.push(v.length); add(c, h + u(5, 9), u(0.5, 2.5), u(0.5, 3), u(4300, 6200), u(700, 1300)); }
      if (tipo === 'Ndebil') { marcas.push(v.length); add(c, h + u(2, 5), u(1, 4), u(0.5, 3), u(1200, 1700), -u(300, 700)); }
      if (tipo === 'B') {
        marcas.push(v.length); add(c, h - u(3, 7), h + u(6, 12) - Math.max(c, h - 3), u(1, 4), u(3200, 4600), u(200, 500), 'h');
        marcas.push(v.length); const n = h - u(10, 15); add(c, n, h + u(2, 6) - c, u(1, 4), u(3200, 4600), u(700, 1300));
      }
      if (tipo === 'Nbarrido') {
        const lon = h + u(9, 13); niveles.lonH = q(lon);
        add(c, lon - u(2, 4), 1, u(1, 3), u(3000, 4200), u(300, 700));
        marcas.push(v.length); const n = h + u(1, 3); add(c, n, lon + u(5, 10) - c, u(0.5, 2), u(3400, 4800), -u(500, 1000));
      }
    }
  }
  const semilla = tipo === 'Nvwap' ? v[PRE + 5].c : tipo === 'Ndebil' ? BASE + 75 : tipo === 'B' ? BASE + 70 : BASE - u(14, 30);
  return { v, marcas, niveles, semilla, volSemilla: ['Ndebil', 'Nvwap', 'B'].includes(tipo) ? 240000 : 60000, tipo };
}

export function indicadores(g) {
  const ema = (n) => { let e = g.v[0].o; return g.v.map((x) => (e += (2 / (n + 1)) * (x.c - e))); };
  let V = g.volSemilla, PV = g.semilla * V, P2 = V * (g.semilla ** 2 + 24 ** 2);
  const vwap = [], sd = [];
  for (const x of g.v) { const t = (x.h + x.l + x.c) / 3; V += x.v; PV += t * x.v; P2 += t * t * x.v; const m = PV / V; vwap.push(m); sd.push(Math.sqrt(Math.max(0, P2 / V - m * m))); }
  return { ema9: ema(9), ema14: ema(14), ema21: ema(21), vwap, sd };
}

function cumple(g) {
  const { v, tipo } = g, n = v.length - 1, x = v[n], ind = indicadores(g), w = ind.vwap[n], fin = TIPOS[tipo].rango === 'vol' ? PRE + 1 : PRE + 15;
  if (v.some((k) => k.h < Math.max(k.o, k.c) || k.l > Math.min(k.o, k.c))) return false;
  const r = v.slice(PRE, fin), H = Math.max(...r.map((k) => k.h)), L = Math.min(...r.map((k) => k.l));
  g.H = H; g.L = L; g.finRango = fin;
  const pila = ind.ema9[n] > ind.ema14[n] && ind.ema14[n] > ind.ema21[n], previo = (n - 3 >= PRE ? v.slice(n - 3, n) : v.slice(PRE + 1, n)).reduce((s, k) => s + k.v, 0) / Math.min(3, n - PRE);
  const dentro = (k) => k.h <= H && k.l >= L, antes = (a) => v.slice(fin, a).every(dentro);
  switch (tipo) {
    case 'Avol': case 'A15': return antes(n) && x.c > H && x.c > w + 6 && x.d > 0 && x.v > previo * 1.4 && pila;
    case 'B': { const p = v[n - 1]; return antes(n - 1) && p.h > H && p.c < H && p.c > L && x.h > H && x.c < H && x.c > L && x.c < x.o && x.d > 0 && x.c < w - 6; }
    case 'Nvol': return antes(n - 1) && v[n - 1].c > H && x.c < H && x.c > L;
    case 'Nvwap': return v.slice(-6).every((k, i) => Math.abs(k.c - ind.vwap[n - 5 + i]) < 6 && dentro(k));
    case 'Nbarrido': return antes(n - 1) && x.h > g.niveles.lonH && x.c < g.niveles.lonH && x.c < x.o && x.c > H;
    case 'Ndebil': return antes(n) && x.c > H && x.c < w - 6 && x.d < 0 && x.v < previo;
  }
}

/** Ejemplos dibujados para la estrategia (retest, rebotes, VWAP, delta). No forman parte del entrenador. */
function crearEjemplo(tipo, R) {
  const u = (a, b) => a + R() * (b - a), v = [], m = { 9: 0, 14: 0, 21: 0 }, marcas = [], abajo = [], cinco = tipo.startsWith('ema14');
  let c = BASE - (cinco ? 60 : u(10, 20)); for (const n in m) m[n] = c;
  const add = (cl, up, dn, vol, d) => { const o = c; v.push({ o: q(o), c: q(cl), h: q(Math.max(o, cl) + up), l: q(Math.min(o, cl) - dn), v: Math.round(vol), d: Math.round(d) }); c = cl; for (const n in m) m[n] += (2 / (+n + 1)) * (cl - m[n]); };
  const marca = (b) => { marcas.push(v.length - 1); abajo.push(!!b); };
  /** Vela que baja a tocar `p` con la mecha y cierra por encima. */
  const toca = (p, cierre, d) => { const cl = p + cierre; add(cl, u(0.5, 3), Math.max(0, Math.min(c, cl) - p + u(0.5, 2.5)), u(1500, 2200), d); };
  if (cinco) {
    for (let i = 0; i < 26; i++) { const n = c + (i % 6 > 3 ? -u(1, 7) : u(3, 9)); add(n, u(1, 4), u(1, 4), u(2000, 4200), (n - c) * u(20, 40)); }
    add(c - u(5, 8), 1, 2, u(2200, 3000), -u(150, 350));
    if (tipo === 'ema14si') { toca(m[14], u(2, 4), -u(50, 200)); marca(1); add(c + u(9, 13), 1.5, 1, u(3600, 4800), u(500, 900)); marca(); add(c + u(5, 9), 2, 1.5, u(3000, 4000), u(300, 600)); }
    else { add(m[14] - u(4, 7), 1, 2, u(3400, 4600), -u(400, 800)); marca(1); add(c + u(1, 3), 2, 2, u(1800, 2600), u(50, 150)); add(m[14] - u(8, 13), 1, 2, u(3000, 4200), -u(300, 700)); marca(1); }
    return { v, marcas, abajo, niveles: {}, semilla: BASE - 60, volSemilla: 60000, tipo, cinco };
  }
  for (let i = 0; i < PRE; i++) { const n = c + (BASE - c) * 0.12 + u(-4, 4); add(n, u(0.5, 3), u(0.5, 3), u(250, 700), (n - c) * u(6, 16)); }
  const abre = u(12, 18); add(c + abre, u(3, 7), u(3, 7), u(5200, 7200), abre * u(18, 30));
  const centro = c - 3, H = () => Math.max(...v.slice(PRE, PRE + 15).map((x) => x.h));
  for (let i = 1; i < 15; i++) { const n = centro + 12 * ((i > 10 ? 0.5 : 0) + u(-0.5, 0.5)); add(n, u(1, 4), u(1, 4), u(1500, 2700), (n - c) * u(15, 40)); }
  const rompe = () => { add(H() + u(5, 8), u(0.5, 2), u(0.5, 2), u(4300, 6000), u(700, 1200)); marca(); };
  const sube = (k, a, b) => { for (let i = 0; i < k; i++) { const n = c + u(a, b); add(n, u(1, 3), u(1, 3), u(2400, 3600), u(200, 600)); } };
  const entra = () => { add(c + u(8, 12), u(0.5, 2), u(0.5, 2), u(3900, 5200), u(600, 1000)); marca(); };
  if (tipo === 'retest') { rompe(); sube(2, 4, 8); add(c - u(4, 7), 1.5, 1.5, u(1500, 2100), -u(80, 260)); toca(H(), u(2, 4), -u(50, 200)); marca(1); entra(); }
  if (tipo === 'ema9') { rompe(); sube(5, 4, 9); add(c - u(2, 5), 1.5, 1.5, u(1500, 2100), -u(80, 260)); toca(m[9], u(1.5, 4), -u(50, 200)); marca(1); entra(); }
  if (tipo === 'ema21') { rompe(); sube(8, 5, 9); add(c - u(6, 10), 1, 2, u(1800, 2400), -u(200, 400)); add(m[9] - u(1, 4), 1, 2, u(1800, 2400), -u(200, 400)); add(m[14] - u(0, 2), 1, 1, u(1700, 2300), -u(150, 350)); toca(m[21], u(1.5, 4), -u(50, 200)); marca(1); entra(); }
  const g = { v, marcas, abajo, niveles: {}, semilla: BASE - u(14, 26), volSemilla: 60000, tipo };
  if (tipo === 'vwapR') {
    g.semilla = BASE - 3; g.volSemilla = 160000;
    const w = () => indicadores(g).vwap.at(-1); let k = 0;
    while (c > w() + 9 && k++ < 7) { const n = c - u(2, 6); add(n, u(1, 3), u(1, 3), u(1500, 2300), -u(80, 300)); }
    toca(w(), u(1.5, 4), -u(300, 600)); marca(1); entra();
  }
  if (tipo === 'delta') {
    for (let i = 0; i < 3; i++) { const n = c - u(2, 5); add(n, u(1, 3), u(1, 3), u(1600, 2400), -u(150, 350)); }
    add(c + u(4, 7), u(0.5, 1.5), u(3, 6), u(4200, 5600), -u(900, 1400)); marca(1); entra();
  }
  return g;
}
function cumpleEjemplo(g) {
  const { v, tipo } = g, i = indicadores(g), n = v.length - 1, x = v[n], t = v[n - 1], w = i.vwap[n], pila = (k) => i.ema9[k] > i.ema14[k] && i.ema14[k] > i.ema21[k];
  if (v.some((k) => k.h < Math.max(k.o, k.c) || k.l > Math.min(k.o, k.c))) return false;
  if (g.cinco) { const [a, b] = g.marcas; if (tipo === 'ema14si') return pila(a) && v[a].l <= i.ema14[a] && v[a].c > i.ema14[a] && v[b].c > i.ema9[b] && x.c > i.ema9[n]; return pila(a - 1) && v.slice(a - 2, a).every((k, j) => k.c > i.ema14[a - 2 + j]) && [a, a + 1, b].every((k) => v[k].c < i.ema14[k]); }
  const r = v.slice(PRE, PRE + 15); g.H = Math.max(...r.map((k) => k.h)); g.L = Math.min(...r.map((k) => k.l)); g.finRango = PRE + 15;
  const verde = x.c > x.o, tras = v.slice(g.marcas[0], n + 1).every((k) => k.c > g.H);
  switch (tipo) {
    case 'retest': return verde && tras && t.l <= g.H + 1 && t.c > g.H && x.c > w && pila(n);
    case 'ema9': return verde && tras && pila(n) && t.l <= i.ema9[n - 1] && t.c > i.ema9[n - 1] && v.slice(g.marcas[0], n - 1).every((k, j) => k.l > i.ema9[g.marcas[0] + j]);
    case 'ema21': return verde && tras && pila(n - 1) && t.l <= i.ema21[n - 1] && t.c > i.ema21[n - 1] && x.c > i.ema9[n] && v.slice(g.marcas[0], n - 1).every((k, j) => k.l > i.ema21[g.marcas[0] + j]);
    case 'vwapR': return verde && t.l <= i.vwap[n - 1] && t.c > i.vwap[n - 1] && x.c > w + 6 && v.slice(PRE + 1, n - 1).every((k, j) => k.l > i.vwap[PRE + 1 + j]);
    case 'delta': return verde && t.c > t.o && t.d < -800 && t.c > i.vwap[n - 1] && x.c > w;
  }
}
const espejar = (g) => {
  const f = (p) => 2 * BASE - p;
  g.v = g.v.map((x) => ({ ...x, o: f(x.o), c: f(x.c), h: f(x.l), l: f(x.h), d: -x.d, big: x.big ? 'l' : undefined }));
  if (g.H !== undefined) [g.H, g.L] = [f(g.L), f(g.H)];
  g.semilla = f(g.semilla); if (g.niveles.lonH) g.niveles = { lonL: f(g.niveles.lonH) };
};
export const EJEMPLOS = ['retest', 'ema9', 'ema14si', 'ema14no', 'ema21', 'vwapR', 'delta'];
export function ejemplo(tipo, seed, espejo) {
  if (TIPOS[tipo]) return escenario(tipo, seed, espejo);
  const R = azar(seed); let g;
  for (let i = 0; i < 20000; i++) { g = crearEjemplo(tipo, R); if (cumpleEjemplo(g)) break; g = null; }
  if (!g) throw new Error('No se pudo generar ' + tipo);
  if (espejo) espejar(g);
  return Object.assign(g, { ind: indicadores(g), pre: g.cinco ? 0 : PRE, espejo: !!espejo, lado: espejo ? 'corto' : 'largo' });
}

/** Escenario con respuesta conocida. `espejo` lo invierte para que haya largos y cortos por igual. */
export function escenario(tipo, seed, espejo) {
  const R = azar(seed); let g;
  for (let i = 0; i < 4000; i++) { g = crear(tipo, R); if (cumple(g)) break; g = null; }
  if (!g) throw new Error('No se pudo generar ' + tipo);
  if (espejo) espejar(g);
  g.ind = indicadores(g); g.pre = PRE; g.espejo = !!espejo;
  const T = TIPOS[tipo], sube = tipo === 'B' ? !!espejo : !espejo;
  g.accion = T.no || T.falla ? 'fuera' : sube ? 'largo' : 'corto';
  g.lado = sube ? 'largo' : 'corto';
  return g;
}
export function tiposActivos(est) {
  const s = new Set(est.setups.filter((x) => x.activo).map((x) => x.id)), n = new Set(est.noEntro.map((x) => x.id));
  return Object.keys(TIPOS).filter((k) => { const T = TIPOS[k]; if (T.no) return n.has(T.no); const su = est.setups.find((x) => x.id === T.setup); return s.has(T.setup) && su.rangos.includes(T.rango); });
}
/** Respuesta según la estrategia vigente: traduce las velas a un ticket y le aplica las mismas reglas que en la sesión. */
export function respuesta(est, g) {
  const T = TIPOS[g.tipo];
  if (T.no) return { accion: 'fuera', porque: [est.noEntro.find((n) => n.id === T.no)?.t].filter(Boolean) };
  const n = g.v.length - 1, x = g.v[n], s = g.lado === 'largo' ? 1 : -1, su = est.setups.find((k) => k.id === T.setup), lado = (z) => (s * z > 0 ? 'favor' : 'contra');
  const tools = { ema9: lado(x.c - g.ind.ema9[n]), ema14: lado(x.c - g.ind.ema14[n]), ema21: lado(x.c - g.ind.ema21[n]), vwap: lado(x.c - g.ind.vwap[n]) };
  tools.delta = T.setup === 'B' ? (s * x.d < 0 ? 'favor' : '') : lado(x.d);
  if (g.v.slice(-3).some((k) => k.big)) tools.big = 'favor';
  const pasos = Object.fromEntries(su.pasos.map((p) => [p.id, !(T.falla && p.id === T.regla)]));
  const r = evaluar(est, { setup: su.id, lado: g.lado, rango: T.rango, tools, pasos, no: {} }, { trades: [] }, { h: 23, m: 0 });
  if (r.estado === 'entra') return { accion: g.lado, porque: su.pasos.filter((p) => p.tipo !== 'salida').map((p) => p.t), setup: su.nombre };
  return { accion: 'fuera', porque: r.motivos.map((m) => (su.pasos.some((p) => p.t === m) ? `No se cumple: ${m}` : m)), setup: su.nombre };
}
/** Lo que se lee en el gráfico, calculado de las propias velas. */
export function lectura(g) {
  const n = g.v.length - 1, x = g.v[n], i = g.ind, d = x.c - i.vwap[n], a = i.ema9[n], b = i.ema14[n], c = i.ema21[n], f = (z) => Math.abs(Math.round(z)), roja = x.c < x.o;
  const e = a > b && b > c ? 'ordenadas al alza' : a < b && b < c ? 'ordenadas a la baja' : 'cruzadas';
  return [
    ['Precio', x.c > g.H ? `cierra ${f(x.c - g.H) || 1} pts por encima del rango` : x.c < g.L ? `cierra ${f(g.L - x.c) || 1} pts por debajo del rango` : 'cierra dentro del rango'],
    ['VWAP', f(d) < 6 ? 'pegado al precio' : `${f(d)} pts ${d > 0 ? 'por debajo del' : 'por encima del'} precio`],
    ['EMAs', e],
    ['Delta', `${x.d > 0 ? '+' : '−'}${Math.abs(x.d)} con vela ${roja ? 'negativa' : 'positiva'}${(x.d > 0) === roja && Math.abs(x.d) > 250 ? ': divergencia' : ''}`],
  ];
}
/** Continuación al azar, sin ventaja: aquí se puntúa la decisión, no el resultado. */
export function continuar(g, lado, r, seed) {
  const R = azar(seed), out = []; let c = g.v.at(-1).c, res = null;
  const s = lado === 'corto' ? -1 : 1, e = c, tp = e + s * r.tp, sl = e - s * r.sl;
  const max = lado === 'fuera' ? 14 : 120;
  while (out.length < max && !res) {
    const n = c + (R() - 0.5) * 17, k = { o: q(c), c: q(n), h: q(Math.max(c, n) + R() * 4), l: q(Math.min(c, n) - R() * 4), v: Math.round(1200 + R() * 1800), d: Math.round((n - c) * (15 + R() * 25)) };
    out.push(k); c = n;
    if (lado === 'fuera') continue;
    if (s > 0 ? k.l <= sl : k.h >= sl) res = 'sl'; else if (s > 0 ? k.h >= tp : k.l <= tp) res = 'tp';
  }
  return { velas: out, res, e, tp, sl };
}

// ---------- TradeZella ----------
export function csv(t) {
  const rows = []; let r = [], f = '', q2 = false; const s = String(t || '');
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q2) { if (ch === '"') { if (s[i + 1] === '"') { f += '"'; i++; } else q2 = false; } else f += ch; }
    else if (ch === '"') q2 = true; else if (ch === ',') { r.push(f); f = ''; }
    else if (ch === '\n') { r.push(f.replace(/\r$/, '')); rows.push(r); r = []; f = ''; } else f += ch;
  }
  if (f || r.length) { r.push(f); rows.push(r); }
  return rows;
}
export function leerMetricas(texto) {
  const out = {}; let act = null;
  for (const l of String(texto || '').split('\n')) {
    const m = l.match(/^=== \[\d+\] (.+?) ===\s*$/);
    if (m) { act = out[m[1]] = {}; continue; }
    const p = l.match(/^(cumulative_\w+),(-?[\d.]+(?:e[+-]?\d+)?)\s*$/i);
    if (act && p) act[p[1].replace('cumulative_', '')] = Number(p[2]);
  }
  return out;
}
export function leerPlaybooks(texto) {
  const s = String(texto || ''), i = s.search(/^id,public_uid,/m); if (i < 0) return [];
  return csv(s.slice(i).split(/^## /m)[0]).slice(1).filter((r) => /^\d+$/.test(r[0])).map((r) => ({ id: r[0], n: r[2].replace(/[^\p{L}\p{N}\s()/.,&+%:-]/gu, '').replace(/\s+/g, ' ').trim(), trades: Number(r[5]) || 0 }));
}
export function leerNoticias(texto) {
  const r = csv(texto); if (r[0]?.[0]?.trim() !== 'date') return [];
  return r.slice(1).filter((x) => /^\d{4}-\d\d-\d\d$/.test(x[0]) && x[3]).map((x) => ({ dia: x[0], hora: x[1], n: x[3] }));
}
