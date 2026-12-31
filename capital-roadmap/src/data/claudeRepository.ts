import type { Workspace } from '../domain/types'
import { parseWorkspace } from '../domain/validation'
import type { AccountRepository, LoadResult, Slot } from './repository'

/* The parts of the Claude page runtime this app uses. */
interface DocSnapshot {
  exists: boolean
  data(): Record<string, unknown> | undefined
  metadata: { fromCache: boolean; hasPendingWrites: boolean }
}
interface DocRef {
  set(data: Record<string, unknown>): Promise<void>
  delete(): Promise<void>
  onSnapshot(next: (snap: DocSnapshot) => void, error?: (e: { message: string }) => void): () => void
}
interface Db {
  doc(path: string): DocRef
}
interface User {
  id(): Promise<string | null>
}
export interface ClaudeRuntime {
  use(name: 'db'): Promise<Db | null>
  use(name: 'user'): Promise<User | null>
}

const SCHEMA_VERSION = 1
const TIMEOUT_MS = 20_000

function withTimeout<T>(promise: Promise<T>): Promise<T> {
  return Promise.race([
    promise,
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('Your private storage did not answer.')), TIMEOUT_MS),
    ),
  ])
}

/** Documents are capped at 256 KiB, so records are stored as compact tuples. */
function pack(workspace: Workspace): Record<string, unknown> {
  return {
    version: SCHEMA_VERSION,
    settings: workspace.settings,
    adjustments: workspace.adjustments,
    levelOverrides: workspace.levelOverrides,
    propFirms: workspace.propFirms,
    records: workspace.records.map((r) => [r.date, r.grossPnl, r.withdrawal, r.note]),
  }
}

function unpack(data: Record<string, unknown>) {
  const records = Array.isArray(data.records) ? (data.records as unknown[][]) : []
  return {
    ...data,
    records: records.map((row) => ({
      id: `r-${String(row[0])}`,
      date: row[0],
      grossPnl: row[1],
      withdrawal: row[2],
      note: row[3],
    })),
  }
}

/**
 * Storage for the version hosted on claude.ai: one private document per slot under
 * the viewer's own subtree, which nobody else can read.
 */
export function createClaudeRepository(runtime: ClaudeRuntime): AccountRepository {
  let refs: Promise<Record<Slot | 'active', DocRef>> | null = null
  const connect = () => {
    refs ??= withTimeout(Promise.all([runtime.use('db'), runtime.use('user')]))
      .then(async ([db, user]) => {
        const id = db && user ? await withTimeout(user.id()) : null
        if (!db || !id) throw new Error('Private storage is not available. Sign in to claude.ai.')
        const doc = (name: string) => db.doc(`data/users/${id}/${name}`)
        return { live: doc('live'), demo: doc('demo'), active: doc('active') }
      })
      .catch((error: unknown) => {
        refs = null
        throw error
      })
    return refs
  }

  /** Resolves only with an answer the store confirmed, never with a cached guess. */
  const read = async (name: Slot | 'active') => {
    const ref = (await connect())[name]
    let stop = () => {}
    try {
      return await withTimeout(
        new Promise<Record<string, unknown> | null>((resolve, reject) => {
          stop = ref.onSnapshot((snap) => {
            if (!snap.metadata.fromCache) resolve(snap.exists ? (snap.data() ?? null) : null)
          }, reject)
        }),
      )
    } finally {
      stop()
    }
  }

  let pendingWrites = 0
  const known = new Map<string, string>()
  const remember = (name: string, data: unknown) => known.set(name, JSON.stringify(data ?? null))
  const write = async (name: Slot | 'active', data: Record<string, unknown> | null) => {
    pendingWrites++
    try {
      const ref = (await connect())[name]
      remember(name, data)
      await (data ? ref.set(data) : ref.delete())
    } finally {
      pendingWrites--
    }
  }

  return {
    async load(slot): Promise<LoadResult> {
      const data = await read(slot)
      remember(slot, data)
      if (!data) return { status: 'empty' }
      const parsed =
        data.version === SCHEMA_VERSION
          ? parseWorkspace(unpack(data))
          : { ok: false as const, errors: [`Unknown data version: ${String(data.version)}.`] }
      return parsed.ok
        ? { status: 'ok', workspace: parsed.value }
        : { status: 'corrupt', raw: JSON.stringify(data), errors: parsed.errors }
    },
    save: (slot, workspace) => write(slot, pack(workspace)),
    remove: (slot) => write(slot, null),
    async loadActiveSlot() {
      const data = await read('active')
      remember('active', data)
      return data?.slot === 'demo' ? 'demo' : 'live'
    },
    saveActiveSlot: (slot) => write('active', { slot }),
    subscribe(onChange) {
      let stopped = false
      const stops: (() => void)[] = []
      connect().then(
        (docs) => {
          if (stopped) return
          for (const name of ['live', 'demo', 'active'] as const) {
            stops.push(
              docs[name].onSnapshot(
                (snap) => {
                  if (snap.metadata.fromCache || snap.metadata.hasPendingWrites || pendingWrites) return
                  if (!known.has(name)) return
                  const body = JSON.stringify((snap.exists ? snap.data() : null) ?? null)
                  if (canonical(body) !== canonical(known.get(name)!)) onChange()
                },
                () => {},
              ),
            )
          }
        },
        () => {},
      )
      return () => {
        stopped = true
        for (const stop of stops) stop()
      }
    },
  }
}

/** Key order can change in transit; compare content only. */
function canonical(json: string): string {
  const sort = (value: unknown): unknown =>
    Array.isArray(value)
      ? value.map(sort)
      : value && typeof value === 'object'
        ? Object.fromEntries(
            Object.entries(value)
              .sort(([a], [b]) => a.localeCompare(b))
              .map(([key, item]) => [key, sort(item)]),
          )
        : value
  return JSON.stringify(sort(JSON.parse(json)))
}
