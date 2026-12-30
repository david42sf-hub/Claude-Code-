import { describe, expect, it } from 'vitest'
import { parseBackup, serializeBackup } from '../src/data/backup'
import { createClaudeRepository, type ClaudeRuntime } from '../src/data/claudeRepository'
import { exportCsv, parseCsv } from '../src/data/csv'
import { createLocalStorageRepository } from '../src/data/localStorageRepository'
import { createDemoWorkspace } from '../src/domain/demo'
import { buildLedger } from '../src/domain/ledger'
import { record, withRecords } from './helpers'

const TODAY = '2026-06-12'
const demo = createDemoWorkspace(TODAY)

function memoryStorage(): Storage {
  const map = new Map<string, string>()
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => void map.set(key, value),
    removeItem: (key) => void map.delete(key),
    clear: () => map.clear(),
    key: () => null,
    get length() {
      return map.size
    },
  }
}

describe('CSV', () => {
  it('round-trips every record, including awkward notes', () => {
    const workspace = withRecords(
      { ...record('2026-03-02', 1_200.5, 600.25), note: 'FOMC, "half size"\nsecond line' },
      { ...record('2026-03-03', -400), note: '=SUM(A1)' },
    )
    const csv = exportCsv(buildLedger(workspace))
    expect(csv).toContain("'=SUM(A1)")
    const { records, errors, warnings } = parseCsv(csv, TODAY)
    expect(errors).toEqual([])
    expect(warnings).toEqual([])
    expect(records).toEqual(workspace.records.map(({ id: _, ...rest }) => rest))
  })

  it('round-trips the demo account to the same balance', () => {
    const { records } = parseCsv(exportCsv(buildLedger(demo)), TODAY)
    const restored = buildLedger(withRecords(...records.map((r) => ({ ...r, id: r.date }))))
    expect(restored.balance).toBe(buildLedger(demo).balance)
  })

  it('reports bad rows by line and keeps the good ones', () => {
    const { records, errors } = parseCsv(
      [
        'date,gross_pnl,withdrawal',
        '2026-03-02,1200,600',
        '2026-03-02,100,0',
        '2026-13-01,100,0',
        '2026-03-04,abc,0',
        '2026-03-05,-100,50',
        '2027-01-01,100,0',
      ].join('\n'),
      TODAY,
    )
    expect(records).toHaveLength(1)
    expect(errors.map((e) => e.line)).toEqual([3, 4, 5, 6, 7])
  })

  it('accepts spreadsheet variants', () => {
    const text = '\uFEFFDate;Gross PnL;Withdrawal\r\n03/04/2026;"$1,200.00";600\r\n'
    expect(parseCsv(text, TODAY)).toMatchObject({ hasSlashDates: true, records: [{ date: '2026-03-04', grossPnl: 1200 }] })
    expect(parseCsv(text, TODAY, 'dmy').records[0]!.date).toBe('2026-04-03')
  })

  it('requires the key columns', () => {
    expect(parseCsv('foo,bar\n1,2', TODAY).errors).toHaveLength(1)
    expect(parseCsv('', TODAY).errors).toHaveLength(1)
  })

  it('warns when a reinvestment contradicts the formula', () => {
    const csv = 'date,gross_pnl,withdrawal,reinvestment\n2026-03-02,1200,600,1200'
    expect(parseCsv(csv, TODAY).warnings).toHaveLength(1)
  })
})

describe('backup', () => {
  it('restores the exact workspace', () => {
    const parsed = parseBackup(serializeBackup(demo, true))
    expect(parsed).toEqual({ ok: true, value: { workspace: demo, demo: true } })
  })
  it('rejects other files', () => {
    expect(parseBackup('nope').ok).toBe(false)
    expect(parseBackup('{}').ok).toBe(false)
    expect(parseBackup('null').ok).toBe(false)
  })
})

describe('local storage', () => {
  it('persists, keeps slots apart and reports damaged data untouched', async () => {
    const storage = memoryStorage()
    const repository = createLocalStorageRepository(() => storage)
    expect(await repository.load('live')).toEqual({ status: 'empty' })
    await repository.save('demo', demo)
    await repository.save('live', withRecords(record('2026-03-02', 100)))
    expect(await createLocalStorageRepository(() => storage).load('demo')).toEqual({ status: 'ok', workspace: demo })
    await repository.remove('demo')
    expect(await repository.load('live')).toMatchObject({ status: 'ok', workspace: { records: [{ grossPnl: 100 }] } })
    storage.setItem('trading-capital-roadmap:live', '{broken')
    expect(await repository.load('live')).toMatchObject({ status: 'corrupt', raw: '{broken' })
  })
})

describe('hosted storage', () => {
  function runtime(options: { cachedFirst?: boolean; db?: boolean } = {}) {
    const docs = new Map<string, Record<string, unknown>>()
    const listeners = new Map<string, Set<() => void>>()
    const doc = (path: string) => {
      const emit = () => listeners.get(path)?.forEach((listener) => listener())
      return {
        async set(data: Record<string, unknown>) {
          docs.set(path, structuredClone(data))
          emit()
        },
        async delete() {
          docs.delete(path)
          emit()
        },
        onSnapshot(next: (snap: never) => void) {
          const send = (fromCache: boolean) => {
            const data = fromCache ? undefined : docs.get(path)
            next({ exists: !!data, data: () => data, metadata: { fromCache, hasPendingWrites: false } } as never)
          }
          const listener = () => send(false)
          queueMicrotask(() => {
            if (options.cachedFirst) send(true)
            send(false)
          })
          listeners.set(path, (listeners.get(path) ?? new Set()).add(listener))
          return () => void listeners.get(path)?.delete(listener)
        },
      }
    }
    const claude = {
      use: async (name: string) =>
        name === 'user' ? { id: async () => 'u1' } : options.db === false ? null : { doc },
    } as unknown as ClaudeRuntime
    return { claude, docs, doc }
  }

  it('saves privately and reads back, ignoring an empty cached answer', async () => {
    const { claude, docs } = runtime({ cachedFirst: true })
    await createClaudeRepository(claude).save('live', demo)
    expect([...docs.keys()]).toEqual(['data/users/u1/live'])
    const loaded = await createClaudeRepository(claude).load('live')
    const strip = (records: typeof demo.records) => records.map(({ id: _, ...rest }) => rest)
    expect(loaded.status).toBe('ok')
    if (loaded.status === 'ok') {
      expect(strip(loaded.workspace.records)).toEqual(strip(demo.records))
      expect(loaded.workspace.settings).toEqual(demo.settings)
    }
  })

  it('fails instead of pretending the account is empty', async () => {
    await expect(createClaudeRepository(runtime({ db: false }).claude).load('live')).rejects.toThrow()
  })

  it('notifies about changes made elsewhere but not about its own', async () => {
    const { claude, doc } = runtime()
    const repository = createClaudeRepository(claude)
    await repository.load('live')
    let changes = 0
    repository.subscribe(() => changes++)
    await new Promise((resolve) => setTimeout(resolve, 5))
    await repository.save('live', demo)
    expect(changes).toBe(0)
    await doc('data/users/u1/live').set({ version: 1 })
    expect(changes).toBe(1)
  })
})
