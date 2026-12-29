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

const Swallow = ({ x, y, size, turn }: { x: number; y: number; size: number; turn: number }) => (
  <path
    transform={`translate(${x} ${y}) rotate(${turn}) scale(${size})`}
    fill="var(--cover-ink)"
    d="M0-3C6-14 18-22 38-22 26-15 17-6 13 5 17 12 20 20 20 30 14 21 9 15 4 11 2 18-3 24-11 28-7 21-5 14-5 8-15 8-28 13-38 24-34 7-19-3 0-3z"
  />
)

const Sword = ({ turn }: { turn: number }) => (
  <g transform={`translate(180 136) rotate(${turn}) scale(1.08)`}>
    <path fill="oklch(.88 .01 250)" d="M-6 84V-112L0-126 6-112V84z" />
    <path fill="oklch(.72 .015 250)" d="M0 84V-126L6-112V84z" />
    <rect x="-26" y="80" width="52" height="9" rx="4" fill="var(--a3)" />
    <rect x="-4.5" y="88" width="9" height="26" fill="oklch(.45 .06 50)" />
    <circle cx="0" cy="119" r="8" fill="var(--a3)" />
  </g>
)

const Column = ({ x, top = 92, broken }: { x: number; top?: number; broken?: boolean }) => (
  <g>
    <path fill="var(--stone)" d={broken ? `M${x - 13} 222V${top + 14}l7-9 6 7 6-12 7 8V222z` : `M${x - 13} 222L${x - 11} ${top}h22L${x + 13} 222z`} />
    <path stroke="var(--shade)" strokeWidth="2" d={`M${x - 6} ${top + (broken ? 16 : 4)}V218M${x} ${top + (broken ? 18 : 4)}V218M${x + 6} ${top + (broken ? 14 : 4)}V218`} />
    {!broken && <path fill="var(--stone)" d={`M${x - 18} ${top - 8}h36v5l-5 5h-26l-5-5z`} />}
    <rect x={x - 17} y="219" width="34" height="8" rx="2" fill="var(--stone)" />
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
    case 'amor':
      return (
        <>
          <circle cx="180" cy="172" r="122" fill="var(--a1)" />
          <circle cx="180" cy="172" r="92" fill="var(--a2)" />
          <circle cx="180" cy="172" r="60" fill="var(--a3)" />
          <path fill="var(--sea)" d="M0 172H360V260H0z" />
          <g fill="var(--a3)">
            <rect x="126" y="181" width="108" height="5" rx="2.5" /><rect x="144" y="195" width="80" height="5" rx="2.5" />
            <rect x="132" y="209" width="66" height="5" rx="2.5" /><rect x="162" y="223" width="50" height="5" rx="2.5" /><rect x="154" y="237" width="30" height="5" rx="2.5" />
          </g>
          <Swallow x={96} y={76} size={0.95} turn={-8} />
          <Swallow x={252} y={58} size={0.7} turn={14} />
        </>
      )
    case 'pista':
      return (
        <>
          <path fill="var(--a1)" d="M0 92 70 62H290L360 92V120H0z" />
          <path fill="var(--a2)" d="M0 104 80 78H280L360 104V130H0z" />
          <path fill="oklch(.5 .07 150)" d="M0 118H360V260H0z" />
          <path fill="oklch(.58 .15 40)" d="M148 118H212L440 260H-80z" />
          <g stroke="oklch(.96 .01 80)" strokeWidth="3.5">
            {Array.from({ length: 7 }, (_, i) => <path key={i} d={`M${148 + (i * 64) / 6} 118L${-80 + (i * 520) / 6} 260`} />)}
          </g>
          <path fill="oklch(.96 .01 80)" d="M6 206H354L364 213H-4z" />
          <g fill="oklch(.96 .01 80)" fontFamily="Anton, sans-serif" fontSize="34" textAnchor="middle">
            <text x="60" y="250">1</text><text x="140" y="250">2</text><text x="220" y="250">3</text><text x="300" y="250">4</text>
          </g>
        </>
      )
    case 'estoico':
      return (
        <>
          <circle cx="262" cy="84" r="52" fill="var(--sun)" />
          <path fill="var(--a1)" d="M0 214Q120 184 230 202T360 196V260H0z" />
          <path fill="var(--stone)" d="M22 70 124 26 226 70z" />
          <path fill="var(--shade)" d="M58 64 124 36 190 64z" />
          <rect x="26" y="70" width="196" height="14" fill="var(--stone)" />
          <path stroke="var(--shade)" strokeWidth="2" d="M26 77H222" />
          <Column x={48} /><Column x={99} /><Column x={150} /><Column x={201} />
          <Column x={286} top={146} broken />
          <rect x="14" y="227" width="220" height="9" fill="var(--stone)" /><rect x="4" y="236" width="240" height="9" fill="var(--shade)" />
          <path fill="var(--ground)" d="M0 244H360V260H0z" />
          <g transform="translate(322 236) rotate(-6)" fill="var(--stone)"><rect x="-22" y="-14" width="44" height="22" rx="3" /></g>
        </>
      )
    case 'guerrero':
      return (
        <>
          <path fill="var(--a1)" d="M0 206Q90 186 180 196T360 190V260H0z" />
          <g stroke="oklch(.62 .06 60)" strokeWidth="6"><path d="M32 260 74 10M346 260 316 14" /></g>
          <g fill="oklch(.88 .02 80)"><path d="M75 0 85 30 72 38 63 27z" /><path d="M315 4 326 32 316 42 305 33z" /></g>
          <circle cx="122" cy="160" r="88" fill="var(--a3)" />
          <circle cx="122" cy="160" r="75" fill="oklch(.45 .16 25)" />
          <path fill="var(--a3)" d="M122 104 165 208H146L122 146 98 208H79z" />
          <g transform="translate(248 156)">
            <path fill="oklch(.53 .19 26)" d="M-68 4C-70-70-38-112 0-112S70-70 68 4H48C48-46 28-70 0-70S-48-46-48 4z" />
            <path stroke="oklch(.4 .15 26)" strokeWidth="3" fill="none" d="M-62-34-46-26M-44-76-32-60M0-108V-74M44-76 32-60M62-34 46-26" />
            <path fill="oklch(.78 .11 78)" d="M-48 0C-48-46-28-68 0-68S48-46 48 0L46 62 20 94 10 88V30H-10V88L-20 94-46 62z" />
            <path fill="oklch(.68 .11 72)" d="M0-68C28-68 48-46 48 0L46 62 20 94 10 88V30L4 34 0-6z" />
            <path fill="var(--cover)" d="M-40 6C-30-8-16-6-7 6-12 18-32 20-40 6zM40 6C30-8 16-6 7 6 12 18 32 20 40 6zM-10 40 0 48 10 40V94H-10z" />
          </g>
        </>
      )
    case 'caballero':
      return (
        <>
          <path fill="var(--a1)" d="M0 260V196L40 196V180H52V196H76V180H88V196H112V260zM248 260V196H272V180H284V196H308V180H320V196H360V260z" />
          <Sword turn={42} />
          <Sword turn={-42} />
          <g transform="translate(180 140) scale(.74) translate(-180 -146)">
            <path fill="var(--a3)" d="M108 52H252V136C252 190 214 222 180 240 146 222 108 190 108 136z" />
            <path fill="oklch(.95 .01 85)" d="M116 60H244V136C244 184 210 213 180 230 150 213 116 184 116 136z" />
            <path fill="oklch(.5 .18 24)" d="M167 60H193V112H244V138H193V223L180 230 167 223V138H116V112H167z" />
          </g>
        </>
      )
    case 'belen':
      return (
        <>
          <path fill="var(--a1)" d="M232 66 150 260H320z" />
          <g fill="var(--a3)">
            {STARS.slice(0, 9).map(([x, y]) => <circle key={x} cx={x} cy={y + 14} r="1.5" />)}
            <path d="M232 4 239 58 278 65 239 72 232 150 225 72 186 65 225 58z" />
            <path d="M212 45 233 60 252 45 237 66 252 86 232 71 212 86 227 66z" />
          </g>
          <path fill="var(--a2)" d="M0 206Q90 176 190 196T360 186V260H0z" />
          <path fill="var(--night)" d="M0 260V226H24V204H58V214A17 17 0 0 1 92 214V226H112V190H146V220H164V206A19 19 0 0 1 202 206V224H222V198H256V228H274V212H312V222A15 15 0 0 1 342 222V230H360V260z" />
          <g fill="var(--a3)">
            <path d="M36 216h8v12h-8zM124 202h8v12h-8zM178 210h10v14h-10zM234 210h8v12h-8zM288 224h8v12h-8zM70 224h8v11h-8z" />
          </g>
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
