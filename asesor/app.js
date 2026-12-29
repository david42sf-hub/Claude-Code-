import * as C from './calculo.js';
import * as A from './agente.js';

const $ = (id) => document.getElementById(id);
/** Crea un elemento; los textos entran siempre como texto, nunca como HTML. */
const h = (tag, attrs = {}, ...hijos) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (v === null || v === undefined || v === false) continue; if (k.startsWith('on')) e[k] = v; else if (k === 'style') e.style.cssText = v; else e.setAttribute(k, v === true ? '' : v); }
  e.append(...hijos.flat().filter((x) => x !== null && x !== undefined && x !== false));
  return e;
};
const capaz = async (n) => { try { return (await globalThis.claude?.use?.(n)) ?? null; } catch { return null; } };

// ---------- Estado ----------
let perfil = C.normalizar(C.PERFIL_VACIO), mercado = null, ideas = null, estrategia = null;
let consulta = null, consultas = [];           // consulta = {id, titulo, creada, turnos}
let refs = null, listo = false, sucio = false, guardando = false;
let sample = null, corriendo = null;
const dinero = (v) => { try { return new Intl.NumberFormat('es', { style: 'currency', currency: perfil.moneda, maximumFractionDigits: 0, useGrouping: 'always' }).format(v || 0); } catch { return `${Math.round(v || 0)} ${perfil.moneda}`; } };
const corto = (v) => new Intl.NumberFormat('es', { notation: 'compact', maximumFractionDigits: 1 }).format(v);
const pct = (v) => `${Math.round(v)}\u00a0%`;
const cuando = (iso) => new Intl.DateTimeFormat('es', { dateStyle: 'long', timeStyle: 'short' }).format(new Date(iso));
const horas = (iso) => (Date.now() - new Date(iso)) / 36e5;
const avisar = (t) => { $('aviso').textContent = t || ''; $('aviso').hidden = !t; };

