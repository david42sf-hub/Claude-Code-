import { describe, expect, it } from 'vitest'
import { emptyWorkspace } from '../src/domain/defaults'
import { buildLedger } from '../src/domain/ledger'
import { applySettings, insertLevel } from '../src/domain/levels'
import type { Workspace } from '../src/domain/types'
import { parseWorkspace, validateSettings } from '../src/domain/validation'
import { placeLabels } from '../src/components/Rail'
import { record } from './helpers'

const base: Workspace = {
  ...emptyWorkspace(),
  records: [record('2027-01-04', 1_000), record('2027-01-05', 1_000), record('2027-01-06', 1_000)],
  levelOverrides: [
    { from: '2027-01-05', levelId: 3 },
    { from: '2027-01-06', levelId: null },
  ],
}
const { settings } = base
const save = (levels: typeof settings.levels, workspace = base) =>
  applySettings(workspace, { ...workspace.settings, levels })

describe('adding and removing levels', () => {
  it('puts a new level in its place and copies the one below', () => {
    const below = insertLevel(settings.levels, 5_000)
    expect(below.map((level) => level.threshold)).toEqual([5_000, 20_000, 30_000, 40_000, 50_000])
    expect(below[0]).toMatchObject({ tradesPerDay: 3, minis: 1, unit: 'mini' })
    const two = insertLevel(below, 60_000)
    expect(two.at(-1)).toMatchObject({ threshold: 60_000, tradesPerDay: 5, minis: 2 })
    expect(new Set(two.map((level) => level.id)).size).toBe(6)
  })
  it('numbers levels again and keeps manual choices on the same level', () => {
    const next = save(insertLevel(settings.levels, 5_000))
    expect(next.settings.levels.map((level) => level.id)).toEqual([1, 2, 3, 4, 5])
    expect(next.levelOverrides.map((item) => item.levelId)).toEqual([4, null])
    const thresholds = (workspace: Workspace) => buildLedger(workspace).days.map((day) => day.level.threshold)
    expect(thresholds(next)).toEqual(thresholds(base))
    expect(parseWorkspace(next).ok).toBe(true)
  })
  it('returns to automatic when the chosen level is removed, and the data still opens', () => {
    const next = save(settings.levels.filter((level) => level.id !== 3))
    expect(next.levelOverrides[0]!.levelId).toBeNull()
    expect(next.settings.levels.map((level) => [level.id, level.threshold])).toEqual([[1, 20_000], [2, 30_000], [3, 50_000]])
    expect(parseWorkspace(next).ok).toBe(true)
    expect(parseWorkspace(save([settings.levels[0]!])).ok).toBe(true)
  })
  it('changes nothing else when levels stay the same', () => {
    expect(applySettings(base, settings)).toEqual(base)
  })
  it('limits how many there are', () => {
    let levels = settings.levels
    for (let index = 1; index <= 8; index++) levels = insertLevel(levels, index * 1_000)
    expect(validateSettings({ ...settings, levels })).toEqual({})
    expect(validateSettings({ ...settings, levels: insertLevel(levels, 9_000) })).toHaveProperty('levels')
  })
})

describe('names on the progress line', () => {
  it('keeps the most important ones and never lets two touch', () => {
    const labels = placeLabels([0, 5, 10, 50, 97, 100], [5, 1, 0, 2, 3, 4], 1000, 88)
    expect([...labels.keys()]).toEqual([5, 1, 2, 3].filter((index) => labels.has(index)))
    expect(labels.has(5) && labels.has(1) && labels.has(3)).toBe(true)
    expect(labels.has(0) || labels.has(4)).toBe(false)
    const lefts = [...labels.values()].map((label) => label.left).sort((a, b) => a - b)
    for (let index = 1; index < lefts.length; index++) expect(lefts[index]! - lefts[index - 1]!).toBeGreaterThanOrEqual(88)
    expect(lefts.at(-1)! + 88).toBeLessThanOrEqual(1000)
  })
})
