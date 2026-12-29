import { ORIGINAL } from './datos.js';
import * as M from './motor.js';
import { grafica, separar } from './grafica.js';

const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const e = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const uid = () => 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
const usd = (n, d = 0) => `${n < 0 ? '−\u2060' : n > 0 ? '+' : ''}$${Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })}`;
const pct = (n, d = 0) => `${(n * 100).toFixed(d)} %`, cls = (n) => (n > 0 ? 'pos' : n < 0 ? 'neg' : '');
const local = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* sin almacenamiento */ } } };
const tr = (n) => `${n} ${n === 1 ? 'trade' : 'trades'}`;
const vacioTicket = (dia) => ({ dia, setup: '', lado: '', rango: '', pasos: {}, tools: {}, no: {}, entrada: '' });

let est = M.clon(ORIGINAL), ny = M.nuevaYork(), dia = { fecha: ny.dia, niveles: {}, trades: [], abierto: null };
let ticket = local.get('ticket'); if (ticket?.dia !== ny.dia) ticket = vacioTicket(ny.dia);
let entreno = { por: {}, racha: 0, mejor: 0 }, versiones = [], dias = [], noticias = [], editando = false, antes = null, deshacer = [], sonido = null;
let ej = null, tz = { estado: 'nada' }, periodo = local.get('periodo') || 'todo', playbooks = null;

// ---------- guardado ----------
let db = null, modo = 'cargando'; const listo = {}, visto = {}, cola = {}, activo = {};
function chip(t, mal) { const c = $('#chip'); c.textContent = t; c.classList.toggle('mal', !!mal); }
function guardar(ruta, datos, espera = 0) {
  if (modo === 'memoria') return;
  if (!listo[ruta]) { chip('Aún sin conexión: este cambio no se guardó', 1); return; }
  clearTimeout(cola[ruta]?.t); chip('Guardando…');
  cola[ruta] = { datos: M.clon(datos), t: setTimeout(() => enviar(ruta), espera) };
}
async function enviar(ruta) {
  if (activo[ruta] || !cola[ruta]) return;
  const { datos, t } = cola[ruta]; clearTimeout(t); delete cola[ruta]; activo[ruta] = true;
  try { await db.doc(ruta).set(datos); if (!Object.keys(cola).length) chip('Guardado'); }
  catch (x) { chip(x?.code === 'quota_exceeded' ? 'Sin espacio para guardar' : 'No se pudo guardar. Se reintentará con el próximo cambio', 1); }
  activo[ruta] = false; if (cola[ruta]) enviar(ruta);
}
const ocupado = (r) => cola[r] || activo[r];
addEventListener('pagehide', () => Object.keys(cola).forEach(enviar));
document.addEventListener('visibilitychange', () => { if (document.hidden) Object.keys(cola).forEach(enviar); });
const puede = () => modo === 'memoria' || (listo['estrategia/actual'] && listo['dias/' + ny.dia]);

const orden = (o) => (Array.isArray(o) ? o.map(orden) : o && typeof o === 'object' ? Object.fromEntries(Object.keys(o).sort().map((k) => [k, orden(o[k])])) : o);
const igual = (a, b) => JSON.stringify(orden(a)) === JSON.stringify(orden(b));
/** `actual` da lo que hay en pantalla: si lo recibido es igual (el eco de un guardado propio), no se repinta. */
function seguir(ruta, actual, alLeer) {
  const reloj = setTimeout(() => { if (!listo[ruta]) { chip('No se puede conectar con tus datos todavía', 1); pintar(); } }, 10000);
  return db.doc(ruta).onSnapshot((s) => {
    const nuevo = !s.metadata.fromCache && !listo[ruta];
    if (nuevo) { listo[ruta] = true; clearTimeout(reloj); if (puede()) chip('Guardado'); }
    const d = s.exists ? M.clon(s.data()) : null;
    if (!ocupado(ruta) && !s.metadata.hasPendingWrites && d && !igual(d, actual())) alLeer(d);
    if (nuevo || (d && !visto[ruta])) { visto[ruta] = true; pintar(); }
  }, () => { clearTimeout(reloj); listo[ruta] = false; chip('Se perdió la conexión con tus datos. Recarga la página', 1); });
}
let dejarDia = null;
function abrirDia() {
  dejarDia?.(); const ruta = 'dias/' + ny.dia; dia = { fecha: ny.dia, niveles: {}, trades: [], abierto: null };
  if (db) dejarDia = seguir(ruta, () => dia, (d) => { dia = { niveles: {}, trades: [], abierto: null, ...d }; pintar(); });
}
async function arrancar() {
  setTimeout(() => { if (modo === 'cargando') { modo = 'espera'; chip('Conectando con tus datos…'); pintar(); } }, 7000);
  if (window.claude?.use) { try { db = await window.claude.use('db'); } catch { db = null; } }
  if (!db) { modo = 'memoria'; chip('Esta vista no guarda cambios', 1); pintar(); return; }
  modo = 'nube';
  seguir('estrategia/actual', () => est, (d) => { if (d.setups && !editando) { est = d; pintar(); } });
  seguir('entreno/stats', () => entreno, (d) => { entreno = d; if (vista() === 'entrenar') pintar(); });
  abrirDia();
  db.collection('versiones').orderBy('en', 'desc').limit(40).onSnapshot((s) => { versiones = s.docs.map((x) => ({ id: x.id, ...x.data() })); if (vista() === 'estrategia' && !editando) pintar(); }, () => {});
  db.collection('dias').orderBy('fecha', 'desc').limit(90).onSnapshot((s) => { dias = s.docs.map((x) => x.data()); if (vista() === 'resultados') pintar(); }, () => {});
}
const salvarDia = (w = 0) => guardar('dias/' + dia.fecha, dia, w);

