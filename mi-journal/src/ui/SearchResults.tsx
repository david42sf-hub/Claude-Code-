import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { allDays } from '../db'
import { countSheets, longDate, type SheetKey } from '../dates'
import { search } from '../search'

const PAGE = 50

interface Props {
  query: string
  selected: SheetKey
  onOpen: (key: SheetKey) => void
}

export function SearchResults({ query, selected, onOpen }: Props) {
  const results = useLiveQuery(async () => search(await allDays(), query), [query])
  const [shown, setShown] = useState(PAGE)
  if (!results) return <div className="results" />
  return (
    <section className="results" aria-label="Resultados de la búsqueda">
      <p role="status">
        {results.length === 0 ? 'Ninguna hoja contiene eso.' : countSheets(results.map((r) => r.date))}
      </p>
      <ul>
        {results.slice(0, shown).map((r) => (
          <li key={r.date}>
            <button type="button" className={r.date === selected ? 'on' : ''} onClick={() => onOpen(r.date)}>
              <strong>{longDate(r.date)}</strong>
              <span>{r.snippet.map((p, i) => (p.hit ? <mark key={i}>{p.text}</mark> : p.text))}</span>
            </button>
          </li>
        ))}
      </ul>
      {results.length > shown && (
        <button type="button" className="secondary" onClick={() => setShown((n) => n + PAGE)}>Mostrar más</button>
      )}
    </section>
  )
}
