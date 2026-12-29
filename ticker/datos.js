// Catálogo, lectura de precios y cálculos del ticker. Sin DOM: se prueba con node --test.
// Identificadores: instrumento de Crypto.com (NVDAUSDPERP, BTCUSD), FX:EURUSD, FRED:SP500, WEB:ES.

export const CLASES = { acciones: 'Acciones', etf: 'ETF', futuros: 'Futuros', cripto: 'Cripto', divisas: 'Divisas', indices: 'Índices', bonos: 'Bonos' };

// clase | sector | origen | SÍMBOLO Nombre; ...   origen: perp = perpetuo de Crypto.com, spot = cripto al contado
const TEXTO = `
acciones|Grandes tecnológicas|perp|AAPL Apple;MSFT Microsoft;GOOGL Alphabet;AMZN Amazon;META Meta;TSLA Tesla;NFLX Netflix;ORCL Oracle;IBM IBM;CSCO Cisco
acciones|Semiconductores|perp|NVDA Nvidia;AMD AMD;AVGO Broadcom;TSM TSMC;MU Micron;INTC Intel;QCOM Qualcomm;ARM Arm;ASML ASML;AMAT Applied Materials;LRCX Lam Research;KLAC KLA;MRVL Marvell;TXN Texas Instruments;ALAB Astera Labs;CRDO Credo;COHR Coherent;LITE Lumentum;TER Teradyne;TSEM Tower;AXTI AXT;AAOI Applied Optoelectronics;SNDK Sandisk;WDC Western Digital
acciones|Software y ciberseguridad|perp|PLTR Palantir;CRM Salesforce;ADBE Adobe;NOW ServiceNow;SNOW Snowflake;PANW Palo Alto Networks;CRWD CrowdStrike;NET Cloudflare;DDOG Datadog;MDB MongoDB;TEAM Atlassian;SHOP Shopify;APP AppLovin;ACN Accenture;GTLB GitLab;PATH UiPath;ZM Zoom
acciones|IA y centros de datos|perp|SMCI Super Micro;DELL Dell;HPE HP Enterprise;ANET Arista;VRT Vertiv;CRWV CoreWeave;NBIS Nebius;IREN IREN;APLD Applied Digital;HUT Hut 8;CIEN Ciena;GLW Corning;NOK Nokia
acciones|Finanzas y cripto en bolsa|perp|COIN Coinbase;HOOD Robinhood;MSTR Strategy;CRCL Circle;BMNR BitMine;MARA MARA;GS Goldman Sachs;BAC Bank of America;V Visa;PYPL PayPal;SOFI SoFi;BX Blackstone;BRKB Berkshire Hathaway;IBKR Interactive Brokers
acciones|Consumo y ocio|perp|COST Costco;WMT Walmart;HD Home Depot;MCD McDonald's;NKE Nike;EBAY eBay;CVNA Carvana;DKNG DraftKings;TTWO Take-Two;RDDT Reddit;RIVN Rivian;GME GameStop;AMC AMC;DJT Trump Media;RUM Rumble;GPRO GoPro
acciones|Salud|perp|LLY Eli Lilly;UNH UnitedHealth;ABBV AbbVie;MRK Merck;MRNA Moderna;HIMS Hims & Hers;TEM Tempus AI;TWST Twist Bioscience
acciones|Energía e industria|perp|XOM ExxonMobil;GEV GE Vernova;CEG Constellation;VST Vistra;BE Bloom Energy;OKLO Oklo;FLNC Fluence;MP MP Materials;USAR USA Rare Earth;CRML Critical Metals
acciones|Espacio y cuántica|perp|RKLB Rocket Lab;ASTS AST SpaceMobile;RDW Redwire;IONQ IonQ;ONDS Ondas
acciones|Asia|perp|SAMSUNG Samsung Electronics;TENCENT Tencent;BABA Alibaba;XIAOMI Xiaomi;SONY Sony;HYUNDAI Hyundai;NAVER Naver;KIOXIA Kioxia;LGELECTRONICS LG Electronics;POPMART Pop Mart
etf|Índices y países|perp|SPY S&P 500;QQQ Nasdaq 100;IWM Russell 2000;EWJ Japón;EWT Taiwán;EWY Corea del Sur;EWZ Brasil
etf|Sectoriales|perp|SMH Semiconductores;XBI Biotecnología;XLE Energía;GDX Mineras de oro;URNM Mineras de uranio
etf|Apalancados y volatilidad|perp|TQQQ Nasdaq 100 x3;SQQQ Nasdaq 100 x-3;SOXL Semiconductores x3;SOXS Semiconductores x-3;TZA Russell 2000 x-3;TSLL Tesla x2;NVDL Nvidia x2;MSTU Strategy x2;KORU Corea x3;UVXY Volatilidad x1,5
futuros|Índices de bolsa|web|ES E-mini S&P 500;NQ E-mini Nasdaq 100;YM E-mini Dow;RTY E-mini Russell 2000
futuros|Energía|perp|CL Petróleo WTI;BZ Petróleo Brent;NATGAS Gas natural
futuros|Energía|web|RB Gasolina;HO Gasóleo
futuros|Metales|perp|XAU Oro;XAG Plata;XCU Cobre;XPT Platino;XPD Paladio
futuros|Granos|web|ZC Maíz;ZS Soja;ZW Trigo;ZM Harina de soja;ZL Aceite de soja
futuros|Ganado, café y otros|web|KC Café;SB Azúcar;CC Cacao;CT Algodón;OJ Zumo de naranja;LE Ganado vivo;HE Cerdo magro
futuros|Bonos|web|ZT Bono EE. UU. 2 años;ZF Bono EE. UU. 5 años;ZN Bono EE. UU. 10 años;ZB Bono EE. UU. 30 años
cripto|Principales|spot|BTC Bitcoin;ETH Ethereum;XRP XRP;SOL Solana;ADA Cardano;DOGE Dogecoin;LINK Chainlink;LTC Litecoin;BCH Bitcoin Cash;AVAX Avalanche;DOT Polkadot;XLM Stellar;HBAR Hedera;SUI Sui;HYPE Hyperliquid;NEAR NEAR;ATOM Cosmos;ICP Internet Computer;APT Aptos;ALGO Algorand;ETC Ethereum Classic;CRO Cronos;XTZ Tezos;VET VeChain;FIL Filecoin
cripto|DeFi|spot|UNI Uniswap;AAVE Aave;ONDO Ondo;ENA Ethena;PENDLE Pendle;MORPHO Morpho;CRV Curve;LDO Lido;JUP Jupiter;SKY Sky;COMP Compound;SUSHI Sushi;SNX Synthetix;DYDX dYdX;GMX GMX;ETHFI ether.fi;RAY Raydium;INJ Injective;RUNE THORChain;CVX Convex;YFI yearn.finance
cripto|Capas y redes|spot|ARB Arbitrum;OP Optimism;POL Polygon;STRK Starknet;ZK ZKsync;TIA Celestia;SEI Sei;STX Stacks;LINEA Linea;MON Monad;MANTRA MANTRA;EIGEN EigenCloud;BERA Berachain;KAIA Kaia;XNO Nano
cripto|IA y datos|spot|TAO Bittensor;RENDER Render;FET Artificial Superintelligence;WLD Worldcoin;VIRTUAL Virtuals;GRT The Graph;AKT Akash;GRASS Grass;KAITO Kaito;ARKM Arkham;IO io.net;AIXBT aixbt;PYTH Pyth;NMR Numeraire
cripto|Memes|spot|SHIB Shiba Inu;PEPE Pepe;BONK Bonk;WIF dogwifhat;FLOKI Floki;TRUMP Official Trump;PENGU Pudgy Penguins;FARTCOIN Fartcoin;PUMP Pump.fun;POPCAT Popcat;PNUT Peanut;MOG Mog;TURBO Turbo;BOME Book of Meme;MOODENG Moo Deng;TOSHI Toshi;GOAT Goatseus Maximus
cripto|Juegos y ocio|spot|AXS Axie Infinity;SAND The Sandbox;MANA Decentraland;GALA Gala;IMX Immutable;ENJ Enjin;CHZ Chiliz;PIXEL Pixels;APE ApeCoin;PRIME Echelon Prime
divisas|Principales|fx|EURUSD Euro / dólar;GBPUSD Libra / dólar;USDJPY Dólar / yen;USDCHF Dólar / franco suizo;AUDUSD Dólar australiano / dólar;NZDUSD Dólar neozelandés / dólar;USDCAD Dólar / dólar canadiense
divisas|Cruces|fx|EURGBP Euro / libra;EURJPY Euro / yen;EURCHF Euro / franco suizo;GBPJPY Libra / yen
divisas|Emergentes y Asia|fx|USDMXN Dólar / peso mexicano;USDBRL Dólar / real brasileño;USDCNY Dólar / yuan;USDINR Dólar / rupia india;USDTRY Dólar / lira turca;USDZAR Dólar / rand;USDKRW Dólar / won;USDSGD Dólar / dólar de Singapur;USDPLN Dólar / zloty
indices|Estados Unidos|fred|SP500 S&P 500;NASDAQ100 Nasdaq 100;DJIA Dow Jones;NASDAQCOM Nasdaq Composite;VIXCLS VIX, volatilidad
indices|Asia|fred|NIKKEI225 Nikkei 225
indices|Asia|web|HSI Hang Seng
indices|Europa|web|IBEX IBEX 35;SX5E Euro Stoxx 50;DAX DAX;UKX FTSE 100;PX1 CAC 40
bonos|Tesoro de EE. UU.|fred|DGS3MO EE. UU. 3 meses;DGS2 EE. UU. 2 años;DGS5 EE. UU. 5 años;DGS10 EE. UU. 10 años;DGS30 EE. UU. 30 años
bonos|Europa y Japón|web|BUND10 Alemania 10 años;BONO10 España 10 años;BTP10 Italia 10 años;GILT10 Reino Unido 10 años;JGB10 Japón 10 años`;

