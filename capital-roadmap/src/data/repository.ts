import type { Workspace } from '../domain/types'

/** Real records and demo records live in separate slots and never mix. */
export type Slot = 'live' | 'demo'

export type LoadResult =
  | { status: 'empty' }
  | { status: 'ok'; workspace: Workspace }
  /** Unreadable data is reported with its raw text, never silently replaced. */
  | { status: 'corrupt'; raw: string; errors: string[] }

/**
 * The only door to persistence. The app never touches a storage API directly, so
 * a Supabase implementation just has to satisfy this interface (see README).
 */
export interface AccountRepository {
  load(slot: Slot): Promise<LoadResult>
  save(slot: Slot, workspace: Workspace): Promise<void>
  remove(slot: Slot): Promise<void>
  loadActiveSlot(): Promise<Slot>
  saveActiveSlot(slot: Slot): Promise<void>
  /** Notifies when another tab or device changed the data. Returns the unsubscriber. */
  subscribe(onChange: () => void): () => void
}
