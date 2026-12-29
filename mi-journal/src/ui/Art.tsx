import type { Look } from '../looks'

/** Una gráfica que sube a tirones, de abajo arriba. */
const MOVES = [18, 12, -9, 22, 14, -12, -6, 24, 17, -10, 26, 12, -14, 28, 20]
function chart(x0: number, step: number, y0: number, scale: number) {
  let y = y0
  return MOVES.map((m, i) => {
    const open = y
    y -= m * scale
    const [top, bottom] = [Math.min(open, y), Math.max(open, y)]
    return { x: x0 + i * step, top, bottom, up: m > 0, high: top - 6 - (i % 3) * 3, low: bottom + 5 + (i % 2) * 4 }
  })
}
const Candles = ({ list, width, up, down }: { list: ReturnType<typeof chart>; width: number; up: string; down: string }) =>
  list.map((c) => (
    <g key={c.x} fill={c.up ? up : down}>
      <rect x={c.x - 0.9} y={c.high} width="1.8" height={c.low - c.high} />
      <rect x={c.x - width / 2} y={c.top} width={width} height={c.bottom - c.top} rx="1.5" />
    </g>
  ))

const Cross = ({ x, y, size, fill }: { x: number; y: number; size: number; fill: string }) => (
  <path fill={fill} d={`M${x - size * 0.065} ${y}v${-size}h${size * 0.13}v${size}zM${x - size * 0.31} ${y - size * 0.75}h${size * 0.62}v${size * 0.13}h${-size * 0.62}z`} />
)

const climb = chart(22, 16.6, 236, 0.98)
const ridge = climb.map((c) => `L${c.x} ${c.top + 16}`).join('')
const session = chart(16, 23.4, 244, 1.3)
const RED = 'oklch(.55 .2 27)'
const DARK_RED = 'oklch(.43 .16 27)'
const STARS = [[24, 40], [66, 14], [104, 58], [146, 22], [196, 50], [232, 12], [40, 92], [170, 84], [262, 92], [14, 122]]

/** Un guante colgado de los cordones, con el puño hacia abajo. */
const Glove = ({ x, y, tilt, flip = 1 }: { x: number; y: number; tilt: number; flip?: number }) => (
  <g transform={`translate(${x} ${y}) rotate(${tilt}) scale(${flip} 1)`}>
    <path fill={RED} d="M-17 22H17C36 34 43 56 38 76 33 97 10 104-9 97-27 90-32 70-28 52-26 40-22 30-17 22z" />
    <path fill={DARK_RED} d="M-19 32C-38 33-48 49-46 66-44 80-30 82-23 71-17 61-14 46-19 32z" />
    <path fill="none" stroke={DARK_RED} strokeWidth="2.5" strokeLinecap="round" d="M31 58C28 74 17 84 2 86" />
    <rect x="-20" y="0" width="40" height="25" rx="5" fill="oklch(.93 .015 60)" />
    <path fill="none" stroke={RED} strokeWidth="3" d="M-20 17H20" />
  </g>
)

/** Media corona de laurel; la otra mitad es su reflejo. */
const leaves = Array.from({ length: 9 }, (_, i) => {
  const a = Math.PI * (0.56 + i * 0.098)
  return { x: 74 * Math.cos(a), y: 74 * Math.sin(a), turn: (a * 180) / Math.PI + 90 }
})
const Laurel = () => (
  <g fill="var(--a3)">
    {leaves.map((l, i) => (
      <g key={i} transform={`translate(${l.x} ${l.y}) rotate(${l.turn})`}>
        <path d="M0 0C6-11 17-14 27-10 22 0 11 5 0 0z" />
        <path d="M0 0C5 11 15 16 25 14 21 4 12-3 0 0z" />
      </g>
    ))}
  </g>
)