// ---------- TradeZella ----------
const ERR = { server_not_connected: 'Conecta TradeZella en los conectores de Claude para ver esto.', approval_required: 'Hace falta tu permiso para leer TradeZella. Pulsa Actualizar y acéptalo.', blocked_by_policy: 'Tu organización no permite este conector.' };
let mcpP = null;
async function zella(tool, input) {
  mcpP ||= window.claude?.use ? window.claude.use('mcp').catch(() => null) : Promise.resolve(null);
  const m = await mcpP; if (!m) throw new Error('Abre esta página en claude.ai para leer TradeZella.');
  try { const r = await m.callTool('Tradezella', tool, input); return typeof r?.payload === 'string' ? r.payload : (r?.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('\n'); }
  catch (x) { throw new Error(ERR[x?.code] || 'TradeZella no respondió. Prueba otra vez en un momento.'); }
}
async function cargarNoticias() {
  try { noticias = M.leerNoticias(await zella('get_economic_calendar', { start_date: ny.dia, impact: 'high', countries: 'US' })).filter((n) => n.dia === ny.dia); if (vista() === 'sesion') pintar(); } catch { /* la agenda funciona sin noticias */ }
}
const METR = 'cumulative_total_count,cumulative_win_percentage,cumulative_pl,cumulative_profit_factor,cumulative_average_win,cumulative_average_loss';
async function cargarResultados() {
  tz = { ...tz, estado: 'cargando' }; pintar();
  const f = periodo === 'todo' ? {} : { start_date: periodo === 'anio' ? ny.dia.slice(0, 4) + '-01-01' : new Date(Date.parse(ny.dia + 'T12:00:00Z') - 90 * 864e5).toISOString().slice(0, 10), end_date: ny.dia };
  const req = [], add = (label, ids) => { if (ids.length) req.push({ label, metrics: METR, filters: { ...f, playbooks: ids.map(Number) } }); };
  for (const s of est.setups) { add(s.id + ':largo', s.tz?.largo || []); add(s.id + ':corto', s.tz?.corto || []); }
  add('plan', [...new Set(est.setups.flatMap((s) => [...(s.tz?.largo || []), ...(s.tz?.corto || [])]))]); add('sin', est.tzSinPlan || []);
  try { const d = req.length ? M.leerMetricas(await zella('get_performance_metrics', { requests: JSON.stringify(req) })) : {}; tz = { estado: 'ok', d, en: new Date() }; }
  catch (x) { tz = { estado: 'error', msg: x.message }; }
  if (vista() === 'resultados') pintar();
}
async function cargarPlaybooks() { try { playbooks = M.leerPlaybooks(await zella('list_strategies', {})); } catch (x) { playbooks = x.message; } pintar(); }

// ---------- sesión ----------
const PAL = { espera: 'Espera', entra: 'Entra', no: 'No entres', para: 'Para', trade: 'En trade' };
const seg = (a, ops, val) => `<div class="seg">${ops.map(([v, t, c]) => `<button data-a="${a}" data-v="${e(v)}" aria-pressed="${v === val}" class="${c || ''}">${e(t)}</button>`).join('')}</div>`;
function fase() {
  const m = ny.h * 60 + ny.m, l = est.prep.map((p) => ({ ...p, min: M.min(p.hora) })).sort((a, b) => a.min - b.min);
  return { sig: l.find((p) => p.min > m), act: l.filter((p) => p.min <= m).at(-1), l };
}
function relojTxt() {
  const f = fase(), hm = `${ny.h}:${String(ny.m).padStart(2, '0')}:${String(ny.s).padStart(2, '0')}`; let t;
  if (ny.finde) t = 'Mercado cerrado: fin de semana';
  else if (f.sig) { const s = f.sig.min * 60 - ny.seg, h = Math.floor(s / 3600); t = `${f.sig.titulo} en ${h ? h + ' h ' : ''}${Math.floor((s % 3600) / 60)}:${String(s % 60).padStart(2, '0')}`; }
  else t = ny.h >= 16 ? 'La sesión de Nueva York ya cerró' : 'Tus rangos de hoy ya están cerrados';
  return `<b>${hm}</b><span>Nueva York</span><span>${e(t)}</span>`;
}
function veredicto() {
  const a = dia.abierto;
  if (a) return { estado: 'trade', motivos: [...(est.setups.find((s) => s.id === a.setup)?.pasos || []).filter((p) => p.tipo === 'salida').map((p) => p.t), a.entrada ? `Entrada ${a.entrada}, TP ${a.tp}, SL ${a.sl}.` : `TP a ${est.riesgo.tp} puntos, SL a ${est.riesgo.sl} puntos.`] };
  return M.evaluar(est, ticket, dia, ny);
}
function heroIzq(v) {
  const a = dia.abierto, dis = puede() ? '' : 'disabled';
  const su = est.setups.find((s) => s.id === (a || ticket).setup), l = (a || ticket).lado, r = M.resumenDia(est, dia.trades);
  const bt = a ? `<button class="btn lleno" data-a="cerrar" data-v="tp" ${dis}>TP +${est.riesgo.tp}</button><button class="btn lleno" data-a="cerrar" data-v="sl" ${dis}>SL −${est.riesgo.sl}</button><button class="btn" data-a="cerrar" data-v="be" ${dis}>Break even</button><button class="btn" data-a="otros">Otros puntos</button><button class="btn" data-a="anular" ${dis}>Anular</button>`
    : v.estado === 'entra' ? `<button class="btn lleno" data-a="tomar" ${dis}>Tomar ${l === 'largo' ? 'largo' : 'corto'}</button><button class="btn" data-a="limpiar">Limpiar</button>`
      : `${su && l ? `<button class="btn" data-a="tomar" ${dis}>Lo tomé fuera de plan</button>` : ''}<button class="btn" data-a="limpiar">Limpiar</button>`;
  return `<div class="reloj" id="reloj">${relojTxt()}</div><p class="gran">${PAL[v.estado]}</p>
  ${su && l ? `<p><b>${e(su.nombre)}, ${l}</b>${!a && ticket.rango ? ` en ${M.RANGO[ticket.rango]}` : ''}</p>` : ''}
  <ul>${[...(r.aviso && !a ? [r.aviso] : []), ...v.motivos].slice(0, 6).map((m) => `<li>${e(m)}</li>`).join('')}</ul>
  <div class="acc">${bt}</div>${a && ej?.otros ? `<div class="acc" style="margin-top:0"><input id="otros" inputmode="decimal" placeholder="Puntos, por ejemplo −8" aria-label="Puntos del trade" style="width:220px;color:var(--ink)"><button class="btn lleno" data-a="cerrar" data-v="manual">Guardar</button></div>` : ''}`;
}
function escalera(svg) {
  const W = svg.clientWidth, Hh = svg.clientHeight, a = dia.abierto; if (W < 240) return;
  const p = a ? (a.entrada ? { e: a.entrada, tp: a.tp, sl: a.sl, estorban: [] } : null) : M.plan(est, ticket, dia.niveles);
  const ls = M.NIVELES.map(([k, n]) => ({ k, n, p: M.num(dia.niveles[k]) })).filter((x) => x.p !== null);
  if (p) ls.push({ n: 'TP', p: p.tp, op: 1 }, { n: 'Entrada', p: p.e, op: 1 }, { n: 'SL', p: p.sl, op: 1 });
  if (ls.length < 2) {
    // mapa de muestra: la forma de la sesión, sin precios
    const m = [['Londres high', 34], ['Rango 15 high', 92], ['Volumétrico high', 126], ['Volumétrico low', 196], ['Rango 15 low', 232], ['Asia low', 306]], k = Hh / 360, xi = Math.max(W * 0.3, 128);
    svg.innerHTML = `<rect x="${xi}" y="${92 * k}" width="${W - xi}" height="${140 * k}" fill="currentColor" opacity=".12"/><rect x="${xi}" y="${126 * k}" width="${W * 0.13}" height="${70 * k}" fill="currentColor" opacity=".2"/>` + m.map(([n, y]) => `<path d="M${xi} ${y * k}H${W}" stroke="currentColor" stroke-width="1.5" ${/Lon|Asia/.test(n) ? 'stroke-dasharray="7 5"' : ''}/><text x="0" y="${y * k + 5}">${n}</text>`).join('') + `<text x="${W}" y="${Hh - 4}" text-anchor="end">Escribe tus niveles y este mapa toma sus precios</text>`; return;
  }
  const hi = Math.max(...ls.map((x) => x.p)), lo = Math.min(...ls.map((x) => x.p)), Y = (v) => 16 + ((hi - v) / (hi - lo || 1)) * (Hh - 32), x0 = 132, x1 = W - 84;
  let s = '';
  for (const [k, o] of [['r15', 0.12], ['vol', 0.2]]) { const h = M.num(dia.niveles[k + 'H']), l = M.num(dia.niveles[k + 'L']); if (h !== null && l !== null && h > l) s += `<rect x="${k === 'vol' ? x0 + (x1 - x0) * 0.25 : x0}" y="${Y(h)}" width="${(x1 - x0) * (k === 'vol' ? 0.3 : 1)}" height="${Y(l) - Y(h)}" fill="currentColor" opacity="${o}"/>`; }
  if (p) { const x = x0 + (x1 - x0) * 0.72, w = (x1 - x0) * 0.2; s += `<rect x="${x}" y="${Math.min(Y(p.e), Y(p.tp))}" width="${w}" height="${Math.abs(Y(p.e) - Y(p.tp))}" fill="currentColor" fill-opacity=".85" stroke="currentColor"/><rect x="${x}" y="${Math.min(Y(p.e), Y(p.sl))}" width="${w}" height="${Math.abs(Y(p.e) - Y(p.sl))}" fill="var(--v-no)" stroke="currentColor"/>`; }
  s += separar(ls.map((x) => ({ ...x, y: Y(x.p) })), 18, 12, Hh - 8).map((x) => `<path d="M${x0 - 8} ${x.ty}L${x0} ${x.y}H${x1}L${x1 + 8} ${x.ty}" fill="none" stroke="currentColor" stroke-width="${x.op ? 2.5 : 1.3}" ${/^(asia|lon)/.test(x.k) ? 'stroke-dasharray="7 5"' : ''}/><text x="0" y="${x.ty + 5}" ${x.op ? 'style="font-weight:800"' : ''}>${x.n}</text><text x="${W}" y="${x.ty + 5}" text-anchor="end">${x.p.toLocaleString('en-US')}</text>`).join('');
  svg.innerHTML = s;
}
function planTxt() {
  const p = M.plan(est, ticket, dia.niveles); if (!p) return 'Escribe tu entrada y elige largo o corto para ver TP y SL.';
  return `TP ${p.tp.toLocaleString('en-US')}, SL ${p.sl.toLocaleString('en-US')}.` + (p.estorban.length ? ` Antes del TP te cruzas con ${p.estorban.map((x) => `${x.n} a ${+x.d.toFixed(2)} pts`).join(', ')}.` : '');
}
function pintarSem() {
  const v = veredicto(), s = $('#sem'); if (!s) return;
  s.className = 'sem ' + v.estado; $('#semi').innerHTML = heroIzq(v); escalera($('#esc'));
  const b = $('#barra'); b.className = 'barra ' + v.estado; b.innerHTML = `<b>${PAL[v.estado]}</b><span>${e(v.motivos[0] || '')}</span>`;
  if ($('#plan')) $('#plan').textContent = planTxt();
}
function vSesion() {
  const r = M.resumenDia(est, dia.trades), k = est.riesgo, su = est.setups.find((s) => s.id === ticket.setup && s.activo), riesgo = -M.neto(k, -k.sl), f = fase(), m = ny.h * 60 + ny.m;
  const agenda = [...f.l.map((p) => ({ min: p.min, h: p.hora, t: p.titulo, x: p.texto, id: p.id })), ...noticias.map((n) => ({ min: Number(n.hora.slice(0, 2)) * 60 + Number(n.hora.slice(3)), h: n.hora, t: n.n, x: 'Noticia de alto impacto', noti: 1 }))].sort((a, b) => a.min - b.min);
  return `<section id="sem" class="sem"><div id="semi"></div><div><svg id="esc" role="img" aria-label="Mapa de niveles de hoy"></svg></div></section>
  <button id="barra" class="barra" data-a="arriba" hidden></button>
  <section class="cifras"><div><b>${r.n} de ${k.maxTrades || '∞'}</b><span>trades hoy</span></div><div><b>${r.seguidos} de ${k.maxStops || '∞'}</b><span>stops seguidos</span></div><div><b class="${cls(r.total)}">${usd(r.total)}</b><span>resultado neto${k.maxPerdida ? `, límite ${usd(-k.maxPerdida)}` : ''}</span></div><div><b>${usd(-riesgo)}</b><span>si salta tu SL con ${k.contratos} ${e(k.inst)}</span></div></section>
  <section class="banda dos"><div class="pila g">
    <div class="pila"><h2>¿Qué estás viendo?</h2>${seg('setup', est.setups.filter((s) => s.activo).map((s) => [s.id, s.nombre]), ticket.setup)}
      ${seg('lado', [['largo', 'Largo', 'f'], ['corto', 'Corto', 'c']], ticket.lado)}${su ? seg('rango', su.rangos.map((x) => [x, x === 'vol' ? 'En el volumétrico' : 'En el rango de 15']), ticket.rango) : ''}
      ${su ? `<div>${su.pasos.filter((p) => p.tipo === 'condicion').map((p) => `<label class="chk"><input type="checkbox" id="p-${e(p.id)}" data-c="pasos" data-k="${e(p.id)}" ${ticket.pasos[p.id] ? 'checked' : ''}><span>${e(p.t)}</span></label>`).join('')}</div>` : ''}</div>
    ${su ? `<div><h3 style="margin-bottom:10px">Confluencias</h3>${est.tools.map((h) => { const rol = su.roles[h.id] || 'no'; return `<div class="fila t"><span><b>${e(h.nombre)}</b><small>${rol === 'clave' ? 'Obligatorio en este setup' : rol === 'cuenta' ? 'Suma confluencia' : 'Solo contexto aquí'}</small></span><div class="seg">${[['favor', 'A favor', 'f'], ['', 'Neutro', ''], ['contra', 'En contra', 'c']].map(([v, t, c]) => `<button data-a="tool" data-k="${e(h.id)}" data-v="${v}" class="${c}" aria-pressed="${(ticket.tools[h.id] || '') === v}">${t}</button>`).join('')}</div></div>`; }).join('')}</div>` : ''}
    <div><h3 style="margin-bottom:10px">Marca si está pasando ahora</h3>${est.noEntro.map((n) => `<label class="chk mal"><input type="checkbox" id="n-${e(n.id)}" data-c="no" data-k="${e(n.id)}" ${ticket.no[n.id] ? 'checked' : ''}><span>${e(n.t)}</span></label>`).join('')}</div>
  </div><div class="pila g">
    <div class="pila"><h2>Niveles de hoy</h2><label class="c" for="entrada">Tu entrada<input id="entrada" inputmode="decimal" autocomplete="off" value="${e(ticket.entrada)}"></label><p id="plan" class="mini"></p>
      <div class="niv">${M.NIVELES.map(([id, n]) => `<label class="c" for="nv-${id}">${n}<input id="nv-${id}" data-nivel="${id}" inputmode="decimal" autocomplete="off" value="${e(dia.niveles[id] ?? '')}" ${puede() ? '' : 'disabled'}></label>`).join('')}</div></div>
    <div><h3 style="margin-bottom:10px">Agenda</h3><ul class="agenda">${agenda.map((a) => `<li class="${a.noti ? 'noti ' : ''}${f.act?.id === a.id && a.id ? 'ahora' : a.min < m ? 'ya' : ''}"><b>${e(a.h.replace(/^0/, ''))}</b><span><b style="font:600 16px 'Sofia Sans'">${e(a.t)}</b><small class="mini">${e(a.x)}</small></span></li>`).join('')}</ul><button class="btn chico" data-a="sonido" aria-pressed="${!!sonido}">${sonido ? 'Sonido activado' : 'Avisarme con sonido'}</button></div>
    ${dia.trades.length ? `<div><h3 style="margin-bottom:10px">Trades de hoy</h3><ul class="trades">${dia.trades.map((t) => `<li><b>${e(t.hora)}</b><span>${e(est.setups.find((s) => s.id === t.setup)?.nombre || t.setup)}, ${e(t.lado)}<small class="mini">${t.plan ? 'Dentro del plan' : 'Fuera de plan'}, ${t.puntos > 0 ? '+' : ''}${e(t.puntos)} pts</small></span><b class="${cls(t.neto)}">${usd(t.neto)}</b><button class="x" data-a="borrarTrade" data-v="${e(t.id)}" aria-label="Borrar trade de las ${e(t.hora)}">×</button></li>`).join('')}</ul></div>` : ''}
  </div></section>`;
}

// ---------- estrategia ----------
const leer = (p) => p.split('.').reduce((o, k) => o?.[k], est);
const poner = (p, v) => { const k = p.split('.'), u = k.pop(); k.reduce((o, x) => (o[x] ??= {}), est)[u] = v; };
const campo = (p, et, o = {}) => { const v = leer(p) ?? '', id = 'f-' + p.replace(/\./g, '-'); return `<label class="c" for="${id}">${e(et)}${o.area ? `<textarea id="${id}" data-p="${p}" rows="1">${e(v)}</textarea>` : o.ops ? `<select id="${id}" data-p="${p}">${o.ops.map(([k, t]) => `<option value="${e(k)}" ${k === v ? 'selected' : ''}>${e(t)}</option>`).join('')}</select>` : `<input id="${id}" data-p="${p}" ${o.num ? 'data-num inputmode="decimal"' : ''} ${o.type ? `type="${o.type}"` : ''} value="${e(v)}" autocomplete="off">`}</label>`; };
const mov = (l, i) => `<button class="mov" data-a="sube" data-v="${l}.${i}" aria-label="Subir" ${i ? '' : 'disabled'}>↑</button><button class="x" data-a="quita" data-v="${l}.${i}" aria-label="Quitar">×</button>`;
const mas = (l, t) => `<button class="btn chico" data-a="mas" data-v="${l}">${t}</button>`;
const nuevo = (l) => { const id = uid(); if (l === 'prep') return { id, hora: '10:00', titulo: 'Nuevo momento', texto: '', nivel: '' }; if (l === 'tools') return { id, nombre: 'Nueva herramienta', lee: '', veto: '' }; if (l === 'defs') return { id, nombre: 'Nuevo término', t: '' }; if (l === 'noEntro') return { id, t: '' }; if (l === 'setups') return { id, nombre: 'Nuevo setup', activo: true, dibujo: '', rangos: ['r15'], zona: '', pasos: [{ id: uid(), tipo: 'condicion', t: '' }], roles: {}, min: 1, tz: { largo: [], corto: [] } }; return { id, tipo: 'condicion', t: '' }; };
const listaPb = (p, t) => `<details data-d="${p}" ${abiertos.has(p) ? 'open' : ''}><summary>${t}: ${(leer(p) || []).length} ${(leer(p) || []).length === 1 ? 'playbook' : 'playbooks'}</summary>${Array.isArray(playbooks) ? `<div class="pb">${playbooks.map((x) => `<label class="chk"><input type="checkbox" data-pb="${p}" value="${e(x.id)}" ${(leer(p) || []).includes(x.id) ? 'checked' : ''}><span>${e(x.n)} <small class="mini">${x.trades} trades</small></span></label>`).join('')}</div>` : `<p class="mini">${e(playbooks || 'Se cargan de TradeZella.')}</p><button class="btn chico" data-a="pbs">Cargar playbooks</button>`}</details>`;
const abiertos = new Set();
const TIPO = [['condicion', 'Condición (se marca)'], ['confluencia', 'Confluencia (se calcula)'], ['entrada', 'Cómo entro'], ['salida', 'Cuándo salgo']];

// Cada ejemplo: título, [tipo, semilla, espejo] a izquierda y derecha, y lo que señala cada número.
const LC = ['Largo', 'Corto'], AB = ['Por arriba', 'Por abajo'];
const EJ = {
  Avol: { n: 'Ruptura del volumétrico', s: 21, op: 1, notas: ['La vela rompe y cierra fuera de la primera vela de 1 minuto, con volumen alto y delta a favor. Entro en ese cierre.'] },
  A15: { n: 'Ruptura del rango de 15 minutos', s: 11, op: 1, notas: ['La vela rompe y cierra fuera del rango, con EMAs, VWAP y delta a favor. Entro en ese cierre.'] },
  retest: { n: 'Entrada en el retest', s: 5, op: 1, notas: ['Ruptura con cierre fuera del rango.', 'El precio vuelve a tocar el borde y no cierra dentro. Si cierra dentro, salgo.', 'Rebota a favor de la ruptura: entro.'] },
  B: { n: 'Ruptura fallida del rango de 15 minutos', s: 4, op: 1, notas: ['Sale del rango, pero cierra otra vez dentro, con un big trade en el extremo.', 'El segundo intento también es rechazado, con divergencia de delta. Entro hacia dentro del rango.'] },
  ema9: { n: 'Rebote en la EMA 9', s: 9, op: 1, notas: ['Ruptura que da la dirección.', 'Retroceso corto: toca la EMA 9 y cierra al lado de la tendencia.', 'La vela siguiente confirma el rebote. Exige una entrada precisa.'] },
  ema14: { n: 'Cierres respecto a la EMA 14, en velas de 5 minutos', c: ['La tendencia sigue', 'La tendencia se frena'], par: [['ema14si', 3, false], ['ema14no', 8, false]], notas: ['El precio llega a la EMA 14. Si la tendencia sigue, cierra por encima; si se frena, cierra por debajo.', 'Si sigue, rebota y continúa. Si se frena, los cierres se quedan al otro lado. En una tendencia bajista es al revés.'] },
  ema21: { n: 'Retroceso profundo a la EMA 21', s: 6, op: 1, notas: ['Ruptura que da la dirección.', 'El precio pasa por las tres EMAs, toca la 21 y cierra al lado de la tendencia.', 'Rebota: aquí tengo más confianza a favor de la tendencia.'] },
  vwapR: { n: 'Rechazo en el VWAP', s: 12, op: 1, notas: ['El precio toca el VWAP y no cierra al otro lado.', 'Entra fuerza que lo rechaza: busco entrada en la dirección del rechazo.'] },
  delta: { n: 'Divergencia de delta', s: 7, notas: ['Delta muy negativo con vela positiva (largo): ganan los compradores. Delta muy positivo con vela negativa (corto): ganan los vendedores.', 'El precio sigue hacia el lado que ganó.'] },
  Nvol: { n: 'Volumétrico rechazado', s: 3, c: AB, notas: ['Había roto, pero esta vela lo devuelve dentro: no hago nada.'] },
  Nvwap: { n: 'Precio pegado al VWAP', s: 5, c: AB, notas: ['Las velas no se despegan del VWAP: acumulación, espero.'] },
  Nbarrido: { n: 'Barrido de Londres o Asia', s: 8, c: AB, notas: ['Barre el nivel y reacciona fuerte en contra: espero a que rompa y cierre otra vez al otro lado.'] },
  Ndebil: { n: 'Ruptura sin confluencia', s: 6, c: AB, notas: ['Cierra fuera del rango, pero con poco volumen y con VWAP y delta en contra: no es mi entrada.'] },
};
const DIBUJOS = [['', 'Ninguno'], ['ruptura', 'Ruptura (volumétrico, rango y retest)'], ['fallida', 'Ruptura fallida'], ['ema9', 'Rebote en EMA 9'], ['ema21', 'Retroceso a EMA 21'], ['vwapR', 'Rechazo en VWAP'], ['delta', 'Divergencia de delta']];
const ejDe = (s) => (s.dibujo === 'ruptura' ? [...(s.rangos.includes('vol') ? ['Avol'] : []), ...(s.rangos.includes('r15') ? ['A15', 'retest'] : [])] : s.dibujo === 'fallida' ? ['B'] : EJ[s.dibujo] ? [s.dibujo] : []);
const LECT = { ema9: 'ema9', ema14: 'ema14', ema21: 'ema21', vwap: 'vwapR', delta: 'delta' }, NOES = { n1: 'Nvol', n2: 'Nvwap', n3: 'Nbarrido' };
const lecturas = () => est.tools.filter((t) => LECT[t.id]).map((t) => LECT[t.id]);
const noes = () => [...est.noEntro.filter((n) => NOES[n.id]).map((n) => NOES[n.id]), ...(est.setups.some((x) => x.id === 'A' && x.activo) ? ['Ndebil'] : [])];
const cacheEj = {};
function parDe(k) { const x = EJ[k], b = k === 'B'; return x.par || [[k, x.s, b], [k, x.s, !b]]; }
const vela = ([t, sd, m]) => (cacheEj[t + sd + m] ||= M.ejemplo(t, sd, m));
function ejLee(k, id = '') {
  const x = EJ[k], c = x.c || LC;
  return `<article class="ejm" id="${id || 'ej-' + k}"><h3>${x.n}</h3><div class="par" tabindex="0" role="group" aria-label="${x.n}: ${c.join(' y ')}">${[0, 1].map((i) => `<figure><figcaption class="${x.c ? '' : i ? 'neg' : 'pos'}">${c[i]}</figcaption><svg class="graf" data-ej="${k}" data-i="${i}" role="img" aria-label="${x.n}, ${c[i].toLowerCase()}"></svg></figure>`).join('')}</div>
  <ol class="notas">${x.notas.map((n, i) => `<li><b>${i + 1}</b><span>${n}</span></li>`).join('')}</ol></article>`;
}
function setupLee(s) {
  const ks = ejDe(s), claves = est.tools.filter((t) => s.roles[t.id] === 'clave').map((t) => e(t.nombre));
  return `<section class="setup ${s.activo ? '' : 'off'}" id="setup-${e(s.id)}"><div class="dos"><div class="pila"><h3 style="font-size:38px">${e(s.nombre)}${s.activo ? '' : ' (apagado)'}</h3><p class="sub">${s.rangos.map((r) => (r === 'vol' ? 'volumétrico' : 'rango de 15 minutos')).join(' o ').replace(/^./, (c) => c.toUpperCase()) || 'Sin rango'}${s.rangos.length === 1 ? ' solamente' : ''}. Pide ${s.min} ${s.min === 1 ? 'confluencia' : 'confluencias'}${claves.length ? `, con ${claves.join(' y ')} siempre a favor` : ''}.</p></div>
  <ol class="pasos">${s.pasos.map((p, i) => `<li><b>${i + 1}</b><span>${e(p.t)}</span></li>`).join('')}</ol></div>
  ${ks.length ? ks.map((k) => ejLee(k, `ej-${e(s.id)}-${k}`)).join('') : '<p class="sub">Este setup no tiene dibujo. Puedes elegirle uno al editar.</p>'}</section>`;
}
function setupEdita(s, i) {
  const b = `setups.${i}`;
  return `<div class="ed"><div class="r">${campo(b + '.nombre', 'Nombre del setup')}<label class="chk" style="border:0;margin-top:14px"><input type="checkbox" data-b="${b}.activo" ${s.activo ? 'checked' : ''}>Activo</label>${mov('setups', i)}</div>
  <div class="g3">${campo(b + '.min', 'Confluencias mínimas', { num: 1 })}${campo(b + '.zona', 'Dónde entro', { ops: [['', 'En cualquier lado'], ['fuera', 'Fuera del rango'], ['dentro', 'Dentro del rango']] })}${campo(b + '.dibujo', 'Dibujo', { ops: DIBUJOS })}</div>
  <div class="seg">${[['vol', 'Volumétrico'], ['r15', 'Rango de 15 min']].map(([r, t]) => `<button data-a="rangoEd" data-k="${i}" data-v="${r}" aria-pressed="${s.rangos.includes(r)}">${t}</button>`).join('')}</div>
  <p class="mini">Pasos</p>${s.pasos.map((p, j) => `<div class="r"><div class="g3" style="grid-template-columns:minmax(0,2fr) minmax(130px,1fr)">${campo(`${b}.pasos.${j}.t`, `Paso ${j + 1}`, { area: 1 })}${campo(`${b}.pasos.${j}.tipo`, 'Tipo', { ops: TIPO })}</div>${mov(b + '.pasos', j)}</div>`).join('')}<div>${mas(b + '.pasos', 'Añadir paso')}</div>
  <p class="mini">Peso de cada herramienta</p><div class="g3">${est.tools.map((t) => campo(`${b}.roles.${t.id}`, t.nombre, { ops: [['no', 'Solo contexto'], ['cuenta', 'Suma'], ['clave', 'Obligatoria']] })).join('')}</div>
  <p class="mini">Resultados de TradeZella que le corresponden</p>${listaPb(b + '.tz.largo', 'Largos')}${listaPb(b + '.tz.corto', 'Cortos')}</div>`;
}
function vEstrategia() {
  const r = est.riesgo, eq = M.equilibrio(r), E = editando;
  const barra = E ? `<div class="banda fijo"><p>Editando. Todo se guarda solo.</p><button class="btn chico" data-a="deshacer" ${deshacer.length ? '' : 'disabled'}>Deshacer</button><button class="btn lleno chico" style="background:var(--bg);color:var(--ink)" data-a="listo">Listo</button></div>` : '';
  const paros = [r.maxTrades && `Máximo ${r.maxTrades} trades al día.`, r.maxStops && `Paro tras ${r.avisoStops && r.avisoStops < r.maxStops ? `${r.avisoStops} o ` : ''}${r.maxStops} stops seguidos.`, r.maxPerdida ? `Paro si pierdo $${r.maxPerdida} en el día.` : 'Paro al llegar a la pérdida máxima diaria.'].filter(Boolean);
  return `${barra}<section class="banda lema">${E ? `<div class="pila" style="max-width:900px;color:#fff">${campo('nombre', 'Nombre')}${campo('idea', 'Idea central', { area: 1 })}</div>` : `<p>${e(est.idea)}</p><div class="acc"><button class="btn lleno" style="background:#fff;color:#121415;border-color:#fff" data-a="editar" ${puede() ? '' : 'disabled'}>Editar estrategia</button><button class="btn" data-a="copiar">Copiar como texto</button></div>`}</section>
  ${!r.maxPerdida && !E ? `<section class="banda falta"><p><b>Te falta un número:</b> tu estrategia dice que paras en la pérdida máxima diaria, pero no cuánto es. Sin él, la app no puede frenarte por dinero.</p><button class="btn" data-a="editar" data-v="f-riesgo-maxPerdida" ${puede() ? '' : 'disabled'}>Definirla</button></section>` : ''}
  <section class="cifras"><div><b>${r.tp} pts</b><span>TP, ${usd(M.neto(r, r.tp))} con ${r.contratos} ${e(r.inst)}</span></div><div><b>${r.sl} pts</b><span>SL, ${usd(M.neto(r, -r.sl))} con ${r.contratos} ${e(r.inst)}</span></div><div><b id="eq">${pct(eq, 1)}</b><span>de acierto para no perder, con comisión</span></div><div><b>${r.maxTrades || '∞'}</b><span>trades al día como máximo</span></div></section>
  ${E ? `<section class="banda"><h2>Riesgo</h2><div class="g3" style="margin-top:18px">${campo('riesgo.inst', 'Instrumento', { ops: [['MNQ', 'MNQ, $2 por punto'], ['NQ', 'NQ, $20 por punto']] })}${campo('riesgo.contratos', 'Contratos', { num: 1 })}${campo('riesgo.comision', 'Comisión por contrato, ida y vuelta ($)', { num: 1 })}${campo('riesgo.tp', 'TP en puntos', { num: 1 })}${campo('riesgo.sl', 'SL en puntos', { num: 1 })}${campo('riesgo.maxTrades', 'Máximo de trades', { num: 1 })}${campo('riesgo.avisoStops', 'Avisar tras stops seguidos', { num: 1 })}${campo('riesgo.maxStops', 'Parar tras stops seguidos', { num: 1 })}${campo('riesgo.maxPerdida', 'Pérdida máxima diaria ($)', { num: 1 })}</div></section>` : ''}
  <section class="banda"><h2 style="margin-bottom:${E ? 24 : 12}px">Mis entradas</h2>${E ? '' : `<p class="sub" style="max-width:70ch">Todos los ejemplos son dibujados, no precios reales. Los que muestran entrada usan tu TP de ${r.tp} y tu SL de ${r.sl} puntos.</p><div class="seg salto">${[...est.setups.flatMap((x) => ejDe(x).map((k) => [`ej-${x.id}-${k}`, k])), ...lecturas().map((k) => ['ej-' + k, k]), ...noes().map((k) => ['ej-' + k, k])].map(([id, k]) => `<button data-a="salta" data-v="${e(id)}">${EJ[k].n.split(',')[0]}</button>`).join('')}</div>`}${est.setups.map((s, i) => (E ? setupEdita(s, i) : setupLee(s))).join('')}${E ? mas('setups', 'Añadir setup') : ''}</section>
  <section class="banda paros"><h2>Cuándo no entro</h2>${E ? est.noEntro.map((n, i) => `<div class="ed"><div class="r">${campo(`noEntro.${i}.t`, 'Regla', { area: 1 })}${mov('noEntro', i)}</div></div>`).join('') + mas('noEntro', 'Añadir regla') : `<ul style="margin-top:16px">${[...est.noEntro.map((n) => n.t), ...paros].map((t) => `<li>${e(t)}</li>`).join('')}</ul>`}</section>
  ${!E && noes().length ? `<section class="banda"><h2>Así se ve cuando no entro</h2>${noes().map((k) => ejLee(k)).join('')}</section>` : ''}
  ${!E && lecturas().length ? `<section class="banda"><h2>Así se ven las confluencias</h2><p class="sub" style="max-width:70ch;margin-top:10px">Ninguna es la entrada por sí sola. La línea Entrada marca dónde entraría si además se cumple el resto.</p>${lecturas().map((k) => ejLee(k)).join('')}</section>` : ''}
  <section class="banda dos"><div><h2 style="margin-bottom:20px">Cómo leo el momentum</h2>${E ? est.tools.map((t, i) => `<div class="ed"><div class="r">${campo(`tools.${i}.nombre`, 'Herramienta')}${mov('tools', i)}</div>${campo(`tools.${i}.lee`, 'Qué me dice', { area: 1 })}${campo(`tools.${i}.veto`, 'Si está en contra', { ops: [['', 'No descarta nada por sí sola'], ['largo', 'Descarto largos'], ['corto', 'Descarto cortos'], ['ambos', 'Descarto la entrada']] })}</div>`).join('') + mas('tools', 'Añadir herramienta') : `<div class="tools">${est.tools.map((t) => `<div><h3>${e(t.nombre)}</h3><p>${e(t.lee)}</p></div>`).join('')}</div>`}</div>
  <div><h2 style="margin-bottom:20px">Preparación</h2>${E ? est.prep.map((p, i) => `<div class="ed"><div class="r"><div class="g3">${campo(`prep.${i}.hora`, 'Hora', { type: 'time' })}${campo(`prep.${i}.titulo`, 'Título')}${campo(`prep.${i}.nivel`, 'Qué marco', { ops: [['', 'Nada'], ['sesiones', 'Asia y Londres'], ['vol', 'Volumétrico'], ['r15', 'Rango de 15']] })}</div>${mov('prep', i)}</div>${campo(`prep.${i}.texto`, 'Qué hago', { area: 1 })}</div>`).join('') + mas('prep', 'Añadir momento') : `<ul class="agenda">${est.prep.map((p) => `<li><b>${e(p.hora.replace(/^0/, ''))}</b><span><b style="font:600 16px 'Sofia Sans'">${e(p.titulo)}</b><br>${e(p.texto)}</span></li>`).join('')}</ul>`}</div></section>
  <section class="banda dos"><div><h2 style="margin-bottom:12px">Definiciones</h2>${E ? est.defs.map((d, i) => `<div class="ed"><div class="r">${campo(`defs.${i}.nombre`, 'Término')}${mov('defs', i)}</div>${campo(`defs.${i}.t`, 'Definición', { area: 1 })}</div>`).join('') + mas('defs', 'Añadir definición') : est.defs.map((d) => `<details><summary>${e(d.nombre)}</summary><p style="padding-bottom:12px">${e(d.t)}</p></details>`).join('')}</div>
  <div>${E ? `<h2 style="margin-bottom:12px">Trades sin plan</h2><p class="sub">Playbooks de TradeZella que usas cuando entras sin razón clara.</p>${listaPb('tzSinPlan', 'Sin plan')}` : `<h2 style="margin-bottom:12px">Versiones</h2>${versiones.length ? `<ul class="ver">${versiones.map((v) => `<li><span><b>${e(new Date(v.en).toLocaleString('es', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))}</b><small class="mini">Después cambiaste: ${e((v.cambios || []).slice(0, 4).join('; '))}${v.cambios?.length > 4 ? ` y ${v.cambios.length - 4} más` : ''}</small></span><button class="btn chico" data-a="restaurar" data-v="${e(v.id)}">Volver a esta</button></li>`).join('')}</ul>` : '<p class="sub">Cada vez que edites, la versión anterior queda guardada aquí para que puedas volver.</p>'}${M.cambios(ORIGINAL, est).length ? '<button class="btn chico" data-a="restaurar" data-v="original" style="margin-top:14px">Volver a la original del documento</button>' : ''}`}</div></section>`;
}
function dibujos() {
  for (const s of $$('svg[data-ej]')) {
    const x = EJ[s.dataset.ej], g = vela(parDe(s.dataset.ej)[+s.dataset.i]), z = g.lado === 'corto' ? -1 : 1, p = g.v.at(-1).c, r = est.riesgo;
    grafica(s, g, { numeros: [1, 2, 3], alto: x.op ? 360 : 320, op: x.op ? { e: p, tp: p + z * r.tp, sl: p - z * r.sl } : null });
  }
}
async function archivar(vieja, nueva) {
  const c = M.cambios(vieja, nueva); if (!c.length) return;
  const v = { en: Date.now(), cambios: c, est: M.clon(vieja) };
  if (db) { try { await db.doc('versiones/v' + v.en).set(v); } catch { chip('No se pudo archivar la versión anterior', 1); } } else versiones = [{ id: 'v' + v.en, ...v }, ...versiones];
}
const texto = () => [est.nombre, '', est.idea, '', 'PREPARACIÓN', ...est.prep.map((p) => `- ${p.hora} ${p.titulo}: ${p.texto}`), '', 'MOMENTUM', ...est.tools.map((t) => `- ${t.nombre}: ${t.lee}`), '', 'ENTRADAS', ...est.setups.flatMap((s) => [`${s.nombre}${s.activo ? '' : ' (apagado)'}`, ...s.pasos.map((p, i) => `  ${i + 1}. ${p.t}`)]), '', 'CUÁNDO NO ENTRO', ...est.noEntro.map((n) => `- ${n.t}`), '', 'RIESGO', `- TP ${est.riesgo.tp} y SL ${est.riesgo.sl} puntos`, `- Máximo ${est.riesgo.maxTrades} trades al día`, `- Paro tras ${est.riesgo.maxStops} stops seguidos`, `- Pérdida máxima diaria: ${est.riesgo.maxPerdida ? '$' + est.riesgo.maxPerdida : 'sin definir'}`].join('\n');

// ---------- entrenador ----------
function nuevoEj() {
  const t = M.tiposActivos(est); if (!t.length) { ej = { vacio: 1 }; return; }
  // más repeticiones de lo que más fallas
  const pesos = t.map((k) => { const s = entreno.por[k]; return s?.n ? 1 + 2 * (1 - s.ok / s.n) : 1.5; }); let r = Math.random() * pesos.reduce((a, b) => a + b, 0), i = 0; while ((r -= pesos[i]) > 0 && i < t.length - 1) i++;
  const seed = Math.floor(Math.random() * 2 ** 31), g = M.escenario(t[i], seed, Math.random() < 0.5); ej = { g, seed, resp: null, r: M.respuesta(est, g), ver: 0 };
}
const ACC = { largo: 'Largo', corto: 'Corto', fuera: 'No entro' };
function vEntrenar() {
  if (!ej?.g && !ej?.vacio) nuevoEj();
  if (ej.vacio) return '<section class="banda"><h2>No hay setups activos</h2><p>Activa alguno en Estrategia para poder practicar.</p></section>';
  const { g, resp, r, sale } = ej, bien = resp === r.accion, tot = Object.values(entreno.por).reduce((a, s) => ({ n: a.n + s.n, ok: a.ok + s.ok }), { n: 0, ok: 0 });
  const tipos = Object.entries(M.TIPOS).filter(([k]) => entreno.por[k]?.n), T = M.TIPOS[g.tipo];
  const op = resp && resp !== 'fuera' ? (sale.res && ej.ver >= sale.velas.length ? ` Esta vez tocó el ${sale.res.toUpperCase()}.` : '') : '';
  return `${resp ? `<section class="banda fallo ${bien ? 'bien' : ''}" id="fallo"><div class="dos"><div class="pila"><h2>${bien ? 'Bien leído' : `Tu estrategia dice: ${ACC[r.accion].toLowerCase()}`}</h2><p><b>${e(T.n)}.</b> ${bien ? '' : `Elegiste ${ACC[resp].toLowerCase()}. `}<span id="op">${op}</span></p><ul>${r.porque.map((p) => `<li style="padding:6px 0">${e(p)}</li>`).join('')}</ul><div><button class="btn lleno" style="background:#fff;color:#121415;border-color:#fff" data-a="otro">Siguiente</button></div></div><dl>${M.lectura(g).map(([a, b]) => `<dt>${a}</dt><dd>${e(b)}</dd>`).join('')}</dl></div></section>` : ''}
  <section class="banda pila" style="border-top:0;padding-top:24px"><div style="display:flex;flex-wrap:wrap;gap:6px 24px;align-items:end;justify-content:space-between"><h2>${resp ? 'Lo que pasó después' : '¿Qué haces aquí?'}</h2><p class="sub">Vela de 1 minuto. Operas el ${M.RANGO[T.rango]}.</p></div>
  <svg class="graf" id="gr" role="img" aria-label="Gráfico simulado de la apertura"></svg>
  ${resp ? '' : `<div class="resp"><button class="l" data-a="resp" data-v="largo">Largo</button><button class="n" data-a="resp" data-v="fuera">No entro</button><button class="s" data-a="resp" data-v="corto">Corto</button></div>`}
  <p class="mini">Velas simuladas, no precios reales. Lo que ocurre después es azar puro, sin ventaja: aquí se puntúa si seguiste tu plan, no si ganaste. Teclas: L, N, C y Enter.</p></section>
  <section class="cifras" style="border-top:1px solid var(--raya)"><div><b>${tot.n ? pct(tot.ok / tot.n) : '0'}</b><span>${tot.n ? 'de aciertos' : 'lecturas todavía'}</span></div><div><b>${tot.n}</b><span>gráficos leídos</span></div><div><b>${entreno.racha}</b><span>aciertos seguidos</span></div><div><b>${entreno.mejor}</b><span>mejor racha</span></div></section>
  ${tipos.length ? `<section class="banda"><h2 style="margin-bottom:18px">Qué lees bien y qué se te escapa</h2>${tipos.sort((a, b) => entreno.por[a[0]].ok / entreno.por[a[0]].n - entreno.por[b[0]].ok / entreno.por[b[0]].n).map(([k, t]) => { const s = entreno.por[k], p = s.ok / s.n; return `<div class="bar"><span>${t.n}<small class="mini">${s.ok} de ${s.n}</small></span><div class="meta"><i class="${p < 0.6 ? 'n' : ''}" style="width:${p * 100}%"></i></div><b>${pct(p)}</b></div>`; }).join('')}</section>` : ''}`;
}
function dibujarEj() { const s = $('#gr'); if (s && ej?.g) grafica(s, ej.g, ej.resp ? { extra: ej.sale.velas.slice(0, ej.ver), op: ej.resp === 'fuera' ? null : ej.sale, numeros: ej.g.marcas.length > 1 ? [1, 2] : null } : {}); }
let anim = 0;
function responder(v) {
  if (!ej?.g || ej.resp) return; ej.resp = v; ej.sale = M.continuar(ej.g, v, est.riesgo, ej.seed ^ 0x5bd1e995);
  const ok = v === ej.r.accion, s = (entreno.por[ej.g.tipo] ||= { n: 0, ok: 0 }); s.n++; if (ok) { s.ok++; entreno.racha++; entreno.mejor = Math.max(entreno.mejor, entreno.racha); } else entreno.racha = 0;
  guardar('entreno/stats', entreno, 300);
  const quieto = matchMedia('(prefers-reduced-motion:reduce)').matches; ej.ver = quieto ? ej.sale.velas.length : 0; pintar(); scrollTo({ top: 0 });
  clearInterval(anim); const este = ej;
  if (!quieto) anim = setInterval(() => { if (ej !== este || vista() !== 'entrenar') return clearInterval(anim); ej.ver++; dibujarEj(); if (ej.ver >= ej.sale.velas.length) { clearInterval(anim); if (ej.sale.res && $('#op')) $('#op').textContent = ` Esta vez tocó el ${ej.sale.res.toUpperCase()}.`; } }, 90);
}

// ---------- resultados ----------
function vResultados() {
  const cab = `<div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between;margin-top:22px">${seg('periodo', [['todo', 'Todo'], ['anio', 'Este año'], ['90', '90 días']], periodo)}<button class="btn chico" data-a="tz">Actualizar</button></div>`;
  const reg = dias.flatMap((d) => d.trades || []), G = (f) => { const x = reg.filter(f); return { n: x.length, t: x.reduce((s, t) => s + t.neto, 0) }; }, si = G((t) => t.plan), noo = G((t) => !t.plan);
  const mio = `<section class="banda"><h2 style="margin-bottom:12px">Tu registro en esta app</h2>${reg.length ? `<p style="max-width:65ch">Dentro del plan: <b class="${cls(si.t)}">${usd(si.t)}</b> en ${tr(si.n)}. Fuera de plan: <b class="${cls(noo.t)}">${usd(noo.t)}</b> en ${tr(noo.n)}.</p><ul class="ver" style="margin-top:14px">${dias.filter((d) => d.trades?.length).slice(0, 20).map((d) => { const t = d.trades.reduce((s, x) => s + x.neto, 0), f = d.trades.filter((x) => !x.plan).length; return `<li><span><b>${e(new Date(d.fecha + 'T12:00:00').toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long' }))}</b><small class="mini">${tr(d.trades.length)}, ${f ? `${f} fuera de plan` : 'todos dentro del plan'}</small></span><b class="${cls(t)}">${usd(t)}</b></li>`; }).join('')}</ul>` : '<p class="sub" style="max-width:65ch">Los trades que registres en Sesión aparecen aquí, separados entre los que cumplían tu plan y los que no.</p>'}</section>`;
  if (tz.estado !== 'ok') return `<section class="banda"><h2>${tz.estado === 'error' ? 'No pude leer TradeZella' : 'Leyendo tus trades de TradeZella…'}</h2>${tz.msg ? `<p style="margin-top:10px">${e(tz.msg)}</p>` : ''}${cab}</section>${mio}`;
  const d = tz.d, plan = d.plan, sin = d.sin, filas = est.setups.flatMap((s) => ['largo', 'corto'].filter((l) => d[`${s.id}:${l}`]?.total_count).map((l) => ({ n: `${s.nombre}, ${l}`, ...d[`${s.id}:${l}`] })));
  if (sin?.total_count) filas.push({ n: 'Sin razón clara', ...sin });
  const maxA = Math.max(1, ...filas.map((f) => Math.abs(f.pl))), izq = Math.max(0, ...filas.map((f) => -f.pl)), tot = izq + Math.max(0, ...filas.map((f) => f.pl)) || maxA, cero = (izq / tot) * 100;
  const tit = plan?.total_count && sin?.total_count ? (plan.pl > 0 && sin.pl < 0 ? (-sin.pl > plan.pl ? 'Tu plan gana. Lo que entras sin razón clara se lleva más de lo que ganas.' : 'Tu plan gana, y entrar sin razón clara te cuesta parte de esa ganancia.') : 'Tu plan frente a entrar sin razón clara') : plan?.total_count ? 'Así van tus setups' : 'No hay trades de tus setups en este periodo';
  const req = (x) => -x.average_loss / (x.average_win - x.average_loss), r = est.riesgo;
  const rr = [['Tus setups', plan], ['Sin razón clara', sin]].filter(([, x]) => x?.total_count && x.average_win > 0 && x.average_loss < 0);
  const real = rr[0]?.[0] === 'Tus setups' ? -rr[0][1].average_loss / rr[0][1].average_win : null, ideal = r.sl / r.tp, veces = (x) => (Math.abs(x - 1) < 0.05 ? 'lo mismo que' : `${x.toFixed(1)} veces`);
  const flojo = filas.filter((f) => f.n !== 'Sin razón clara' && f.pl < 0).sort((a, b) => a.pl - b.pl)[0];
  return `<section class="banda"><h2 style="max-width:24em">${tit}</h2>${cab}</section>
  <section class="cifras"><div><b class="${cls(plan?.pl)}">${usd(plan?.pl || 0)}</b><span>tus setups, ${plan?.total_count || 0} trades</span></div><div><b class="${cls(sin?.pl)}">${usd(sin?.pl || 0)}</b><span>sin razón clara, ${sin?.total_count || 0} trades</span></div><div><b>${plan?.win_percentage ? Math.round(plan.win_percentage) + ' %' : 'Sin datos'}</b><span>de acierto con tu plan</span></div><div><b>${sin?.win_percentage ? Math.round(sin.win_percentage) + ' %' : 'Sin datos'}</b><span>de acierto sin él</span></div></section>
  ${filas.length ? `<section class="banda"><h2 style="margin-bottom:16px">Dinero por setup</h2>${filas.map((f) => `<div class="bar"><span>${e(f.n)}<small class="mini">${f.total_count} trades, ${Math.round(f.win_percentage)} % de acierto${f.total_count < 30 ? ', muestra corta' : ''}</small></span><div class="eje"><i class="${f.pl < 0 ? 'n' : ''}" style="left:${f.pl < 0 ? cero - (-f.pl / tot) * 100 : cero}%;width:${(Math.abs(f.pl) / tot) * 100}%"></i><u style="left:${cero}%"></u></div><b class="${cls(f.pl)}">${usd(f.pl)}</b></div>`).join('')}${flojo ? `<p style="margin-top:18px;max-width:65ch"><b>Revisa ${e(flojo.n.toLowerCase())}.</b> Acierta el ${Math.round(flojo.win_percentage)} % y aun así pierde: su pérdida media es ${usd(flojo.average_loss)} y su ganancia media ${usd(flojo.average_win)}.</p>` : ''}</section>` : ''}
  ${rr.length ? `<section class="banda dos"><div><h2 style="margin-bottom:12px">${real === null ? 'Cuánto necesitas acertar' : real > ideal * 1.15 ? 'Tus pérdidas son más grandes de lo que dice tu plan' : 'Tus pérdidas respetan tu plan'}</h2>${real === null ? '' : `<p style="max-width:60ch">Con SL de ${r.sl} y TP de ${r.tp} puntos, una pérdida debería costar ${veces(ideal)} una ganancia. En tus setups cuesta <b>${veces(real)}</b>${real > ideal * 1.15 ? '.</p>' : ', dentro de lo esperado.</p>'}`}${real > ideal * 1.15 ? '<p class="mini" style="margin-top:10px">Puede venir de mover el stop, de cerrar antes del TP o de cambiar de tamaño entre trades. El promedio en dólares no distingue cuál.</p>' : ''}</div>
  <div><h3 style="margin-bottom:8px">Acierto real y el que necesitas</h3>${rr.map(([n, x]) => `<div class="bar"><span>${n}<small class="mini">necesitas ${pct(req(x))}</small></span><div class="meta"><i class="${x.win_percentage / 100 < req(x) ? 'n' : ''}" style="width:${x.win_percentage}%"></i><u style="left:${req(x) * 100}%"></u></div><b>${Math.round(x.win_percentage)} %</b></div>`).join('')}</div></section>` : ''}
  ${mio}<section class="banda"><p class="mini" style="max-width:75ch">Leído de TradeZella a las ${tz.en.toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' })}, con todas tus cuentas juntas y solo los trades que tienen playbook asignado. Un trade con varios playbooks puede contar en más de una fila. Puedes cambiar qué playbooks pertenecen a cada setup en Estrategia.</p></section>`;
}

// ---------- pintado y eventos ----------
const vista = () => { const h = location.hash.slice(1); return ['sesion', 'estrategia', 'entrenar', 'resultados'].includes(h) ? h : 'sesion'; };
const V = { sesion: vSesion, estrategia: vEstrategia, entrenar: vEntrenar, resultados: vResultados };
let mira = null; const anchos = new WeakMap();
const redibuja = new ResizeObserver((xs) => {
  const c = xs.filter((x) => { const w = Math.round(x.contentRect.width), a = anchos.get(x.target); anchos.set(x.target, w); return a !== undefined && a !== w; }); if (!c.length) return;
  if ($('#esc')) escalera($('#esc')); else if ($('#gr')) dibujarEj(); else dibujos();
});
function pintar() {
  const v = vista(), f = document.activeElement, id = f?.id, a = f?.dataset?.a, sel = f?.selectionStart, val = f?.dataset?.v, k = f?.dataset?.k;
  if (modo === 'cargando') return;
  $$('#nav a').forEach((x) => (x.hash === '#' + v ? x.setAttribute('aria-current', 'page') : x.removeAttribute('aria-current')));
  mira?.disconnect(); redibuja.disconnect(); $('#vista').innerHTML = V[v]();
  if (v === 'sesion') { pintarSem(); mira = new IntersectionObserver(([x]) => { const b = $('#barra'); if (b) b.hidden = x.isIntersecting; }, { rootMargin: '-80px 0px 0px' }); mira.observe($('#sem')); }
  if (v === 'estrategia') dibujos(); if (v === 'entrenar') dibujarEj();
  $$('#esc, #gr, svg[data-ej]').forEach((x) => { anchos.set(x, Math.round(x.clientWidth)); redibuja.observe(x); });
  const n = id ? document.getElementById(id) : a ? $$(`[data-a="${CSS.escape(a)}"]`).find((x) => x.dataset.v === val && x.dataset.k === k) : null;
  if (n && f !== document.body) { n.focus({ preventScroll: true }); try { if (sel != null) n.setSelectionRange(sel, sel); } catch { /* sin selección */ } }
}
function cambiarVista() { scrollTo(0, 0); if (vista() !== 'estrategia' && editando) terminar(); pintar(); if (vista() === 'resultados' && tz.estado === 'nada') cargarResultados(); }
const salvarT = () => local.set('ticket', ticket);
const foto = () => { deshacer.push(M.clon(est)); if (deshacer.length > 60) deshacer.shift(); };
const salvarE = (w = 600) => guardar('estrategia/actual', est, w);
function terminar() { editando = false; if (antes) archivar(antes, est); antes = null; deshacer = []; salvarE(0); tz.estado = 'nada'; if (ej?.g && !ej.resp) ej = null; }
const lista = (p) => { const i = p.lastIndexOf('.'); return [leer(p.slice(0, i)), +p.slice(i + 1)]; };

const A = {
  setup(v) { const s = est.setups.find((x) => x.id === v); ticket.setup = v; ticket.pasos = {}; if (!s.rangos.includes(ticket.rango)) ticket.rango = s.rangos.length === 1 ? s.rangos[0] : ''; },
  lado(v) { ticket.lado = ticket.lado === v ? '' : v; }, rango(v) { ticket.rango = v; }, tool(v, b) { ticket.tools[b.dataset.k] = v; },
  limpiar() { ticket = vacioTicket(ny.dia); }, arriba() { scrollTo({ top: 0, behavior: 'smooth' }); return 'nada'; },
  tomar() {
    const v = M.evaluar(est, ticket, dia, ny), p = M.plan(est, ticket, dia.niveles);
    dia.abierto = { id: uid(), hora: `${ny.h}:${String(ny.m).padStart(2, '0')}`, setup: ticket.setup, lado: ticket.lado, rango: ticket.rango, plan: v.estado === 'entra', motivos: v.estado === 'entra' ? [] : v.motivos, entrada: p?.e ?? null, tp: p?.tp ?? null, sl: p?.sl ?? null }; salvarDia();
  },
  otros() { ej = { ...(ej || {}), otros: true }; pintar(); $('#otros')?.focus(); return 'nada'; },
  anular() { dia.abierto = null; salvarDia(); },
  cerrar(v) {
    const r = est.riesgo; let pts = { tp: r.tp, sl: -r.sl, be: 0 }[v];
    if (v === 'manual') { pts = M.num($('#otros').value.replace('−', '-')); if (pts === null) { $('#otros').focus(); return 'nada'; } }
    const { tp, sl, ...a } = dia.abierto; dia.trades = [...dia.trades, { ...a, res: v, puntos: pts, contratos: r.contratos, inst: r.inst, neto: +M.neto(r, pts).toFixed(2) }]; dia.abierto = null; if (ej) ej.otros = false; ticket = { ...vacioTicket(ny.dia) }; salvarDia();
  },
  borrarTrade(v) { dia.trades = dia.trades.filter((t) => t.id !== v); salvarDia(); },
  sonido() { if (sonido) { sonido.close(); sonido = null; } else { sonido = new (window.AudioContext || window.webkitAudioContext)(); pitido(); } },
  editar(v) { editando = true; antes = M.clon(est); deshacer = []; pintar(); const c = v && document.getElementById(v); if (c) { c.scrollIntoView({ block: 'center' }); c.focus(); } else scrollTo(0, 0); return 'nada'; },
  listo() { terminar(); scrollTo(0, 0); }, deshacer() { const x = deshacer.pop(); if (x) { est = x; salvarE(); } },
  mas(v) { foto(); leer(v).push(nuevo(v.split('.').pop())); salvarE(); },
  quita(v) { const [l, i] = lista(v); foto(); l.splice(i, 1); salvarE(); }, sube(v) { const [l, i] = lista(v); if (!i) return; foto(); l.splice(i - 1, 0, ...l.splice(i, 1)); salvarE(); },
  rangoEd(v, b) { foto(); const s = est.setups[b.dataset.k]; s.rangos = ['vol', 'r15'].filter((x) => (x === v) !== s.rangos.includes(x)); salvarE(); },
  salta(v) { document.getElementById(v)?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth', block: 'start' }); return 'nada'; },
  pbs() { playbooks = 'Cargando…'; cargarPlaybooks(); return 'nada'; },
  restaurar(v) { const n = v === 'original' ? ORIGINAL : versiones.find((x) => x.id === v)?.est; if (!n || !puede()) return; const vieja = est; est = M.clon(n); archivar(vieja, est); salvarE(0); tz.estado = 'nada'; ej = null; scrollTo(0, 0); },
  async copiar(v, b) { try { await navigator.clipboard.writeText(texto()); b.textContent = 'Copiada'; } catch { b.textContent = 'No se pudo copiar'; } return 'nada'; },
  resp(v) { responder(v); return 'nada'; }, otro() { clearInterval(anim); ej = null; scrollTo(0, 0); },
  periodo(v) { periodo = v; local.set('periodo', v); cargarResultados(); return 'nada'; }, tz() { cargarResultados(); return 'nada'; },
};
document.addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-a]'); if (!b || b.disabled) return; const [a, x] = b.dataset.a.split(':');
  const r = A[a](b.dataset.v, b); if (r === 'nada' || r instanceof Promise) return; if (vista() === 'sesion') salvarT(); pintar();
});
let fotoDe = null;
document.addEventListener('focusin', () => { fotoDe = null; });
document.addEventListener('input', (ev) => {
  const t = ev.target, d = t.dataset;
  if (t.id === 'entrada') { ticket.entrada = t.value; salvarT(); pintarSem(); }
  else if (d.nivel) { dia.niveles[d.nivel] = t.value; salvarDia(700); pintarSem(); }
  else if (d.p) { if (fotoDe !== d.p) { foto(); fotoDe = d.p; $('[data-a=deshacer]')?.removeAttribute('disabled'); } let v = t.value; if ('num' in d) { v = M.num(v); if (v !== null && v < 0) v = null; if (v === null && !/maxPerdida|maxTrades|Stops$/.test(d.p)) return; if (v === 0 && /\.(tp|sl|contratos)$/.test(d.p)) return; } poner(d.p, v); salvarE(); if (d.p.startsWith('riesgo.') && $('#eq')) $('#eq').textContent = pct(M.equilibrio(est.riesgo), 1); }
});
document.addEventListener('change', (ev) => {
  const t = ev.target, d = t.dataset;
  if (d.c) { ticket[d.c][d.k] = t.checked; salvarT(); pintarSem(); }
  else if (d.b) { foto(); poner(d.b, t.checked); salvarE(); }
  else if (d.pb) { foto(); const l = new Set(leer(d.pb) || []); t.checked ? l.add(t.value) : l.delete(t.value); poner(d.pb, [...l]); salvarE(); }
});
document.addEventListener('toggle', (ev) => { const d = ev.target.dataset?.d; if (!d) return; if (ev.target.open) { abiertos.add(d); if (!playbooks) { playbooks = 'Cargando…'; cargarPlaybooks(); } } else abiertos.delete(d); }, true);
document.addEventListener('keydown', (ev) => {
  if (ev.target.id === 'otros' && ev.key === 'Enter') { $('[data-a=cerrar][data-v=manual]').click(); return; }
  if (vista() !== 'entrenar' || ev.metaKey || ev.ctrlKey || ev.altKey) return; const k = ev.key.toLowerCase();
  if (!ej?.resp && 'lnc'.includes(k) && k.length === 1) responder({ l: 'largo', n: 'fuera', c: 'corto' }[k]); else if (ej?.resp && k === 'enter' && !ev.target.closest('a,button')) { A.otro(); pintar(); }
});
function pitido() { if (!sonido) return; for (const [t, f] of [[0, 660], [0.22, 880]]) { const o = sonido.createOscillator(), g = sonido.createGain(); o.frequency.value = f; g.gain.setValueAtTime(0.18, sonido.currentTime + t); g.gain.exponentialRampToValueAtTime(0.001, sonido.currentTime + t + 0.2); o.connect(g).connect(sonido.destination); o.start(sonido.currentTime + t); o.stop(sonido.currentTime + t + 0.21); } }
let ultimoMin = ny.h * 60 + ny.m;
setInterval(() => {
  const a = ny; ny = M.nuevaYork(); const m = ny.h * 60 + ny.m;
  if (a.dia !== ny.dia) { ticket = vacioTicket(ny.dia); salvarT(); noticias = []; if (modo !== 'cargando') abrirDia(); cargarNoticias(); pintar(); }
  if (m !== ultimoMin) { ultimoMin = m; if (!ny.finde && est.prep.some((p) => p.hora === `${String(ny.h).padStart(2, '0')}:${String(ny.m).padStart(2, '0')}`)) pitido(); if (vista() === 'sesion' && !dia.abierto && !$('#semi')?.contains(document.activeElement)) pintarSem(); }
  const r = $('#reloj'); if (r) r.innerHTML = relojTxt();
}, 1000);
addEventListener('hashchange', cambiarVista);
arrancar().then(() => { cargarNoticias(); if (vista() === 'resultados') cargarResultados(); });
