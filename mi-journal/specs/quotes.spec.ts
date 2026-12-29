import { expect, it } from 'vitest'
import { addDays } from '../src/dates'
import { LOOKS, lookOf } from '../src/looks'
import { quoteFor } from '../src/quotes'

it('cada día del año tiene su frase, sin repetir ninguna', () => {
  const seen = new Set<string>()
  for (let d = '2028-01-01'; d <= '2028-12-31'; d = addDays(d, 1)) {
    const { text, source } = quoteFor(d)
    expect(source, d).toBeTruthy()
    seen.add(text)
  }
  expect(seen.size).toBe(366)
  expect(quoteFor('2026-12-25').source).toBe('Lucas 2:11')
  expect(quoteFor('2027-03-01')).toEqual(quoteFor('2028-03-01'))
})

it('en automático, cada mes tiene un tema distinto; uno elegido a mano se queda', () => {
  const looks = Array.from({ length: 12 }, (_, i) => lookOf('auto', `2027-${String(i + 1).padStart(2, '0')}`))
  expect(new Set(looks).size).toBe(12)
  expect([looks[0], looks[8], looks[11]]).toEqual(['camino', 'apertura', 'belen'])
  expect(lookOf('ring', '2027-04')).toBe('ring')
  expect(LOOKS).toHaveLength(13)
})