const CORTOS = { SP500: 'S&P 500', NASDAQ100: 'NDX', DJIA: 'DOW', NASDAQCOM: 'NASDAQ', VIXCLS: 'VIX', NIKKEI225: 'NIKKEI', DGS3MO: 'US 3M', DGS2: 'US 2A', DGS5: 'US 5A', DGS10: 'US 10A', DGS30: 'US 30A', XAU: 'ORO', XAG: 'PLATA', XCU: 'COBRE', XPT: 'PLATINO', XPD: 'PALADIO', CL: 'WTI', BZ: 'BRENT', NATGAS: 'GAS', IBEX: 'IBEX 35', SX5E: 'STOXX 50', UKX: 'FTSE', PX1: 'CAC 40', BUND10: 'DE 10A', BONO10: 'ES 10A', BTP10: 'IT 10A', GILT10: 'GB 10A', JGB10: 'JP 10A' };
const A_ID = { perp: (s) => `${s}USDPERP`, spot: (s) => `${s}USD`, fx: (s) => `FX:${s}`, fred: (s) => `FRED:${s}`, web: (s) => `WEB:${s}` };
const ESTABLES = new Set('USDT USDC PYUSD USDG USDS USDU USD1 USAT EURC EUR FRAX DAI TUSD'.split(' '));
const CRIPTO_SOLO_PERP = new Set(['CELO', 'CFX']);