// ---------- Markdown seguro ----------
function linea(txt) {
  const out = [], re = /\*\*(.+?)\*\*|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|`([^`]+)`|(?<![\w*])\*([^*\n]+)\*(?![\w*])/g;
  let i = 0, m;
  while ((m = re.exec(txt))) {
    out.push(txt.slice(i, m.index)); i = re.lastIndex;
    out.push(m[1] ? h('strong', {}, linea(m[1])) : m[2] ? h('a', { href: m[3], target: '_blank', rel: 'noopener' }, m[2]) : m[4] ? h('code', {}, m[4]) : h('em', {}, m[5]));
  }
  return [...out, txt.slice(i)];
}
function md(txt) {
  const f = document.createDocumentFragment(), ls = String(txt).split('\n');
  const celdas = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
  for (let i = 0; i < ls.length;) {
    const l = ls[i]; let m;
    if (!l.trim()) { i++; continue; }
    if ((m = /^(#{1,6})\s+(.*)/.exec(l))) { f.append(h(m[1].length > 3 ? 'h4' : 'h3', {}, linea(m[2]))); i++; continue; }
    if (/^\s*([-*_]\s*){3,}$/.test(l)) { f.append(h('hr')); i++; continue; }
    if (/^\s*\|/.test(l) && /^\s*\|?[\s:|-]+$/.test(ls[i + 1] || '') && ls[i + 1].includes('-')) {
      const cab = celdas(l), filas = []; i += 2;
      while (i < ls.length && /^\s*\|/.test(ls[i])) filas.push(celdas(ls[i++]));
      f.append(h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, cab.map((c) => h('th', {}, linea(c))))), h('tbody', {}, filas.map((r) => h('tr', {}, r.map((c) => h('td', {}, linea(c)))))))));
      continue;
    }
    if (/^\s*([-*•]|\d+[.)])\s+/.test(l)) {
      const num = /^\s*\d/.test(l), li = [], re = num ? /^\s*\d+[.)]\s+(.*)/ : /^\s*[-*•]\s+(.*)/, desde = num ? parseInt(l.trim(), 10) : null;
      while (i < ls.length) { if ((m = re.exec(ls[i])) || (num && li.length && (m = /^\s+[-*•]\s+(.*)/.exec(ls[i])))) li.push(m[1]); else if (li.length && /^\s{2,}\S/.test(ls[i])) li[li.length - 1] += ` ${ls[i].trim()}`; else break; i++; }
      f.append(h(num ? 'ol' : 'ul', num ? { start: desde } : {}, li.map((t) => h('li', {}, linea(t))))); continue;
    }
    if (/^\s*>/.test(l)) { const q = []; while (i < ls.length && /^\s*>/.test(ls[i])) q.push(ls[i++].replace(/^\s*>\s?/, '')); f.append(h('blockquote', {}, linea(q.join(' ')))); continue; }
    const p = [l]; i++;
    while (i < ls.length && ls[i].trim() && !/^(#{1,6}\s|\s*\||\s*([-*•]|\d+[.)])\s|\s*>)/.test(ls[i])) p.push(ls[i++]);
    f.append(h('p', {}, linea(p.join(' '))));
  }
  return f;
}
const fuentesDom = (fs) => { const v = [...new Map((fs || []).filter((x) => /^https?:\/\//.test(x.url)).map((x) => [x.url, x])).values()]; return v.length ? h('div', { class: 'fuentes' }, 'Fuentes', h('ul', {}, v.slice(0, 10).map((x) => h('li', {}, h('a', { href: x.url, target: '_blank', rel: 'noopener' }, x.title || new URL(x.url).hostname))))) : null; };

// ---------- Guardado (una escritura cada vez por documento) ----------
const colas = {};
function escribir(clave, ref, datos) {
  if (!ref) return Promise.resolve(false);
  const cuerpo = JSON.parse(JSON.stringify(datos));
  colas[clave] = (colas[clave] || Promise.resolve()).then(() => ref.set(cuerpo)).then(() => true, (e) => { avisar(e?.code === 'quota_exceeded' ? 'No queda espacio para guardar. Borra consultas antiguas.' : 'No he podido guardar el último cambio. Copia lo importante antes de cerrar.'); return false; });
  return colas[clave];
}
let espera;
function perfilCambiado() {
  sucio = true; $('s-guardado').textContent = refs ? 'Guardando…' : 'Sin conexión con tus datos: los cambios se pierden al cerrar.';
  pintarResumen(); clearTimeout(espera); espera = setTimeout(guardarPerfil, 700);
}
async function guardarPerfil() {
  clearTimeout(espera);
  if (!refs || !listo || !sucio) return;
  sucio = false; guardando = true;
  const ok = await escribir('perfil', refs.perfil, { ...perfil, actualizado: new Date().toISOString() });
  guardando = false; if (!sucio) $('s-guardado').textContent = ok ? 'Guardado' : 'No guardado';
}
addEventListener('pagehide', guardarPerfil);

// ---------- Ficha ----------
const MONEDAS = ['USD', 'EUR', 'MXN', 'COP', 'ARS', 'CLP', 'PEN', 'DOP', 'UYU', 'GBP', 'CHF', 'CAD', 'BRL'];
const CAMPOS = ['edad', 'pais', 'moneda', 'dependientes', 'ingresos', 'gastos', 'aporte', 'ingresosVariables', 'edadJubilacion', 'gastoJubilacion', 'otrasRentas', 'tasaRetiro', 'riesgo', 'caida', 'objetivos'];
const idNuevo = () => `i${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

function pintarFicha() {
  if (!MONEDAS.includes(perfil.moneda)) MONEDAS.push(perfil.moneda);
  $('f-moneda').replaceChildren(...MONEDAS.map((m) => h('option', {}, m)));
  for (const k of CAMPOS) { const e = $(`f-${k}`); if (e.type === 'checkbox') e.checked = perfil[k]; else e.value = perfil[k] ?? ''; }
  pintarLineas('activos'); pintarLineas('deudas');
}
function pintarLineas(tipo) {
  const caja = $(`l-${tipo}`);
  caja.replaceChildren(...perfil[tipo].map((x) => {
    const pon = (k, esNum) => (ev) => { const y = perfil[tipo].find((a) => a.id === x.id); if (!y) return; y[k] = esNum ? Math.max(0, +ev.target.value || 0) : ev.target.value; perfilCambiado(); };
    const campo = (k, et, attrs) => h('input', { id: `${x.id}-${k}`, 'aria-label': et, placeholder: et, value: attrs.type === 'number' ? (x[k] || '') : x[k], oninput: pon(k, attrs.type === 'number'), ...attrs });
    const n = { type: 'number', inputmode: 'decimal', min: 0, step: 'any' };
    const quitar = h('button', { type: 'button', 'aria-label': `Quitar ${x.nombre || 'línea'}`, onclick: () => { perfil[tipo] = perfil[tipo].filter((a) => a.id !== x.id); pintarLineas(tipo); perfilCambiado(); } }, 'Quitar');
    if (tipo === 'deudas') return h('div', { class: 'linea deuda' }, campo('nombre', 'Nombre', { type: 'text', maxlength: 80 }), campo('saldo', 'Pendiente', n), campo('tae', 'TAE %', n), quitar);
    const sel = h('select', { id: `${x.id}-clase`, 'aria-label': 'Tipo', onchange: pon('clase') }, Object.entries(C.CLASES).map(([k, c]) => h('option', { value: k, selected: k === x.clase }, c.nombre)));
    return h('div', { class: 'linea' }, campo('nombre', 'Nombre', { type: 'text', maxlength: 80 }), sel, campo('valor', 'Valor', n), quitar);
  }));
}
for (const k of CAMPOS) $(`f-${k}`).addEventListener('input', (ev) => {
  const e = ev.target, crudo = { ...perfil, [k]: e.type === 'checkbox' ? e.checked : e.value };
  const n = C.normalizar(crudo); n.activos = perfil.activos; n.deudas = perfil.deudas; perfil = n; perfilCambiado();
});
$('mas-activo').onclick = () => { const id = idNuevo(); perfil.activos.push({ id, nombre: '', clase: 'efectivo', valor: 0 }); pintarLineas('activos'); $(`${id}-nombre`).focus(); };
$('mas-deuda').onclick = () => { const id = idNuevo(); perfil.deudas.push({ id, nombre: '', saldo: 0, tae: 0 }); pintarLineas('deudas'); $(`${id}-nombre`).focus(); };

const ETIQUETAS = { edad: 'Edad', edadJubilacion: 'Edad de jubilación', pais: 'País', moneda: 'Moneda', ingresos: 'Ingresos al mes', gastos: 'Gastos al mes', ingresosVariables: 'Ingresos variables', dependientes: 'Personas a cargo', aporte: 'Inviertes al mes', gastoJubilacion: 'Gasto mensual al jubilarte', otrasRentas: 'Pensión u otras rentas', riesgo: 'Riesgo (1 a 5)', objetivos: 'Objetivos' };
const EN_DINERO = new Set(['ingresos', 'gastos', 'aporte', 'gastoJubilacion', 'otrasRentas']);
/** Tarjeta para confirmar datos entendidos por la IA: nada se guarda sin pulsar. */
function tarjetaPropuesta(x, hecho) {
  const items = Object.entries(ETIQUETAS).filter(([k]) => x[k] !== undefined && x[k] !== null && x[k] !== '').map(([k, et]) => `${et}: ${typeof x[k] === 'boolean' ? (x[k] ? 'sí' : 'no') : EN_DINERO.has(k) ? dinero(+x[k]) : x[k]}`);
  for (const a of Array.isArray(x.activos) ? x.activos : []) if (a) items.push(`Tienes ${a.nombre}: ${dinero(+a.valor)}${C.CLASES[a.clase] ? ` (${C.CLASES[a.clase].nombre.toLowerCase()})` : ''}`);
  for (const d of Array.isArray(x.deudas) ? x.deudas : []) if (d) items.push(`Debes ${d.nombre}: ${dinero(+d.saldo)}${d.tae ? ` al ${d.tae} %` : ''}`);
  if (!items.length) return null;
  const caja = h('div', { class: 'propuesta' }, h('strong', {}, 'He entendido esto. ¿Lo guardo en tu ficha?'), h('ul', {}, items.map((i) => h('li', {}, i))));
  const fin = (t) => { caja.replaceChildren(h('span', {}, t)); hecho?.(); };
  caja.append(h('div', { class: 'fila' }, h('button', { type: 'button', class: 'pri', onclick: () => {
    if (refs && !listo) { avisar('Tus datos guardados aún no han cargado. Prueba en unos segundos.'); return; }
    perfil = A.aplicarPropuesta(perfil, x); pintarFicha(); perfilCambiado(); fin('Guardado en tu ficha.');
  } }, 'Guardar en mi ficha'), h('button', { type: 'button', onclick: () => fin('Descartado.') }, 'Descartar')));
  return caja;
}
$('s-extraer').onclick = async () => {
  const txt = $('s-relato').value.trim(); if (!txt) { $('s-relato').focus(); return; }
  if (!sample) { $('s-estado').textContent = SIN_CLAUDE; return; }
  $('s-extraer').disabled = true; $('s-estado').textContent = 'Leyendo tu relato…'; $('s-propuesta').replaceChildren();
  try {
    const t = tarjetaPropuesta(await A.extraerPerfil(sample, txt, perfil), () => { $('s-relato').value = ''; });
    $('s-estado').textContent = ''; if (t) $('s-propuesta').append(t); else $('s-estado').textContent = 'No he encontrado datos en el texto. Añade edad, ingresos, gastos o ahorros.';
  } catch (e) { $('s-estado').textContent = A.mensajeError(e); } finally { $('s-extraer').disabled = false; }
};

// ---------- Cestas ----------
function cestasDom(mini) {
  const r = C.resumen(perfil), ref = C.repartoReferencia(perfil), hay = r.invertible > 0;
  const act = hay ? r.pesos : Object.fromEntries(C.ORDEN_CESTAS.map((k) => [k, 0]));
  const llenas = new Set(C.concentracion(perfil, r).map((a) => a.cesta));
  const tope = Math.max(60, ...C.ORDEN_CESTAS.map((k) => Math.max(act[k], ref[k]))) * 1.05;
  return h('div', { class: 'cestas' }, C.ORDEN_CESTAS.map((k) => {
    const v = act[k], x = ref[k];
    return h('div', { class: `cesta${llenas.has(k) ? ' llena' : ''}`, title: `${C.CESTAS[k].nombre}: ${hay ? `tienes ${pct(v)} (${dinero(r.importes[k])}), ` : ''}referencia ${pct(x)}` },
      h('b', {}, pct(hay ? v : x), llenas.has(k) && !mini ? h('em', {}, 'Excede') : null), h('div', { class: 'vaso', style: `--v:${((hay ? v : x) / tope) * 100};--r:${(x / tope) * 100}` }, h('i'), hay ? h('u', { class: v > x ? 'sobre' : null }) : null),
      h('span', {}, C.CESTAS[k].nombre, hay && !mini ? h('small', {}, `Referencia ${pct(x)}`) : null));
  }));
}

const PASOS = {
  margen: ['Gastar menos de lo que ganas', (x, r) => (r.margen === null ? 'Dime tus ingresos y gastos para calcular tu margen.' : r.margen > 0 ? `Te quedan ${dinero(r.margen)} al mes.` : `Te faltan ${dinero(x.falta)} al mes para llegar a cero.`)],
  colchon_inicial: ['Un mes de gastos a mano', (x) => (x.falta ? `Faltan ${dinero(x.falta)} en efectivo.` : 'Un imprevisto pequeño ya no te obliga a endeudarte.')],
  deuda_cara: ['Quitar la deuda cara', (x) => (x.falta ? `${x.deudas.map((d) => `${d.nombre || 'Deuda'} (${d.tae} %)`).join(', ')}: ${dinero(x.falta)}. Pagarla rinde más que cualquier inversión razonable.` : `Nada por encima del ${C.DEUDA_CARA} % de TAE.`)],
  colchon: ['Colchón completo', (x, r) => `${x.meses} meses de gastos: ${dinero(r.colchonObjetivo)}.${x.falta ? ` Faltan ${dinero(x.falta)}.` : ''}`],
  invertir: ['Invertir cada mes, en automático', () => (perfil.aporte ? `${dinero(perfil.aporte)} al mes, empezando por las cuentas con ventaja fiscal de tu país.` : 'Pon en tu ficha cuánto puedes invertir al mes.')],
  repartir: ['Repartir las cestas', (x) => (x.avisos.length ? `${x.avisos.length === 1 ? 'Hay una cesta demasiado llena' : `Hay ${x.avisos.length} cestas demasiado llenas`}.` : 'Ninguna posición pesa demasiado.')],
};
const hallazgo = (r, avisos) => {
  if (!r.invertible) return perfil.activos.length ? 'Todavía no hay dinero para invertir: lo primero es tu colchón' : 'Este sería un buen reparto para empezar';
  if (!avisos.length) return 'No tienes todo en la misma cesta';
  const a = avisos[0]; return a.tipo === 'parado' ? `El ${pct(a.peso)} de lo invertible está en efectivo, sin trabajar` : `${a.nombre} pesa el ${pct(a.peso)} de lo que tienes invertido`;
};

let palancas = {};
function pintarResumen() {
  const r = C.resumen(perfil), avisos = C.concentracion(perfil, r), pasos = C.prioridades(perfil, r), ahora = pasos.find((x) => x.estado === 'ahora');
  const hay = perfil.activos.length || perfil.ingresos !== null;
  $('c-lado').replaceChildren(...(hay ? [
    h('dl', {}, h('div', {}, h('dt', {}, 'Patrimonio neto'), h('dd', {}, dinero(r.neto))), r.margen !== null && h('div', {}, h('dt', {}, 'Margen al mes'), h('dd', {}, dinero(r.margen)))),
    ahora && h('div', {}, h('h3', {}, 'Tu siguiente paso'), h('p', {}, `${PASOS[ahora.id][0]}. ${PASOS[ahora.id][1](ahora, r)}`)),
  ] : [h('div', {}, h('h3', {}, 'Aún no sé nada de ti'), h('p', {}, 'Con tu edad, ingresos, gastos y ahorros, mis respuestas llevan importes y no generalidades.')), h('a', { href: '#situacion' }, 'Rellenar mi situación')])
    .filter(Boolean), h('div', { class: 'mini' }, h('h3', { style: 'margin-bottom:12px' }, r.invertible ? 'Tus cestas' : 'Reparto de referencia'), cestasDom(true), h('p', { class: 'nota', style: 'margin-top:10px' }, r.invertible ? 'La raya marca la referencia para ti.' : 'Se ajusta a tu edad y tu tolerancia al riesgo.')));

  $('p-hallazgo').textContent = hallazgo(r, avisos);
  $('p-cestas').replaceChildren(cestasDom(false), h('p', { class: 'clave' }, r.invertible ? `Relleno: lo que tienes, sobre ${dinero(r.invertible)} invertibles (sin tu vivienda ni tu colchón). Raya blanca: la referencia para tu edad y tolerancia.${avisos.length ? ' Rojo: demasiado concentrado.' : ''}` : 'Reparto de referencia según tu edad y tolerancia al riesgo. Añade tus ahorros para compararlo con lo que tienes.'));
  $('p-avisos').replaceChildren(...(avisos.length ? [h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Cesta demasiado llena'), h('th', { class: 'n' }, 'Pesa'), h('th', { class: 'n' }, 'Tope'), h('th', { class: 'n' }, 'A repartir'))), h('tbody', {}, avisos.map((a) => h('tr', {}, h('td', {}, a.nombre), h('td', { class: 'n' }, pct(a.peso)), h('td', { class: 'n' }, pct(a.limite)), h('td', { class: 'n' }, dinero(a.exceso)))))))] : []));
  $('p-pasos').replaceChildren(...pasos.map((x) => h('li', { class: x.estado }, h('em', {}, { hecho: 'Hecho', ahora: 'Ahora', despues: 'Después' }[x.estado]), h('div', {}, h('strong', {}, PASOS[x.id][0]), h('p', {}, PASOS[x.id][1](x, r))))));
  palancas = {}; pintarJubilacion(); pintarFuturo(); pintarCinta();
  $('p-supuestos').replaceChildren(h('p', { class: 'nota' }, 'Rentabilidad por encima de la inflación. Son hipótesis prudentes para planificar, no predicciones. La simulación usa el reparto de referencia, deja fuera las cuentas de trading y el negocio, y no descuenta impuestos ni comisiones.'),
    h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Cesta'), h('th', { class: 'n' }, 'Real anual'), h('th', { class: 'n' }, 'Volatilidad'))), h('tbody', {}, C.ORDEN_CESTAS.map((k) => h('tr', {}, h('td', {}, C.CESTAS[k].nombre), h('td', { class: 'n' }, `${(C.CESTAS[k].real * 100).toLocaleString('es')} %`), h('td', { class: 'n' }, pct(C.CESTAS[k].vol * 100))))))),
    h('p', { class: 'nota', style: 'margin-top:12px' }, 'Contexto: el ', h('a', { href: 'https://www.ubs.com/global/en/investment-bank/insights-and-data/articles/global-investment-returns-yearbook-2026/', target: '_blank', rel: 'noopener' }, 'anuario de UBS de 2026'), ' recoge las rentabilidades reales desde 1900 y ', h('a', { href: 'https://www.morningstar.com/retirement/why-starting-safe-withdrawal-rates-are-looking-better-2027-retirees', target: '_blank', rel: 'noopener' }, 'Morningstar'), ' sitúa en 4,1 % la retirada inicial prudente para jubilaciones de 30 años que empiezan en 2027 en EE. UU. Si te jubilas antes de los 60, usa un porcentaje menor.'));
}

// ---------- Jubilación ----------
function pintarJubilacion() {
  const caja = $('p-jub');
  if (!C.jubilacion(perfil)) { caja.replaceChildren(h('p', {}, 'Pon en tu ficha tu edad y la edad a la que quieres dejar de trabajar para simularlo. ', h('a', { href: '#situacion' }, 'Ir a mi situación'))); return; }
  const cifras = h('dl', { class: 'cifras' }), aviso = h('p', { class: 'nota' }), tabla = h('div', { class: 'scroll' });
  const svg = lienzo('grafico');
  const mando = (k, et, min, max, step, fmt) => { const ini = Math.min(max, Math.max(min, perfil[k] ?? min)), out = h('output', {}, fmt(ini)); return h('label', {}, et, out, h('input', { id: `j-${k}`, type: 'range', min, max, step, value: ini, oninput: (e) => { palancas[k] = +e.target.value; out.textContent = fmt(+e.target.value); calcula(); } })); };
  const techoAporte = Math.max(1000, (perfil.ingresos || 0), (perfil.aporte || 0) * 3), paso = techoAporte > 20000 ? 500 : 50, techoGasto = Math.max(5000, (perfil.gastos || 0) * 2, (perfil.gastoJubilacion || 0) * 2);
  const guardar = h('button', { type: 'button', onclick: () => { perfil = C.normalizar({ ...perfil, ...palancas }); pintarFicha(); perfilCambiado(); } }, 'Guardar estos valores en mi ficha');
  const calcula = () => {
    const j = C.jubilacion(perfil, palancas); guardar.hidden = !Object.keys(palancas).length;
    if (!j) return;
    svg.setAttribute('aria-label', `Capital a los ${perfil.edad + j.anos} años: entre ${dinero(j.final.p10)} y ${dinero(j.final.p90)}, mediana ${dinero(j.final.p50)}`);
    const d = (t, v) => h('div', {}, h('dt', {}, t), h('dd', {}, v));
    cifras.replaceChildren(...(j.meta ? [d('Probabilidad de llegar', pct(j.exito * 100)), d('Capital necesario', dinero(j.meta)), d('Aporte para lograrlo 3 de cada 4 veces', `${dinero(Math.ceil(j.aporteNecesario / 10) * 10)}/mes`)] : [d(`Capital mediano a los ${perfil.edad + j.anos}`, dinero(j.final.p50))]));
    aviso.textContent = `${j.meta ? '' : 'Pon el gasto mensual que querrías para saber si llegas. '}En dinero de hoy. Partes de ${dinero(j.capital)}; la franja cubre 8 de cada 10 futuros simulados.`;
    tabla.replaceChildren(h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Edad'), h('th', { class: 'n' }, 'Malo'), h('th', { class: 'n' }, 'Mediano'), h('th', { class: 'n' }, 'Bueno'))), h('tbody', {}, j.banda.filter((b) => b.ano % 5 === 0 || b.ano === j.anos).map((b) => h('tr', {}, h('td', {}, String(perfil.edad + b.ano)), ...['p10', 'p50', 'p90'].map((q) => h('td', { class: 'n' }, dinero(b[q]))))))));
    grafico(svg, j, perfil.edad);
  };
  caja.replaceChildren(h('div', { class: 'jub' }, h('div', {}, cifras, svg, aviso, h('details', { style: 'margin-top:14px' }, h('summary', {}, 'Ver en tabla'), tabla)),
    h('div', { class: 'palancas' }, mando('aporte', 'Inviertes al mes', 0, techoAporte, paso, dinero), mando('edadJubilacion', 'Dejas de trabajar a los', perfil.edad + 1, Math.max(75, perfil.edad + 5), 1, String), mando('gastoJubilacion', 'Quieres gastar al mes', 0, techoGasto, 50, dinero), guardar)));
  calcula();
}
const graficos = new Map(), ro = new ResizeObserver((es) => es.forEach((e) => dibuja(e.target)));
function grafico(svg, j, edad) { for (const g of graficos.keys()) if (!g.isConnected) { ro.unobserve(g); graficos.delete(g); } graficos.set(svg, { j, edad }); dibuja(svg); ro.observe(svg); }
/** Cono de futuros: caminos simulados, franja del 80 %, mediana y meta. `edad` null = eje en años. */
function dibuja(svg) {
  const g = graficos.get(svg); if (!g || !svg.isConnected) return;
  const { j, edad } = g, W = svg.clientWidth, H = svg.clientHeight; if (W < 50 || H < 50) return;
  const m = { l: 58, r: 14, t: 26, b: 30 }, b = j.banda, max = Math.max(1, b[j.anos].p90, j.meta * 1.08);
  const bruto = max / 4, mag = 10 ** Math.floor(Math.log10(bruto)), paso = [1, 2, 2.5, 5, 10].find((k) => k * mag >= bruto) * mag, tope = paso * Math.ceil(max / paso);
  const x = (a) => m.l + (a / j.anos) * (W - m.l - m.r), y = (v) => H - m.b - (Math.min(v, tope * 1.2) / tope) * (H - m.t - m.b);
  const s = (n, a, t) => { const e = document.createElementNS('http://www.w3.org/2000/svg', n); for (const k in a) e.setAttribute(k, a[k]); if (t !== undefined) e.textContent = t; return e; };
  const via = (q) => b.map((p) => `${x(p.ano).toFixed(1)},${y(p[q]).toFixed(1)}`), id = `${svg.id}-f`;
  svg.replaceChildren(s('defs', {})); svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const grad = s('linearGradient', { id, x1: 0, x2: 1, y1: 0, y2: 0 }); grad.append(s('stop', { offset: 0, 'stop-color': 'var(--cian)', 'stop-opacity': 0.06 }), s('stop', { offset: 1, 'stop-color': 'var(--cian)', 'stop-opacity': 0.3 }));
  const clip = s('clipPath', { id: `${id}c` }); clip.append(s('rect', { x: m.l, y: m.t - 8, width: W - m.l - m.r, height: H - m.t - m.b + 8 })); svg.firstChild.append(grad, clip);
  for (let v = 0; v <= tope * 1.001; v += paso) svg.append(s('line', { x1: m.l, x2: W - m.r, y1: y(v), y2: y(v), stroke: 'var(--linea)', 'stroke-width': 1 }), s('text', { x: m.l - 8, y: y(v) + 5, 'text-anchor': 'end' }, corto(v)));
  const cada = [1, 2, 5, 10, 20].find((k) => j.anos / k <= W / 75) || 20, rot = (a) => (edad === null ? (a ? `${a} años` : 'Hoy') : a ? `${edad + a}` : `${edad} años`);
  for (let a = 0; a <= j.anos; a += cada) if (a === 0 || j.anos - a >= cada * 0.6 || a === j.anos) svg.append(s('line', { x1: x(a), x2: x(a), y1: m.t, y2: H - m.b, stroke: 'var(--linea)', 'stroke-width': 0.5 }), s('text', { x: x(a), y: H - 8, 'text-anchor': a ? (a === j.anos ? 'end' : 'middle') : 'start' }, rot(a)));
  if (j.anos % cada) svg.append(s('text', { x: W - m.r, y: H - 8, 'text-anchor': 'end' }, rot(j.anos)));
  const dentro = s('g', { 'clip-path': `url(#${id}c)`, fill: 'none', 'stroke-linejoin': 'round' });
  dentro.append(s('polygon', { points: [...via('p10'), ...via('p90').reverse()].join(' '), fill: `url(#${id})` }), ...j.caminos.map((c) => s('polyline', { points: c.map((v, a) => `${x(a).toFixed(1)},${y(v).toFixed(1)}`).join(' '), stroke: 'var(--cian)', 'stroke-width': 1, opacity: 0.24 })),
    s('polyline', { points: via('p50').join(' '), stroke: 'var(--cian)', 'stroke-width': 9, opacity: 0.2 }), s('polyline', { points: via('p50').join(' '), stroke: 'var(--luz)', 'stroke-width': 2.5 }));
  svg.append(dentro);
  if (j.meta) svg.append(s('line', { x1: m.l, x2: W - m.r, y1: y(j.meta), y2: y(j.meta), stroke: 'var(--sube)', 'stroke-width': 2, 'stroke-dasharray': '7 5' }), s('text', { x: m.l + 8, y: y(j.meta) - 8 }, `Tu meta, ${corto(j.meta)}`));
  svg.append(s('circle', { cx: x(j.anos), cy: y(j.final.p50), r: 5, fill: 'var(--luz)' }));
  const guia = s('line', { y1: m.t, y2: H - m.b, stroke: 'var(--ink)', visibility: 'hidden' }), punto = s('circle', { r: 5, fill: 'var(--luz)', stroke: 'var(--bg)', 'stroke-width': 2, visibility: 'hidden' }); svg.append(guia, punto);
  svg.onpointermove = (e) => {
    const caja = svg.getBoundingClientRect(), a = Math.min(j.anos, Math.max(0, Math.round(((e.clientX - caja.left - m.l) / (W - m.l - m.r)) * j.anos))), p = b[a], t = $('tip');
    guia.setAttribute('x1', x(a)); guia.setAttribute('x2', x(a)); punto.setAttribute('cx', x(a)); punto.setAttribute('cy', y(p.p50)); guia.setAttribute('visibility', 'visible'); punto.setAttribute('visibility', 'visible');
    t.textContent = `${edad === null ? `En ${a} años` : `A los ${edad + a} años`}\nBueno: ${dinero(p.p90)}\nMediano: ${dinero(p.p50)}\nMalo: ${dinero(p.p10)}`; t.hidden = false;
    t.style.left = `${Math.min(innerWidth - t.offsetWidth - 8, Math.max(8, e.clientX + 14))}px`; t.style.top = `${Math.max(8, e.clientY - t.offsetHeight - 12)}px`;
  };
  svg.onpointerleave = () => { $('tip').hidden = true; guia.setAttribute('visibility', 'hidden'); punto.setAttribute('visibility', 'hidden'); };
}
const lienzo = (id) => { const e = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); e.id = id; e.setAttribute('class', 'grafico'); e.setAttribute('role', 'img'); return e; };

/** Portada: tus futuros posibles o, sin ficha, un ejemplo calculado y rotulado como tal. */
function pintarFuturo() {
  const mio = C.jubilacion(perfil), propio = mio && (mio.capital > 0 || perfil.aporte > 0), aporte = 500, anos = 30;
  const j = propio ? mio : C.proyectar({ aporteMensual: aporte, anos, pesos: C.repartoReferencia(perfil) }), svg = lienzo('g-futuro');
  svg.setAttribute('aria-label', `Simulación a ${j.anos} años: mediana ${dinero(j.final.p50)}, entre ${dinero(j.final.p10)} y ${dinero(j.final.p90)}`);
  const d = (t, v, c) => h('div', {}, h('dt', {}, t), h('dd', { class: c }, v));
  $('c-futuro').replaceChildren(h('div', { class: 'lectura-futuro' }, h('p', {}, propio ? `Tu capital a los ${perfil.edad + j.anos}, en 2.000 futuros simulados` : `Ejemplo: ${dinero(aporte)} al mes durante ${anos} años, en 2.000 futuros simulados`),
    h('dl', {}, d('Mediano', dinero(j.final.p50), 'grande'), d('Si va mal', dinero(j.final.p10)), d('Si va bien', dinero(j.final.p90)), j.meta ? d('Llegas a tu meta', pct(j.exito * 100)) : d('Total aportado', dinero(j.aportado))), h('p', { class: 'nota' }, 'En dinero de hoy, con supuestos prudentes. Ningún resultado está garantizado.')), svg);
  grafico(svg, j, propio ? perfil.edad : null);
}

const signo = (t) => (/^\s*[▲+]/.test(t) ? 'sube' : /^\s*[▼−–-]\s*\d/.test(t) ? 'baja' : '');
const cambioDom = (t) => (t ? h('small', { class: signo(t) || null }, `${{ sube: '▲ ', baja: '▼ ' }[signo(t)] || ''}${t.replace(/^\s*[▲▼]\s*/, '')}`) : null);
/** Cinta de cotizaciones: solo datos encontrados en la web, con la fecha en que se buscaron. */
function pintarCinta() {
  const c = $('cinta');
  if (!mercado) { c.className = 'cinta quieta'; c.replaceChildren(h('span', {}, 'Aún no hay datos de mercado.'), h('a', { href: '#mercado' }, 'Traer los de hoy')); return; }
  const tira = (copia) => h('div', { class: 'tira', 'aria-hidden': copia }, mercado.datos.map((d) => h('span', {}, d.nombre, h('b', {}, d.valor), cambioDom(d.cambio))));
  c.className = 'cinta'; c.replaceChildren(h('a', { class: 'sello', href: '#mercado' }, new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(mercado.en))), h('div', { class: 'ventana', tabindex: 0 }, h('div', { class: 'carril' }, tira(), tira('true'))));
}

// ---------- Consultas ----------
const SIN_CLAUDE = 'Abre esta página en Claude con tu sesión iniciada para poder consultar.';
const SUGERENCIAS = () => (C.faltan(perfil).length > 3
  ? [['Quiero contarte mi situación para que me aconsejes', 'Tengo  años y vivo en . Gano  al mes y gasto . Tengo ahorrado  y debo . Me gustaría '], ['¿Por dónde empiezo a invertir si parto de cero?'], ['¿Qué dan hoy los depósitos, los monetarios y los bonos?'], ['¿Qué significa no tener todo en la misma cesta?']]
  : [['¿Cuál es la mejor decisión que puedo tomar este mes con mi dinero?'], ['¿Estoy demasiado concentrado? ¿Qué cambiarías de mi cartera?'], ['¿Qué oportunidades tienen sentido hoy para alguien como yo?'], ['¿Voy bien para jubilarme cuando quiero?'], ['¿Cómo puedo crear más riqueza en los próximos cinco años?']]);
function pintarInicio() {
  $('c-ideas').replaceChildren(...SUGERENCIAS().map(([t, plantilla]) => h('li', {}, h('button', { type: 'button', onclick: () => { if (plantilla) { const c = $('c-texto'); c.value = plantilla; crecer(); c.focus(); c.setSelectionRange(6, 6); } else preguntar(t); } }, t))));
}
const turnoDom = (t) => {
  if (t.role === 'user') return h('div', { class: 'yo' }, t.content);
  const el = h('div', { class: 'el' }, h('div', { class: 'md' }, md(t.content)));
  if (t.nota) el.append(h('p', { class: 'nota' }, t.nota));
  for (const x of t.propuestas || []) { const c = tarjetaPropuesta(x, () => { t.propuestas = t.propuestas.filter((y) => y !== x); guardarConsulta(); }); if (c) el.append(c); }
  const f = fuentesDom(t.fuentes); if (f) el.append(f);
  return el;
};
function pintarConsulta() {
  const hay = !!consulta?.turnos.length;
  $('c-inicio').hidden = hay; $('c-futuro').hidden = hay; $('c-nueva').hidden = !hay; $('c-titulo').textContent = hay ? consulta.titulo : '¿Qué quieres decidir?'; $('c-titulo').className = hay ? 'menor' : '';
  $('c-turnos').replaceChildren(...(consulta?.turnos || []).map(turnoDom));
  if (!hay) pintarInicio(); pintarHistorial();
}
function pintarHistorial() {
  const s = $('c-historial'); s.hidden = !consultas.length || (consultas.length === 1 && consultas[0].id === consulta?.id);
  s.replaceChildren(h('option', { value: '' }, 'Consultas anteriores'), ...consultas.map((c) => h('option', { value: c.id }, c.titulo))); s.value = '';
}
$('c-historial').onchange = (e) => { const c = consultas.find((x) => x.id === e.target.value); if (c && !corriendo) { consulta = c; pintarConsulta(); } else e.target.value = ''; };
$('c-nueva').onclick = () => { if (corriendo) return; consulta = null; pintarConsulta(); $('c-texto').focus(); };
function guardarConsulta() {
  if (!consulta) return;
  const c = consulta; c.actualizada = new Date().toISOString();
  consultas = [c, ...consultas.filter((x) => x.id !== c.id)]; pintarHistorial();
  if (!refs) return;
  let turnos = c.turnos.slice(-40); while (turnos.length > 2 && new Blob([JSON.stringify(turnos)]).size > 200000) turnos = turnos.slice(2);
  escribir(`c-${c.id}`, refs.consultas.doc(c.id), { titulo: c.titulo, creada: c.creada, actualizada: c.actualizada, turnos });
}
function crecer() { const t = $('c-texto'); t.style.height = 'auto'; t.style.height = `${Math.min(260, t.scrollHeight + 2)}px`; }
$('c-texto').oninput = crecer;
$('c-texto').onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && matchMedia('(pointer:fine)').matches) { e.preventDefault(); $('c-form').requestSubmit(); } };
$('c-form').onsubmit = (e) => { e.preventDefault(); const t = $('c-texto').value.trim(); if (t && !corriendo) { $('c-texto').value = ''; crecer(); preguntar(t); } };
$('c-parar').onclick = () => corriendo?.abort();

/** Botones, cronómetro y errores comunes a toda llamada a Claude. */
async function tarea({ boton, parar, estado }, fn) {
  if (!sample) { estado(SIN_CLAUDE, true); return null; }
  if (corriendo) { estado('Hay otra consulta en marcha. Espera a que termine o detenla.', true); return null; }
  const ctl = corriendo = new AbortController(), t0 = Date.now(); let txt = 'Pensando';
  const pinta = () => estado(`${txt}… ${Math.round((Date.now() - t0) / 1000)} s`); const reloj = setInterval(pinta, 1000);
  boton.disabled = true; parar.hidden = false; parar.onclick = () => ctl.abort(); pinta();
  try { return await fn(ctl.signal, (s) => { txt = s; pinta(); }); } finally { clearInterval(reloj); corriendo = null; boton.disabled = false; parar.hidden = true; }
}
const contextoMercado = () => (mercado && horas(mercado.en) < 72 ? { en: cuando(mercado.en), resumen: { titular: mercado.titular, datos: mercado.datos.map(({ nombre, valor, cambio, fecha }) => ({ nombre, valor, cambio, fecha })) } } : null);

async function preguntar(texto) {
  if (corriendo) { avisar('Hay otra consulta en marcha. Espera a que termine o detenla.'); $('c-texto').value = texto; return; }
  avisar(''); if (location.hash !== '#consultar') location.hash = 'consultar';
  consulta ||= { id: idNuevo(), titulo: texto.replace(/\s+/g, ' ').slice(0, 70), creada: new Date().toISOString(), turnos: [] };
  consulta.turnos.push({ role: 'user', content: texto.slice(0, 12000) }); pintarConsulta(); responder();
}
async function responder() {
  const c = consulta, cuerpo = h('div', { class: 'md' }), estado = h('p', { class: 'estado', role: 'status' }), el = h('div', { class: 'el' }, cuerpo, estado), fuentes = [], propuestas = [];
  $('c-turnos').append(el); el.previousElementSibling?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
  const turnos = c.turnos.map(({ role, content }) => ({ role, content }));
  let fin = null, error = null;
  try {
    fin = await tarea({ boton: $('c-enviar'), parar: $('c-parar'), estado: (t, malo) => { estado.textContent = t; if (malo) error = t; } }, (signal, onEstado) => A.consultar(sample, perfil, turnos, {
      signal, onEstado, mercado: contextoMercado(), a_fondo: $('c-fondo').checked, onFuentes: (f) => fuentes.push(...f), onPropuesta: (x) => propuestas.push(x), onText: ({ text }) => { cuerpo.replaceChildren(md(text)); onEstado('Escribiendo'); },
    }));
  } catch (e) { error = e?.code === 'cancelled' ? 'Detenido.' : A.mensajeError(e); if (e?.text) fin = { text: e.text }; }
  const nota = error || (fin?.truncated ? 'La respuesta se ha cortado por longitud. Pídeme que siga.' : fin && fin.busca === false ? 'Sin búsqueda web en esta vista: la respuesta no usa datos de hoy.' : null);
  if (!fin) {                                         // sin texto: se puede reintentar sin repetir la pregunta
    el.replaceChildren(h('p', {}, nota || 'No ha llegado respuesta.'), h('button', { type: 'button', style: 'justify-self:start', onclick: () => { if (corriendo) return; el.remove(); responder(); } }, 'Reintentar')); return;
  }
  const t = { role: 'assistant', content: fin.text, en: new Date().toISOString(), fuentes: [...new Map(fuentes.map((f) => [f.url, { url: f.url, title: String(f.title || '').slice(0, 160) }])).values()].slice(0, 12), propuestas, nota };
  c.turnos.push(t); el.replaceWith(turnoDom(t)); if (consulta === c) guardarConsulta();
}

// ---------- Estrategia ----------
function pintarEstrategia() {
  $('e-texto').replaceChildren(...(estrategia ? [md(estrategia.texto), fuentesDom(estrategia.fuentes)].filter(Boolean) : []));
  $('e-copiar').hidden = !estrategia; $('e-crear').textContent = estrategia ? 'Rehacer mi estrategia' : 'Preparar mi estrategia';
  if (estrategia) $('e-estado').textContent = `Escrita el ${cuando(estrategia.en)}.${estrategia.parcial ? ' Quedó incompleta.' : ''}${horas(estrategia.en) > 24 * 90 ? ' Tiene más de tres meses: conviene rehacerla.' : ''}`;
}
$('e-copiar').onclick = async () => { try { await navigator.clipboard.writeText(estrategia.texto); $('e-copiar').textContent = 'Copiado'; } catch { $('e-copiar').textContent = 'No se pudo copiar'; } setTimeout(() => { $('e-copiar').textContent = 'Copiar'; }, 1800); };
$('e-crear').onclick = async () => {
  const f = C.faltan(perfil).filter((x) => ['edad', 'ingresos', 'gastos', 'país de residencia fiscal'].includes(x)), estado = (t) => { $('e-estado').textContent = t; };
  if (f.length) { $('e-estado').replaceChildren(`Antes necesito: ${f.join(', ')}. `, h('a', { href: '#situacion' }, 'Completar mi situación')); return; }
  const fuentes = [], previa = estrategia;
  try {
    const r = await tarea({ boton: $('e-crear'), parar: $('e-parar'), estado }, (signal, onEstado) => A.consultar(sample, perfil, [{ role: 'user', content: A.PEDIR_ESTRATEGIA }], { signal, onEstado, a_fondo: true, mercado: contextoMercado(), onFuentes: (x) => fuentes.push(...x), onText: ({ text }) => { $('e-texto').replaceChildren(md(text)); onEstado('Escribiendo'); } }));
    if (!r) return;
    estrategia = { texto: r.text, en: new Date().toISOString(), parcial: !!r.truncated, fuentes: fuentes.map((x) => ({ url: x.url, title: String(x.title || '').slice(0, 160) })).slice(0, 16) };
    pintarEstrategia(); if (refs) escribir('estrategia', refs.estrategia, estrategia);
  } catch (e) { estrategia = previa; pintarEstrategia(); estado(e?.code === 'cancelled' ? 'Detenido.' : A.mensajeError(e)); }
};

// ---------- Mercado ----------
function pintarMercado() {
  pintarCinta();
  if (!mercado) { $('m-titular').textContent = 'Mercado hoy'; $('m-datos').replaceChildren(); $('m-estado').textContent = 'Busca en la web los últimos datos de bolsa, tipos, inflación, oro y divisas, cada uno con su fecha y su fuente. Suele tardar uno o dos minutos.'; return; }
  const grupos = Map.groupBy ? Map.groupBy(mercado.datos, (d) => d.grupo || 'Otros') : mercado.datos.reduce((m, d) => m.set(d.grupo || 'Otros', [...(m.get(d.grupo || 'Otros') || []), d]), new Map());
  $('m-titular').textContent = mercado.titular || 'Mercado hoy';
  $('m-estado').textContent = `Datos buscados el ${cuando(mercado.en)}.${horas(mercado.en) > 24 ? ' Tienen más de un día: actualízalos antes de decidir.' : ''} Son los últimos publicados en la web, no cotizaciones al segundo.`;
  $('m-datos').replaceChildren(h('div', { class: 'grupos' }, [...grupos].map(([g, ds]) => h('div', {}, h('h3', {}, g), ds.map((d) => h('div', { class: 'dato' }, h('span', {}, d.nombre), h('b', {}, d.valor), h('small', {}, `${d.fecha}${d.fecha && d.fuente ? '. ' : ''}`, d.url ? h('a', { href: d.url, target: '_blank', rel: 'noopener' }, d.fuente || 'Fuente') : d.fuente), cambioDom(d.cambio) || h('small')))))),
    h('div', { class: 'lectura' }, mercado.lectura.length ? h('div', {}, h('h3', {}, 'Qué significa para ti a largo plazo'), h('ul', {}, mercado.lectura.map((x) => h('li', {}, x)))) : null, mercado.vigilar.length ? h('div', {}, h('h3', {}, 'Qué vigilar'), h('ul', {}, mercado.vigilar.map((v) => h('li', {}, h('strong', {}, v.fecha), ` ${v.que}`)))) : null));
}
$('m-pedir').onclick = async () => {
  const estado = (t) => { $('m-estado').textContent = t; };
  try {
    const x = await tarea({ boton: $('m-pedir'), parar: $('m-parar'), estado }, async (signal, on) => { await exigeBusqueda(); on('Buscando los últimos datos en la web'); return A.pedirMercado(sample, signal); });
    if (x) { mercado = { ...x, en: new Date().toISOString() }; pintarMercado(); if (refs) escribir('mercado', refs.mercado, mercado); }
  } catch (e) { pintarMercado(); estado(e?.code === 'cancelled' ? 'Detenido.' : A.mensajeError(e)); }
};
const exigeBusqueda = async () => { if (!(await sample.limits().catch(() => null))?.webSearch) throw { code: 'web_search_unavailable' }; };
const NIVEL = ['', 'muy bajo', 'bajo', 'medio', 'alto', 'muy alto'];
function pintarIdeas() {
  if (!ideas) return;
  $('i-estado').textContent = `Buscadas el ${cuando(ideas.en)}. ${ideas.contexto}`;
  $('i-lista').replaceChildren(...ideas.ideas.map((i) => h('article', { class: 'idea' }, h('div', {}, h('h4', {}, i.nombre), h('p', { class: 'nota' }, [i.tipo, i.papel, i.horizonte, `riesgo ${NIVEL[i.riesgo]}`].filter(Boolean).join(', '))), h('p', {}, i.tesis),
    h('div', { class: 'cols' }, i.datos.length ? h('div', {}, h('h5', {}, 'Datos'), h('ul', {}, i.datos.map((d) => h('li', {}, d)))) : null, i.riesgos.length ? h('div', {}, h('h5', {}, 'Riesgos'), h('ul', {}, i.riesgos.map((d) => h('li', {}, d)))) : null, i.invalida ? h('div', {}, h('h5', {}, 'Qué la invalidaría'), h('p', {}, i.invalida)) : null),
    fuentesDom(i.fuentes.map((f) => ({ url: f.url, title: f.nombre }))), h('button', { type: 'button', onclick: () => { if (!corriendo) consulta = null; preguntar(`¿Encaja conmigo esta idea? ${i.nombre} (${i.tipo}). Argumento que he leído: ${i.tesis} Compruébalo con datos actuales y dime si es buena oportunidad en mi caso.`); } }, '¿Encaja conmigo?'))));
}
$('i-form').onsubmit = async (ev) => {
  ev.preventDefault(); const estado = (t) => { $('i-estado').textContent = t; }, foco = $('i-foco').value;
  try {
    const x = await tarea({ boton: $('i-pedir'), parar: $('i-parar'), estado }, async (signal, on) => { await exigeBusqueda(); on('Buscando y contrastando ideas en la web'); return A.pedirIdeas(sample, foco, signal); });
    if (x) { ideas = { ...x, en: new Date().toISOString() }; pintarIdeas(); if (refs) escribir('ideas', refs.ideas, ideas); }
  } catch (e) { pintarIdeas(); estado(e?.code === 'cancelled' ? 'Detenido.' : A.mensajeError(e)); }
};

// ---------- Navegación y arranque ----------
const VISTAS = ['consultar', 'situacion', 'plan', 'mercado'];
let anterior = null;
function navegar() {
  const v = VISTAS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'consultar';
  for (const x of VISTAS) $(`v-${x}`).hidden = x !== v;
  document.querySelectorAll('.barra nav a').forEach((a) => (a.hash === `#${v}` ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  if (anterior && anterior !== v) scrollTo(0, 0); anterior = v; if (v === 'consultar' && !consulta) pintarInicio();
}
addEventListener('hashchange', navegar);

async function datos() {
  const [db, user] = await Promise.all([capaz('db'), capaz('user')]), id = db && user ? await user.id().catch(() => null) : null;
  if (!id) { listo = true; $('s-campos').disabled = false; $('s-guardado').textContent = 'En esta vista tus cambios no se guardan.'; avisar('No tengo acceso a tu espacio privado: puedes usar la página, pero nada se guardará al cerrar.'); return; }
  const base = `data/users/${id}`;
  refs = { perfil: db.doc(`${base}/perfil`), mercado: db.doc(`${base}/mercado`), ideas: db.doc(`${base}/ideas`), estrategia: db.doc(`${base}/estrategia`), consultas: db.collection(`${base}/lists/consultas`) };
  const tarde = setTimeout(() => avisar('Tus datos guardados tardan en llegar. Sigo intentándolo.'), 10000);
  const perdido = () => { clearTimeout(tarde); refs = null; listo = true; $('s-campos').disabled = false; avisar('He perdido la conexión con tus datos guardados. Recarga la página antes de hacer cambios.'); };
  refs.perfil.onSnapshot((s) => {
    if (s.metadata.fromCache && !s.exists) return;
    const primera = !listo;
    if (!s.metadata.fromCache) { clearTimeout(tarde); if (primera) { listo = true; $('s-campos').disabled = false; avisar(''); if (!s.exists) $('s-guardado').textContent = 'Los cambios se guardan solos.'; } }
    if (sucio || guardando || s.metadata.hasPendingWrites) return;
    const editando = $('s-form').contains(document.activeElement);
    if (s.exists && (primera || !editando)) { const n = C.normalizar(s.data()); if (primera || JSON.stringify(n) !== JSON.stringify(perfil)) { perfil = n; pintarFicha(); pintarResumen(); if (!consulta) pintarInicio(); } }
  }, perdido);
  const leer = (ref, fn) => ref.onSnapshot((s) => { if (s.exists && !s.metadata.hasPendingWrites && !corriendo) fn(s.data()); }, () => {});
  leer(refs.mercado, (d) => { mercado = d; pintarMercado(); }); leer(refs.ideas, (d) => { ideas = d; pintarIdeas(); }); leer(refs.estrategia, (d) => { estrategia = d; pintarEstrategia(); });
  refs.consultas.orderBy('actualizada', 'desc').limit(30).get().then((q) => { const vistas = new Set(consultas.map((c) => c.id)); consultas = [...consultas, ...q.docs.filter((d) => !vistas.has(d.id)).map((d) => ({ id: d.id, ...structuredClone(d.data()) }))]; pintarHistorial(); }).catch(() => {});
}

pintarFicha(); pintarResumen(); pintarMercado(); pintarConsulta(); navegar();
const hot = globalThis.claude?.hot;
hot?.snapshot?.(() => ({ texto: $('c-texto').value, relato: $('s-relato').value }));
hot?.ready?.((d) => { if (d?.texto && !$('c-texto').value) { $('c-texto').value = d.texto; crecer(); } if (d?.relato && !$('s-relato').value) $('s-relato').value = d.relato; });
capaz('sample').then((s) => { sample = s; if (!s) avisar(SIN_CLAUDE); });
datos();
