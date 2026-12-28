// Estrategia original, tomada del documento "Mi estrategia: momentum scalping en NQ/MNQ".
// La app la usa como punto de partida; lo que se edita se guarda aparte.
export const ORIGINAL = {
  nombre: 'Momentum scalping en NQ/MNQ',
  idea: 'Detecto el momentum del mercado en la apertura de Nueva York y busco una reacción rápida de unos 20 puntos. Ningún indicador me da la entrada solo: entro cuando varios confluyen con la acción del precio.',
  prep: [
    { id: 'p1', hora: '08:30', titulo: 'Antes de las 9:30', texto: 'Marco máximos y mínimos de Asia y Londres.', nivel: 'sesiones' },
    { id: 'p2', hora: '09:30', titulo: 'Volumétrico', texto: 'Marco el high y el low de la primera vela de 1 minuto, cuando entran más órdenes a mercado.', nivel: 'vol' },
    { id: 'p3', hora: '09:45', titulo: 'Rango de 15 minutos', texto: 'Marco el high y el low de la primera vela de 15 minutos.', nivel: 'r15' },
  ],
  tools: [
    { id: 'ema9', nombre: 'EMA 9', lee: 'Tendencia rápida. El rebote confirma dirección, pero exige una entrada precisa.', veto: '' },
    { id: 'ema14', nombre: 'EMA 14', lee: 'Reacciones. En 5 y 15 minutos, los cierres a un lado u otro indican si la tendencia sigue o se frena.', veto: '' },
    { id: 'ema21', nombre: 'EMA 21', lee: 'Retroceso profundo. Si el precio toca las tres EMAs y rebota aquí, tengo más confianza a favor de la tendencia.', veto: '' },
    { id: 'vwap', nombre: 'VWAP', lee: 'La referencia de tendencia con más peso. Pegado al precio: acumulación, espero. Cerca: puede atraer al precio como un imán. Si el precio lo toca y entra fuerza que lo rechaza, busco entrada en la dirección del rechazo. Si cierra por debajo, descarto largos.', veto: 'largo' },
    { id: 'delta', nombre: 'Delta', lee: 'Divergencias. Delta muy negativo con vela positiva: ganan los compradores. Delta muy positivo con vela negativa: ganan los vendedores.', veto: '' },
    { id: 'big', nombre: 'Big trades', lee: 'Contexto. Refuerzan una idea que ya tengo.', veto: '' },
  ],
  setups: [
    {
      id: 'A', nombre: 'Ruptura con momentum', activo: true, dibujo: 'ruptura', rangos: ['vol', 'r15'], zona: 'fuera',
      pasos: [
        { id: 'a1', tipo: 'condicion', t: 'Una vela rompe y cierra fuera del rango con volumen alto.' },
        { id: 'a2', tipo: 'confluencia', t: 'Confluyen EMAs, VWAP, delta y acción del precio.' },
        { id: 'a3', tipo: 'entrada', t: 'Entro en ese cierre o en el retest.' },
        { id: 'a4', tipo: 'salida', t: 'Si el precio vuelve a meterse en el rango, salgo.' },
      ],
      roles: { ema9: 'cuenta', ema14: 'cuenta', ema21: 'cuenta', vwap: 'clave', delta: 'clave', big: 'no' }, min: 3,
      tz: { largo: ['232821', '232791'], corto: ['232860', '232802'] },
    },
    {
      id: 'B', nombre: 'Ruptura fallida', activo: true, dibujo: 'fallida', rangos: ['r15'], zona: 'dentro',
      pasos: [
        { id: 'b1', tipo: 'condicion', t: 'El precio sale del rango, pero cierra otra vez dentro.' },
        { id: 'b2', tipo: 'condicion', t: 'Un segundo intento también es rechazado.' },
        { id: 'b3', tipo: 'confluencia', t: 'Lo confirman un big trade en el extremo, las EMAs o una divergencia de delta.' },
        { id: 'b4', tipo: 'entrada', t: 'Entro hacia dentro del rango.' },
      ],
      roles: { ema9: 'cuenta', ema14: 'cuenta', ema21: 'cuenta', vwap: 'no', delta: 'cuenta', big: 'cuenta' }, min: 1,
      tz: { largo: ['232798'], corto: ['232789'] },
    },
  ],
  noEntro: [
    { id: 'n1', t: 'El volumétrico rompe, es rechazado y vuelve dentro: no hago nada.' },
    { id: 'n2', t: 'El precio está pegado al VWAP y no se despega.' },
    { id: 'n3', t: 'El precio barre un máximo o mínimo de Asia o Londres y reacciona fuerte en contra: espero a que rompa y cierre otra vez al otro lado del nivel.' },
  ],
  riesgo: { inst: 'MNQ', contratos: 2, comision: 1.88, tp: 20, sl: 20, maxTrades: 5, avisoStops: 2, maxStops: 3, maxPerdida: null },
  defs: [
    { id: 'd1', nombre: 'EMA', t: 'Media móvil que da más peso a los precios recientes. Cuanto más corta, antes reacciona y más señales falsas da. Las tres ordenadas y separadas indican tendencia; cruzadas y planas, rango.' },
    { id: 'd2', nombre: 'VWAP', t: 'Precio medio de la sesión ponderado por volumen. Muchos institucionales lo usan para medir si compran caro o barato. Sus bandas de desviación muestran cuánto se ha alejado el precio de esa media.' },
    { id: 'd3', nombre: 'Delta', t: 'Contratos comprados a mercado menos vendidos a mercado. Si es muy fuerte y el precio no acompaña, puede haber absorción.' },
  ],
  tzSinPlan: ['241328'],
};