/** Mapa id → {id, s: símbolo visible, clave, n: nombre, clase, sector, origen}. */
export const CATALOGO = new Map();
for (const l of TEXTO.trim().split('\n')) {
  const [clase, sector, origen, lista] = l.split('|');
  for (const x of lista.split(';')) {
    const i = x.indexOf(' '), clave = x.slice(0, i), id = A_ID[origen](clave);
    CATALOGO.set(id, { id, clave, s: CORTOS[clave] || (origen === 'fx' ? `${clave.slice(0, 3)}/${clave.slice(3)}` : clave), n: x.slice(i + 1), clase, sector, origen });
  }
}

const MESES = 'ene feb mar abr may jun jul ago sep oct nov dic'.split(' ');
/** Clasifica un instrumento de Crypto.com que no está en el catálogo. Null si no interesa. */
export function clasificar(nombre, hoy = new Date()) {
  let m;
  if ((m = /^(BTC|ETH)USD(\d\d)(\d\d)(\d\d)$/.exec(nombre))) {
    if (new Date(Date.UTC(2000 + +m[2], m[3] - 1, +m[4] + 1)) <= hoy) return null;
    return { s: `${m[1]} ${MESES[m[3] - 1]}${m[2]}`, n: `${m[1] === 'BTC' ? 'Bitcoin' : 'Ethereum'}, vence el ${+m[4]} ${MESES[m[3] - 1]} 20${m[2]}`, clase: 'futuros', sector: 'Cripto con vencimiento', origen: 'fecha' };
  }
  if ((m = /^([A-Z0-9]+)USDPERP$/.exec(nombre))) return CRIPTO_SOLO_PERP.has(m[1]) ? { s: m[1], n: m[1], clase: 'cripto', sector: 'Resto de cripto', origen: 'perp' } : { s: m[1], n: m[1], clase: 'acciones', sector: 'Otras cotizadas', origen: 'perp' };
  if ((m = /^([A-Z0-9]+)USD$/.exec(nombre))) return ESTABLES.has(m[1]) ? null : { s: m[1], n: m[1], clase: 'cripto', sector: 'Resto de cripto', origen: 'spot' };
  return null;
}

