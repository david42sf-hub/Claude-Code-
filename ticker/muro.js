// Muro LED curvo en canvas: varias filas de cotizaciones giran por el interior de un cilindro y se acercan en los bordes.
// Cada cotización se dibuja una vez en su propio lienzo; en cada fotograma se compone una banda plana y se curva por columnas.

const COL = { fondo: '#040e12', panel: '#071a20', tinta: '#eefaf9', apagado: '#7fa3a8', cian: '#8fe6ff', sube: '#43dc9c', baja: '#ff7d70', igual: '#a9c2c5' };
const FUENTE = '"Saira", "Instrument Sans", system-ui, sans-serif';

export class Muro {
  constructor(lienzo, { alElegir, alApuntar } = {}) {
    Object.assign(this, { lienzo, alElegir, alApuntar, ctx: lienzo.getContext('2d', { alpha: false }), banda: document.createElement('canvas'), filas: [], fichas: new Map(), flash: new Map(), velocidad: 4, pausa: false, rango: true, sobre: false, visible: true, sucio: true, zonas: [] });
    this.bctx = this.banda.getContext('2d', { alpha: false });
    new ResizeObserver(() => this.medir()).observe(lienzo);
    new IntersectionObserver((e) => { this.visible = e[0].isIntersecting; this.pide(); }).observe(lienzo);
    document.addEventListener('visibilitychange', () => this.pide());
    this.eventos(); this.medir();
  }
  /** filas: [{titulo, items:[{id, s, precio, cambio, dir, pos}]}]; pos = 0..1 dentro del rango del día, o null. */
  poner(filas) {
    const antes = new Map(this.filas.map((f, i) => [`${i}${f.titulo}`, f.off]));
    this.filas = filas.map((f, i) => ({ ...f, off: antes.get(`${i}${f.titulo}`) ?? i * 137, sentido: i % 2 ? -1 : 1 }));
    this.fichas.clear(); this.zonas = []; this.medir();
  }
  actualizar(item) {
    for (const f of this.filas) { const i = f.items.findIndex((x) => x.id === item.id); if (i >= 0) f.items[i] = item; }
    this.fichas.delete(item.id); this.flash.set(item.id, performance.now()); this.pide();
  }
  medir() {
    const W = this.lienzo.clientWidth, H = this.lienzo.clientHeight; if (W < 40 || H < 40) return;
    const dpr = Math.min(devicePixelRatio || 1, 2), k = W < 640 ? 1.32 : 1.62, n = Math.max(1, this.filas.length);
    this.lienzo.width = Math.round(W * dpr); this.lienzo.height = Math.round(H * dpr);
    // Cilindro de radio R visto desde R/2 por detrás del centro: escala 1 en el centro y k en los bordes.
    const fMax = Math.acos(1.5 / k - 0.5), R = (W / 2) * (Math.cos(fMax) + 0.5) / (1.5 * Math.sin(fMax));
    this.W = W; this.H = H; this.dpr = dpr; this.k = k; this.R = R; this.arco = 2 * R * fMax; this.altoFila = Math.min(96, (H * 0.97) / k / n);
    this.ss = dpr * 1.25;
    this.banda.width = Math.ceil(this.arco * this.ss); this.banda.height = Math.ceil(this.altoFila * n * this.ss);
    const paso = this.paso || 2; this.cols = [];
    for (let x = 0; x < W; x += paso) {
      let a = -fMax, b = fMax; const X = x + paso / 2 - W / 2;
      for (let i = 0; i < 22; i++) { const m = (a + b) / 2; (1.5 * R * Math.sin(m)) / (Math.cos(m) + 0.5) < X ? (a = m) : (b = m); }
      this.cols.push({ x, s: R * a + this.arco / 2, k: 1.5 / (Math.cos(a) + 0.5) });
    }
    this.cols.forEach((c, i) => { c.w = Math.max(0.5, (this.cols[i + 1]?.s ?? this.arco) - c.s); }); this.paso = paso;
    // Trama LED: rejilla fija sobre la que pasa el texto.
    const q = Math.max(3, Math.round(3 * this.ss)), t = document.createElement('canvas'); t.width = t.height = q; const c = t.getContext('2d');
    c.fillStyle = 'rgba(2,10,13,.5)'; c.fillRect(0, 0, q, Math.max(1, q * 0.24)); c.fillRect(0, 0, Math.max(1, q * 0.24), q); this.trama = this.bctx.createPattern(t, 'repeat');
    this.fichas.clear(); this.pintar(performance.now()); this.pide();   // pinta ya: cambiar el tamaño vacía el lienzo
  }
  ficha(it) {
    let f = this.fichas.get(it.id); if (f) return f;
    const h = this.altoFila, ss = this.ss, c = document.createElement('canvas'), x = c.getContext('2d'), px = h * (it.cabecera ? 0.36 : 0.44), pad = h * 0.36;
    const fuente = (w, p) => `${w} ${(p * ss).toFixed(1)}px ${FUENTE}`, ancho = (t, w, p) => { x.font = fuente(w, p); return x.measureText(t).width / ss; };
    if (it.cabecera) {
      const w = ancho(it.s, 600, px) + pad * 1.5; c.width = Math.ceil((w + pad) * ss); c.height = Math.ceil(h * ss);
      x.fillStyle = COL.cian; const y = h * 0.19 * ss, a = h * 0.62 * ss, l = w * ss; x.beginPath(); x.moveTo(0, y); x.lineTo(l - a * 0.3, y); x.lineTo(l, y + a / 2); x.lineTo(l - a * 0.3, y + a); x.lineTo(0, y + a); x.fill();
      x.fillStyle = '#04161b'; x.font = fuente(600, px); x.textBaseline = 'middle'; x.fillText(it.s, pad * 0.6 * ss, h * 0.515 * ss);
    } else {
      const a1 = ancho(it.s, 700, px), a2 = ancho(it.precio, 500, px), a3 = ancho(it.cambio, 600, px * 0.8), g = h * 0.2, w = a1 + a2 + a3 + g * 2, barra = this.rango && it.pos !== null, col = COL[it.dir];
      c.width = Math.ceil((w + pad * 2) * ss); c.height = Math.ceil(h * ss); const y = h * (barra ? 0.44 : 0.52) * ss; x.textBaseline = 'middle';
      x.fillStyle = COL.tinta; x.font = fuente(700, px); x.fillText(it.s, pad * ss, y);
      x.fillStyle = '#c3e9f2'; x.font = fuente(500, px); x.fillText(it.precio, (pad + a1 + g) * ss, y);
      x.fillStyle = col; x.font = fuente(600, px * 0.8); x.fillText(it.cambio, (pad + a1 + a2 + g * 2) * ss, y);
      if (barra) { const by = h * 0.78 * ss, bh = Math.max(2, h * 0.045 * ss), l = w * ss; x.fillStyle = '#21505b'; x.fillRect(pad * ss, by, l, bh); x.fillStyle = col; x.fillRect(pad * ss + Math.max(0, Math.min(1, it.pos)) * (l - h * 0.14 * ss), by - bh, h * 0.14 * ss, bh * 3); }
    }
    f = { c, w: c.width / ss }; this.fichas.set(it.id, f); return f;
  }
  componer(ahora) {
    const x = this.bctx, ss = this.ss, h = this.altoFila; this.zonas = [];
    this.filas.forEach((fila, i) => {
      const y = i * h, items = [{ id: `#${i}${fila.titulo}`, s: fila.titulo, cabecera: true }, ...fila.items];
      x.fillStyle = i % 2 ? COL.fondo : COL.panel; x.fillRect(0, y * ss, this.banda.width, Math.ceil(h * ss));
      const anchos = items.map((it) => this.ficha(it).w), P = anchos.reduce((a, b) => a + b, 0); if (!P) return;
      fila.off = ((fila.off % P) + P) % P;
      let s = -fila.off;
      for (let j = 0; s < this.arco; j = (j + 1) % items.length) {
        const it = items[j], w = anchos[j];
        if (s + w > 0) {
          const t = this.flash.get(it.id);
          if (t !== undefined) { const v = 1 - (ahora - t) / 1100; if (v <= 0) this.flash.delete(it.id); else { x.globalAlpha = v * 0.55; x.fillStyle = COL[it.dir] || COL.cian; x.fillRect(s * ss, (y + h * 0.06) * ss, w * ss, h * 0.88 * ss); x.globalAlpha = 1; } }
          x.drawImage(this.ficha(it).c, Math.round(s * ss), Math.round(y * ss)); if (!it.cabecera) this.zonas.push({ id: it.id, a: s, b: s + w, fila: i });
        }
        s += w;
      }
    });
    x.fillStyle = this.trama; x.fillRect(0, 0, this.banda.width, this.banda.height);
  }
  pintar(ahora) {
    const { ctx: x, dpr, W, H, ss, banda: b } = this, medio = H / 2, alto = this.altoFila * Math.max(1, this.filas.length);
    this.componer(ahora);
    x.setTransform(dpr, 0, 0, dpr, 0, 0); x.fillStyle = '#030b0e'; x.fillRect(0, 0, W, H);
    // Reflejos en suelo y techo: la última y la primera fila, invertidas.
    const fr = b.height / Math.max(1, this.filas.length); x.globalAlpha = 0.2; x.save(); x.scale(1, -1);
    for (const c of this.cols) if (c.k < this.k * 0.985) { const y = medio + (alto / 2) * c.k, g = this.altoFila * c.k; x.drawImage(b, c.s * ss, b.height - fr, c.w * ss, fr, c.x, -(y + g), this.paso, g); x.drawImage(b, c.s * ss, 0, c.w * ss, fr, c.x, -(H - y), this.paso, g); }
    x.restore(); x.globalAlpha = 1;
    for (const c of this.cols) x.drawImage(b, c.s * ss, 0, c.w * ss, b.height, c.x, medio - (alto / 2) * c.k, this.paso + 0.6, alto * c.k);
    // Luz: velo en los reflejos y sombra en los laterales.
    let g = x.createLinearGradient(0, 0, 0, H); const v = 'rgba(3,11,14,'; g.addColorStop(0, `${v}.95)`); g.addColorStop(0.2, `${v}0)`); g.addColorStop(0.8, `${v}0)`); g.addColorStop(1, `${v}.95)`);
    x.globalCompositeOperation = 'source-over'; x.save(); x.beginPath(); x.rect(0, 0, W, H);
    this.cols.forEach((c, i) => (i ? x.lineTo(c.x, medio - (alto / 2) * c.k) : x.moveTo(c.x, medio - (alto / 2) * c.k))); [...this.cols].reverse().forEach((c) => x.lineTo(c.x, medio + (alto / 2) * c.k)); x.closePath(); x.clip('evenodd'); x.fillStyle = g; x.fillRect(0, 0, W, H); x.restore();
    g = x.createLinearGradient(0, 0, W, 0); g.addColorStop(0, `${v}.72)`); g.addColorStop(0.16, `${v}0)`); g.addColorStop(0.84, `${v}0)`); g.addColorStop(1, `${v}.72)`); x.fillStyle = g; x.fillRect(0, 0, W, H);
  }
  pide() { this.sucio = true; if (!this.rafId) { this.previo = 0; this.rafId = requestAnimationFrame((t) => this.cuadro(t)); } }
  cuadro(t) {
    this.rafId = 0; if (!this.visible || document.hidden || !this.cols) return;
    const dt = this.previo ? Math.min(0.05, (t - this.previo) / 1000) : 0; this.previo = t;
    // Equipo lento: columnas más anchas, menos trabajo por fotograma.
    if (dt) { this.media = (this.media ?? 0.016) * 0.95 + dt * 0.05; if (this.media > 0.03 && this.paso < 5 && (this.cuantos = (this.cuantos || 0) + 1) > 45) { this.paso++; this.media = 0.016; this.cuantos = 0; this.medir(); } }
    const mueve = !this.pausa && this.velocidad > 0 && !this.arrastra && this.filas.length;
    if (mueve) { const v = this.velocidad * 17 * (this.sobre ? 0.12 : 1); this.filas.forEach((f, i) => { f.off += f.sentido * v * (1 + (i % 3) * 0.16) * dt; }); }
    if (mueve || this.sucio || this.flash.size) { this.sucio = false; this.pintar(performance.now()); }
    if (mueve || this.flash.size || this.arrastra) this.rafId = requestAnimationFrame((n) => this.cuadro(n));
  }
  /** Cotización bajo un punto del lienzo. */
  en(e) {
    const r = this.lienzo.getBoundingClientRect(), c = this.cols?.[Math.floor((e.clientX - r.left) / this.paso)]; if (!c) return null;
    const y = ((e.clientY - r.top - this.H / 2) / c.k + (this.altoFila * this.filas.length) / 2) / this.altoFila, fila = Math.floor(y);
    return this.zonas.find((z) => z.fila === fila && c.s >= z.a && c.s < z.b)?.id ?? null;
  }
  eventos() {
    const l = this.lienzo; let x0 = 0, movido = 0;
    l.addEventListener('pointerdown', (e) => { this.arrastra = true; x0 = e.clientX; movido = 0; this.pide(); });
    l.addEventListener('pointermove', (e) => {
      if (this.arrastra) { const d = e.clientX - x0; x0 = e.clientX; movido += Math.abs(d); this.filas.forEach((f) => { f.off -= d; }); if (movido > 6) try { l.setPointerCapture(e.pointerId); } catch {} this.sucio = true; return; }
      if (e.pointerType === 'mouse') { this.sobre = true; const id = this.en(e); l.style.cursor = id ? 'pointer' : 'grab'; }
    });
    const suelta = (e, elige) => { if (!this.arrastra) return; this.arrastra = false; this.pide(); if (elige && movido <= 6) { const id = this.en(e); if (id) this.alElegir?.(id); } };
    l.addEventListener('pointerup', (e) => suelta(e, true)); l.addEventListener('pointercancel', (e) => suelta(e, false)); l.addEventListener('pointerleave', () => { this.sobre = false; });
    l.addEventListener('keydown', (e) => { const d = { ArrowLeft: -90, ArrowRight: 90 }[e.key]; if (d) { e.preventDefault(); this.filas.forEach((f) => { f.off += d; }); this.pide(); } });
  }
}