function drawing(look: Look) {
  switch (look) {
    case 'camino':
      return (
        <>
          <circle cx="254" cy="84" r="78" fill="var(--a1)" />
          <circle cx="254" cy="84" r="52" fill="oklch(.62 .13 45)" />
          <path fill="var(--a1)" d="M96 260 300 134 360 190v70z" />
          <path fill="var(--a2)" d={`M0 260V250${ridge}L286 128 360 208V260z`} />
          <Candles list={climb} width={9.5} up="var(--a3)" down="oklch(.6 .13 38)" />
          <Cross x={254.4} y={climb.at(-1)!.top + 2} size={56} fill="var(--cover-ink)" />
          <g fill="none" stroke={RED} strokeWidth="5">
            <path d="M0 208Q180 226 360 208M0 230Q180 248 360 230M0 252Q180 270 360 252" />
          </g>
        </>
      )
    case 'apertura':
      return (
        <>
          <g stroke="var(--a2)" strokeDasharray="2 7">
            <path d="M0 40H360M0 95H360M0 150H360M0 205H360" />
          </g>
          <path fill="none" stroke="var(--cover-soft)" strokeWidth="2" opacity=".5" d="M0 256C60 244 110 222 160 200S250 146 290 112 345 74 360 64" />
          <Candles list={session} width={14} up="oklch(.74 .15 158)" down="oklch(.62 .19 22)" />
        </>
      )
    case 'ring':
      return (
        <>
          <path fill="var(--a1)" d="M96 0h90L290 260H-10z" />
          <path fill="var(--a2)" d="M0 244 296 214 360 226V260H0z" />
          <g fill="none" stroke={RED} strokeWidth="7">
            <path d="M296 50 0 22M296 50 360 38M296 108 0 104M296 108 360 102M296 166 0 184M296 166 360 168" />
          </g>
          <rect x="287" y="14" width="18" height="208" rx="4" fill="oklch(.5 .015 25)" />
          <g fill="oklch(.93 .015 60)">
            <rect x="277" y="30" width="38" height="40" rx="8" /><rect x="277" y="88" width="38" height="40" rx="8" /><rect x="277" y="146" width="38" height="40" rx="8" />
          </g>
          <path fill="none" stroke="oklch(.93 .015 60)" strokeWidth="3" d="M134 35C124 62 100 74 92 98M137 35C146 66 170 78 180 108" />
          <Glove x={90} y={96} tilt={7} />
          <Glove x={181} y={106} tilt={-7} flip={-1} />
        </>
      )
    case 'fe':
      return (
        <>
          <defs>
            <radialGradient id="dawn" gradientUnits="userSpaceOnUse" cx="180" cy="206" r="206">
              <stop offset=".45" stopColor="var(--a1)" />
              <stop offset="1" stopColor="var(--a1)" stopOpacity="0" />
            </radialGradient>
          </defs>
          <g fill="url(#dawn)">
            {Array.from({ length: 15 }, (_, i) => {
              const a = Math.PI * (1 + (i + 0.5) / 15)
              const p = (t: number) => `${Math.round(180 + 260 * Math.cos(t))} ${Math.round(206 + 260 * Math.sin(t))}`
              return <path key={i} d={`M180 206L${p(a - 0.055)}L${p(a + 0.055)}z`} />
            })}
          </g>
          <circle cx="180" cy="206" r="92" fill="var(--a1)" />
          <circle cx="180" cy="206" r="68" fill="var(--a2)" />
          <Cross x={180} y={214} size={148} fill="var(--a3)" />
          <path fill="var(--a3)" d="M0 238Q96 200 180 204T360 230V260H0z" />
        </>
      )
    case 'tradicion':
      return (
        <>
          <defs>
            <pattern id="lattice" width="40" height="40" patternUnits="userSpaceOnUse">
              <path d="M20 0 40 20 20 40 0 20z" fill="none" stroke="var(--a2)" strokeWidth="1.5" />
              <circle cx="20" cy="20" r="2.2" fill="var(--a2)" />
            </pattern>
          </defs>
          <rect width="360" height="260" fill="url(#lattice)" />
          <circle cx="180" cy="124" r="102" fill="var(--cover)" />
          <g transform="translate(180 128)">
            <Laurel />
            <g transform="scale(-1 1)"><Laurel /></g>
            <path fill="var(--a3)" d="M0-40 8-8 40 0 8 8 0 40-8 8-40 0-8-8z" />
          </g>
        </>
      )
    case 'sonador':
      return (
        <>
          <g fill="var(--a3)">
            {STARS.map(([x, y], i) =>
              i % 4 === 1
                ? <path key={i} d={`M${x} ${y - 8}l2 6 6 2-6 2-2 6-2-6-6-2 6-2z`} />
                : <circle key={i} cx={x} cy={y} r={i % 3 === 0 ? 2 : 1.4} />,
            )}
            <path d="M304 48a30 30 0 1 0 27 44 25 25 0 0 1-27-44z" />
          </g>
          <path fill="var(--a1)" d="M0 176 62 120l40 32 74-84 68 78 44-36 72 60v114H0z" />
          <path fill="var(--a2)" d="M0 184Q90 160 190 164T360 172V260H0z" />
          <path fill="var(--a3)" d="M92 260C132 236 212 226 200 202 192 188 160 184 180 164H184C178 184 224 184 232 202 244 230 206 238 214 260z" />
        </>
      )
    case 'meses':
      return null
  }
}

export function Art({ look }: { look: Look }) {
  const content = drawing(look)
  return content && (
    <svg className="art" viewBox="0 0 360 260" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      {content}
    </svg>
  )
}