const num = (x) => { const v = typeof x === 'number' ? x : typeof x === 'string' && x.trim() ? Number(x) : NaN; return Number.isFinite(v) ? v : null; };

/** Saca la lista de tickers de la respuesta del conector, venga como objeto o como texto con JSON dentro. */
export function leerRespuesta(r) {
  for (const x of [r?.structuredContent, r?.payload, ...(r?.content || []).map((c) => c?.text), r]) {
    let v = x;
    if (typeof v === 'string') { const i = v.search(/[{[]/); if (i < 0) continue; try { v = JSON.parse(v.slice(i)); } catch { continue; } }
    if (Array.isArray(v)) return v;
    if (Array.isArray(v?.data)) return v.data;
    if (v?.instrument_name && v.last !== undefined) return [v];
  }
  return [];
}

/** Da de alta en el catálogo los instrumentos de Crypto.com que trae una foto guardada. */
export function darDeAlta(ids, catalogo = CATALOGO, hoy = new Date()) {
  for (const id of ids) if (!catalogo.has(id)) { const k = clasificar(id, hoy); if (k) catalogo.set(id, { id, clave: k.s, ...k }); }
}

/** Tickers de Crypto.com → precios {id: {p, c (%), h, l, v (USD 24 h), t (ms), f}}. Da de alta lo nuevo en el catálogo. */
export function leerTickers(lista, catalogo = CATALOGO, hoy = new Date()) {
  const nombres = new Set(lista.map((x) => x?.instrument_name)), out = {};
  for (const x of lista) {
    const id = x?.instrument_name, p = num(x?.last); if (typeof id !== 'string' || !(p > 0)) continue;
    if (!catalogo.has(id)) {
      if (id.endsWith('USDPERP') && (nombres.has(id.slice(0, -4)) || nombres.has(`${id.slice(0, -4)}T`))) continue;   // ya está al contado
      const k = clasificar(id, hoy); if (!k) continue;
      catalogo.set(id, { id, clave: k.s, ...k });
    }
    const c = num(x.change);
    out[id] = { p, c: c === null ? null : c * 100, h: num(x.high), l: num(x.low), v: num(x.volume_value) ?? 0, t: Date.parse(x.timestamp) || null, f: 'Crypto.com' };
  }
  return out;
}

export const leerVelas = (r) => leerRespuesta(r).map((v) => ({ t: Date.parse(v.timestamp), o: num(v.open), h: num(v.high), l: num(v.low), c: num(v.close) })).filter((v) => v.t && [v.o, v.h, v.l, v.c].every((n) => n > 0)).sort((a, b) => a.t - b.t);

/** Precios buscados en la web: exige número y fecha, y descarta lo que no se pidió. */
export function limpiarWeb(json, pedidos, ahora = Date.now()) {
  const vale = new Set(pedidos), out = {};
  for (const x of Array.isArray(json?.precios) ? json.precios : []) {
    const p = num(x?.precio), fecha = String(x?.fecha || '').trim().slice(0, 40);
    if (!vale.has(x?.id) || !(p > 0) || !fecha) continue;
    const c = num(x.cambio), url = /^https:\/\/\S+$/.test(x.url || '') ? x.url : '';
    out[x.id] = { p, c: c !== null && Math.abs(c) < 60 ? c : null, h: null, l: null, v: null, t: ahora, f: 'web', fecha, fuente: String(x.fuente || '').slice(0, 60), url };
  }
  return out;
}

/** ¿Cuenta para medias y titulares? Fuera lo no negociado en 24 h, los bonos, el VIX (se mueve al revés) y lo que no trae cambio. */
export const cuenta = (a, q) => !!q && q.c !== null && q.v !== 0 && a.clase !== 'bonos' && a.clave !== 'VIXCLS';

/** Media simple del cambio por sector de una clase, de mayor a menor. */
export function sectores(clase, precios, catalogo = CATALOGO) {
  const m = new Map();
  for (const a of catalogo.values()) if (a.clase === clase) {
    const s = m.get(a.sector) || { sector: a.sector, ids: [], suma: 0, n: 0 }; m.set(a.sector, s); s.ids.push(a.id);
    const q = precios[a.id]; if (cuenta(a, q)) { s.suma += q.c; s.n++; }
  }
  return [...m.values()].map((s) => ({ sector: s.sector, ids: s.ids, n: s.n, media: s.n ? s.suma / s.n : null })).sort((a, b) => (b.media ?? -1e9) - (a.media ?? -1e9));
}

const PORTADA = [
  ['Bolsa', 'SPYUSDPERP QQQUSDPERP IWMUSDPERP AAPLUSDPERP MSFTUSDPERP NVDAUSDPERP GOOGLUSDPERP AMZNUSDPERP METAUSDPERP TSLAUSDPERP NFLXUSDPERP LLYUSDPERP COSTUSDPERP VUSDPERP'],
  ['Chips e IA', 'AMDUSDPERP MUUSDPERP AVGOUSDPERP TSMUSDPERP INTCUSDPERP ASMLUSDPERP PLTRUSDPERP CRWVUSDPERP VRTUSDPERP SNDKUSDPERP SMCIUSDPERP ARMUSDPERP'],
  ['Materias primas', 'XAUUSDPERP XAGUSDPERP CLUSDPERP BZUSDPERP NATGASUSDPERP XCUUSDPERP XPTUSDPERP XPDUSDPERP WEB:ES WEB:NQ WEB:ZC WEB:ZS'],
  ['Cripto', 'BTCUSD ETHUSD SOLUSD XRPUSD DOGEUSD ADAUSD LINKUSD HYPEUSD SUIUSD AVAXUSD LTCUSD PEPEUSD AAVEUSD TAOUSD'],
  ['Índices, bonos y divisas', 'FRED:SP500 FRED:NASDAQ100 FRED:DJIA FRED:NIKKEI225 FRED:VIXCLS FRED:DGS2 FRED:DGS10 FX:EURUSD FX:GBPUSD FX:USDJPY FX:USDMXN'],
].map(([titulo, ids]) => ({ titulo, ids: ids.split(' ') }));

/** Filas del muro para una selección: {tipo:'portada'|'clase'|'lista', id, sector}. Solo activos con precio. */
export function filas(sel, precios, { listas = [], max = 5, catalogo = CATALOGO } = {}) {
  const con = (ids) => ids.filter((id) => catalogo.has(id) && precios[id]);
  const reparte = (titulo, ids) => {
    const n = Math.max(1, Math.min(max, Math.ceil(ids.length / 5))), out = Array.from({ length: n }, () => ({ titulo, ids: [] }));
    ids.forEach((id, i) => out[i % n].ids.push(id)); return ids.length ? out : [];
  };
  if (sel.tipo === 'portada') return PORTADA.map((f) => ({ ...f, ids: con(f.ids) })).filter((f) => f.ids.length).slice(0, max);
  if (sel.tipo === 'lista') { const l = listas.find((x) => x.id === sel.id); return l ? reparte(l.nombre, con(l.ids)) : []; }
  const ss = sectores(sel.id, precios, catalogo).map((s) => ({ titulo: s.sector, ids: con(s.ids) })).filter((s) => s.ids.length);
  if (sel.sector) return reparte(sel.sector, ss.find((s) => s.titulo === sel.sector)?.ids || []);
  if (ss.length <= 2) return ss.flatMap((s) => reparte(s.titulo, s.ids)).slice(0, max);
  const resto = (s) => /^(Resto|Otras)/.test(s.titulo);
  return ss.sort((a, b) => resto(a) - resto(b) || b.ids.length - a.ids.length).slice(0, max);
}

/** Ids que abarca una selección, tengan precio o no. */
export function idsDe(sel, listas = [], catalogo = CATALOGO) {
  if (sel.tipo === 'portada') return PORTADA.flatMap((f) => f.ids);
  if (sel.tipo === 'lista') return (listas.find((l) => l.id === sel.id)?.ids || []).filter((id) => catalogo.has(id));
  return [...catalogo.values()].filter((a) => a.clase === sel.id && (!sel.sector || a.sector === sel.sector)).map((a) => a.id);
}

const llano = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export function buscar(texto, max = 24, catalogo = CATALOGO) {
  const t = llano(texto.trim()); if (!t) return [];
  const nota = (a) => { const s = llano(a.s), k = llano(a.clave), n = llano(a.n); return s === t || k === t ? 0 : s.startsWith(t) || k.startsWith(t) ? 1 : n.startsWith(t) ? 2 : n.includes(t) || llano(a.sector).includes(t) ? 3 : 9; };
  return [...catalogo.values()].map((a) => [nota(a), a]).filter(([x]) => x < 9).sort((a, b) => a[0] - b[0]).slice(0, max).map(([, a]) => a);
}

/** Símbolo añadido a mano, cuyo precio se busca en la web. */
export function propio(texto) {
  const s = String(texto).trim().toUpperCase().replace(/[^A-Z0-9.^=/ -]/g, '').slice(0, 14).trim();
  return s ? { id: `WEB:+${s.replace(/\s+/g, '_')}`, clave: s, s, n: s, clase: 'propios', sector: 'Añadidos por ti', origen: 'web' } : null;
}

export function normalizarConfig(d) {
  const lista = (l) => l && typeof l.id === 'string' && { id: l.id.slice(0, 40), nombre: String(l.nombre || 'Mi ticker').slice(0, 40), ids: [...new Set(Array.isArray(l.ids) ? l.ids.filter((x) => typeof x === 'string') : [])].slice(0, 120) };
  const entre = (v, a, b, x) => (Number.isFinite(+v) && v !== null && v !== '' ? Math.min(b, Math.max(a, +v)) : x), aj = d?.ajustes || {};
  return {
    listas: (Array.isArray(d?.listas) ? d.listas : []).map(lista).filter(Boolean).slice(0, 30),
    propios: (Array.isArray(d?.propios) ? d.propios : []).map((p) => propio(p)).filter(Boolean).map((p) => p.s).slice(0, 100),
    ajustes: { velocidad: entre(aj.velocidad, 0, 10, 4), filas: Math.round(entre(aj.filas, 1, 6, 5)), rango: aj.rango !== false },
  };
}

export const precio = (v) => { const a = Math.abs(v), d = a >= 10000 ? 0 : a >= 100 ? 2 : a >= 1 ? (a < 10 ? 4 : 2) : Math.min(10, 3 - Math.floor(Math.log10(a || 1))); return new Intl.NumberFormat('es', { minimumFractionDigits: a >= 10000 ? 0 : 2, maximumFractionDigits: d, useGrouping: 'always' }).format(v); };
/** Texto del cambio. En bonos va en puntos básicos, no en porcentaje. */
export const cambio = (a, q) => (q?.c === null || q?.c === undefined ? '' : `${q.c > 0 ? '▲' : q.c < 0 ? '▼' : '■'} ${new Intl.NumberFormat('es', { minimumFractionDigits: a.clase === 'bonos' ? 0 : 2, maximumFractionDigits: a.clase === 'bonos' ? 0 : 2 }).format(Math.abs(q.c))}${a.clase === 'bonos' ? ' pb' : '\u00a0%'}`);
export const conUnidad = (a, q) => precio(q.p) + (a.clase === 'bonos' ? '\u00a0%' : /^(perp|spot|fecha)$/.test(a.origen) ? '\u00a0US$' : '');
