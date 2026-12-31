import { describe, expect, it } from 'vitest'
import { emptyWorkspace } from '../src/domain/defaults'
import { profitPerTrade, targetsFor } from '../src/domain/levels'
import { emptyPropFirms } from '../src/domain/propFirms'
import type { Workspace } from '../src/domain/types'
import { parseWorkspace } from '../src/domain/validation'
import { roughTime, sizeOf } from '../src/lib/format'

const { settings } = emptyWorkspace()
const level = (minis: number, unit: 'mini' | 'micro') => ({ ...settings.levels[0]!, minis, unit })

describe('minis and micros', () => {
  it('values a micro at a tenth of a mini', () => {
    expect(profitPerTrade(level(1, 'micro'), settings)).toBe(40)
    expect(targetsFor(level(5, 'micro'), settings)).toEqual({
      grossProfit: 600, withdrawal: 300, reinvestment: 300, maxLoss: 600,
    })
    expect(targetsFor(level(10, 'micro'), settings)).toEqual(targetsFor(level(1, 'mini'), settings))
    expect(profitPerTrade(level(3, 'micro'), { profitPerTradePerMini: 333.33 })).toBe(100)
  })
  it('rounds long stretches of time', () => {
    expect([1, 10, 36, 140, 200, 365, 800].map(roughTime)).toEqual([
      '1 day', 'about 1 week', 'about 5 weeks', 'about 20 weeks', 'about 7 months', 'about 12 months', 'about 2.2 years',
    ])
  })
  it('names the size', () => {
    expect([sizeOf(level(1, 'mini')), sizeOf(level(1, 'micro')), sizeOf(level(5, 'micro'))]).toEqual(['1 mini', '1 micro', '5 micros'])
  })
  it('keeps the choice, and reads older data as minis', () => {
    const workspace: Workspace = {
      ...emptyWorkspace(),
      settings: { ...settings, levels: [level(5, 'micro'), ...settings.levels.slice(1)] },
      propFirms: {
        ...emptyPropFirms(),
        accounts: [{
          id: 'a', firm: 'Apex', size: 50_000, status: 'evaluation', startedOn: '2027-01-04', fundedOn: null,
          endedOn: null, result: 0, profitTarget: null, maxLoss: null, contracts: 8, unit: 'micro', note: '',
        }],
      },
    }
    expect(parseWorkspace(workspace)).toMatchObject({ ok: true, value: workspace })
    const old = structuredClone(workspace) as unknown as {
      settings: { levels: Record<string, unknown>[] }
      propFirms: { accounts: Record<string, unknown>[] }
    }
    for (const item of [...old.settings.levels, ...old.propFirms.accounts]) delete item.unit
    delete old.propFirms.accounts[0]!.contracts
    const parsed = parseWorkspace(old)
    expect(parsed).toMatchObject({ ok: true, value: { propFirms: { accounts: [{ contracts: null, unit: 'mini' }] } } })
    expect(parsed.ok && parsed.value.settings.levels.every((item) => item.unit === 'mini')).toBe(true)
    old.settings.levels[0]!.unit = 'lot'
    expect(parseWorkspace(old).ok).toBe(false)
  })
})
