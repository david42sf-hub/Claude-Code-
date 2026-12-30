import { parseWorkspace } from '../domain/validation'
import type { AccountRepository, LoadResult, Slot } from './repository'

const PREFIX = 'trading-capital-roadmap'
const SCHEMA_VERSION = 1
const slotKey = (slot: Slot) => `${PREFIX}:${slot}`
const ACTIVE_KEY = `${PREFIX}:active`

/** Takes a getter because a browser that blocks storage throws on access. */
export function createLocalStorageRepository(getStorage: () => Storage): AccountRepository {
  return {
    async load(slot): Promise<LoadResult> {
      const raw = getStorage().getItem(slotKey(slot))
      if (raw === null) return { status: 'empty' }
      let data: unknown
      try {
        data = JSON.parse(raw)
      } catch {
        return { status: 'corrupt', raw, errors: ['The stored data is not valid JSON.'] }
      }
      const version = (data as { version?: unknown } | null)?.version
      if (version !== SCHEMA_VERSION)
        return { status: 'corrupt', raw, errors: [`Unknown data version: ${String(version)}.`] }
      const parsed = parseWorkspace((data as { workspace?: unknown }).workspace)
      return parsed.ok
        ? { status: 'ok', workspace: parsed.value }
        : { status: 'corrupt', raw, errors: parsed.errors }
    },
    async save(slot, workspace) {
      getStorage().setItem(slotKey(slot), JSON.stringify({ version: SCHEMA_VERSION, workspace }))
    },
    async remove(slot) {
      getStorage().removeItem(slotKey(slot))
    },
    async loadActiveSlot() {
      return getStorage().getItem(ACTIVE_KEY) === 'demo' ? 'demo' : 'live'
    },
    async saveActiveSlot(slot) {
      getStorage().setItem(ACTIVE_KEY, slot)
    },
    subscribe(onChange) {
      const listener = (event: StorageEvent) => {
        if (event.key === null || event.key.startsWith(`${PREFIX}:`)) onChange()
      }
      window.addEventListener('storage', listener)
      return () => window.removeEventListener('storage', listener)
    },
  }
}
