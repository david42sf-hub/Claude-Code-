// Dibujo de velas de 1 minuto con EMAs, VWAP, volumen y delta.
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
let serie = 0;
/** Separa etiquetas verticales para que no se pisen. */
export function separar(xs, alto, arriba, abajo) {
  const s = [...xs].sort((a, b) => a.y - b.y);
  s.forEach((x, i) => { x.ty = Math.max(x.y, i ? s[i - 1].ty + alto : arriba); });
  for (let i = s.length - 1, lim = abajo; i >= 0; i--) { s[i].ty = Math.min(s[i].ty, lim); lim = s[i].ty - alto; }
  return s;
}
export function grafica(svg, g, { extra = [], op = null, numeros = null, alto = 430 } = {}) {
  const W = svg.clientWidth || 640; if (W < 60) return;
  const rc = 'rc' + ++serie, rango = g.H !== undefined;
  const todas = [...g.v, ...extra], cupo = Math.max(g.v.length + 3, Math.min(todas.length, 64)), ini = Math.max(0, todas.length - cupo), n0 = Math.max(ini, W < 500 && !extra.length ? 10 : 0);
  const v = todas.slice(n0), huecos = Math.max(v.length, cupo - n0), der = 86, aw = (W - der) / huecos, hP = alto - 118, X = (i) => (i - n0) * aw + aw / 2;
  const ind = g.ind, nG = g.v.length, linea = (a) => a.slice(n0).map((y, i) => [X(i + n0), y]);
  const ps = v.flatMap((k) => [k.h, k.l]); if (op) ps.push(op.tp, op.sl);
  let hi = Math.max(...ps), lo = Math.min(...ps); const lej = hi - lo;
  for (const p of [ind.vwap[nG - 1], ...Object.values(g.niveles)]) if (p < hi + lej * 0.5 && p > lo - lej * 0.5) { hi = Math.max(hi, p); lo = Math.min(lo, p); }
  const m = (hi - lo) * (numeros ? 0.15 : 0.09); hi += m; lo -= m; const Y = (p) => ((hi - p) / (hi - lo)) * hP;
  const camino = (pts, cls, w, dash = '') => `<path d="${pts.map(([x, p], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${Y(p).toFixed(1)}`).join('')}" fill="none" stroke="var(--${cls})" stroke-width="${w}" ${dash && `stroke-dasharray="${dash}"`} clip-path="url(#${rc})"/>`;
  let s = `<clipPath id="${rc}"><rect width="${W}" height="${hP}"/></clipPath>`;
  const xr = X(Math.max(g.pre, n0)) - aw / 2, xf = W - der;
  if (rango) s += `<rect x="${xr}" y="${Y(g.H)}" width="${xf - xr}" height="${Y(g.L) - Y(g.H)}" fill="var(--ink)" opacity=".07"/>`;
  if (rango) s += [g.H, g.L].map((p) => `<path d="M${xr} ${Y(p)}H${xf}" stroke="var(--ink)" stroke-width="1.5"/>`).join('');
  if (rango) s += `<path d="M${xr} 0V${alto - 20}" stroke="var(--sub)" stroke-dasharray="2 4"/><text class="m" x="${xr + 5}" y="${alto - 5}">9:30</text>`;
  if (g.finRango > g.pre + 1) { const x = X(g.finRango) - aw / 2; s += `<path d="M${x} 0V${alto - 20}" stroke="var(--sub)" stroke-dasharray="2 4"/><text class="m" x="${x + 5}" y="${alto - 5}">9:45</text>`; }
  s += camino(linea(ind.vwap.map((y, i) => y + ind.sd[i])), 'vwap', 1, '2 5') + camino(linea(ind.vwap.map((y, i) => y - ind.sd[i])), 'vwap', 1, '2 5');
  s += camino(linea(ind.ema21), 'e21', 2) + camino(linea(ind.ema14), 'e14', 2) + camino(linea(ind.ema9), 'e9', 2) + camino(linea(ind.vwap), 'vwap', 3);
  const mv = Math.max(...v.map((k) => k.v)), md = Math.max(...v.map((k) => Math.abs(k.d))), yv = hP + 44, yd = hP + 74, cw = Math.max(2, aw * 0.66);
  v.forEach((k, j) => {
    const x = X(j + n0), c = k.c >= k.o ? 'var(--sube)' : 'var(--baja)', a = Math.min(Y(k.o), Y(k.c));
    s += `<path d="M${x} ${Y(k.h)}V${Y(k.l)}" stroke="${c}" stroke-width="1.3"/><rect x="${x - cw / 2}" y="${a}" width="${cw}" height="${Math.max(1.5, Math.abs(Y(k.o) - Y(k.c)))}" fill="${c}"/>`;
    const hv = (k.v / mv) * 36, hd = (Math.abs(k.d) / md) * 20;
    s += `<rect x="${x - cw / 2}" y="${yv - hv}" width="${cw}" height="${hv}" fill="var(--sub)" opacity=".55"/><rect x="${x - cw / 2}" y="${k.d >= 0 ? yd - hd : yd}" width="${cw}" height="${hd}" fill="${k.d >= 0 ? 'var(--sube)' : 'var(--baja)'}"/>`;
    if (k.big) s += `<circle cx="${x}" cy="${Y(k.big === 'h' ? k.h : k.l)}" r="8" fill="var(--v-espera)" fill-opacity=".75" stroke="var(--ink)"/>`;
  });
  s += `<text class="m" x="${W - der + 8}" y="${yv - 8}">Volumen</text><text class="m" x="${W - der + 8}" y="${yd + 5}">Delta</text>`;
  if (numeros) g.marcas.forEach((i, j) => {
    if (i < n0) return; const k = g.v[i], x = X(i) + (g.marcas[j + 1] === i + 1 && !g.abajo ? -9 : g.marcas[j - 1] === i - 1 && !g.abajo ? 9 : 0), arr = g.abajo?.[j] ? g.espejo : !g.espejo, y = arr ? Math.max(13, Y(k.h) - 23) : Math.min(hP - 13, Y(k.l) + 23);
    s += `<circle cx="${x}" cy="${y}" r="11" fill="var(--ink)"/><text x="${x}" y="${y + 4.5}" text-anchor="middle" style="fill:var(--bg);font-weight:700">${numeros[j] ?? ''}</text>`;
  });
  const et = [...(rango ? [{ p: g.H, n: 'High' }, { p: g.L, n: 'Low' }] : []), { p: ind.vwap[nG - 1], n: 'VWAP', c: 'vwap' }, { p: ind.ema9[nG - 1], n: 'EMA 9', c: 'e9' }, { p: ind.ema14[nG - 1], n: 'EMA 14', c: 'e14' }, { p: ind.ema21[nG - 1], n: 'EMA 21', c: 'e21' }];
  for (const [k, p] of Object.entries(g.niveles)) { et.push({ p, n: k === 'lonH' ? 'Londres high' : 'Londres low' }); s += `<path d="M0 ${Y(p)}H${xf}" stroke="var(--ink)" stroke-dasharray="7 5"/>`; }
  const big = v.findIndex((k) => k.big); if (big >= 0) { const k = v[big]; et.push({ p: k.big === 'h' ? k.h : k.l, n: 'Big trade' }); }
  if (op) for (const [p, n, c] of [[op.tp, 'TP', 'sube'], [op.sl, 'SL', 'baja'], [op.e, 'Entrada', 'ink']]) { et.push({ p, n, c }); s += `<path d="M${X(nG - 1)} ${Y(p)}H${xf}" stroke="var(--${c})" stroke-width="2"/>`; }
  const w = ind.vwap[nG - 1], dw = Math.round(w - g.v[nG - 1].c); if (w > hi || w < lo) et.push({ p: w > hi ? hi : lo, n: `VWAP ${w > hi ? '↑' : '↓'} ${Math.abs(dw)}`, c: 'vwap' });
  s += separar(et.filter((x) => x.p <= hi && x.p >= lo).map((x) => ({ ...x, y: Y(x.p) + 4 })), 15, 11, hP).map((x) => `<text x="${xf + 7}" y="${x.ty}" ${x.c ? `style="fill:var(--${x.c});font-weight:600"` : ''}>${esc(x.n)}</text>`).join('');
  svg.setAttribute('height', alto); svg.style.height = alto + 'px'; svg.setAttribute('viewBox', `0 0 ${W} ${alto}`); svg.innerHTML = s;
}
