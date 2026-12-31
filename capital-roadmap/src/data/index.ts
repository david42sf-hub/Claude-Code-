import { createClaudeRepository, type ClaudeRuntime } from './claudeRepository'
import { createLocalStorageRepository } from './localStorageRepository'
import type { AccountRepository } from './repository'

/** Picks where data lives. To move to Supabase, return its repository here. */
export function createRepository(): AccountRepository {
  const runtime = (window as { claude?: Partial<ClaudeRuntime> }).claude
  if (typeof runtime?.use === 'function') return createClaudeRepository(runtime as ClaudeRuntime)
  return createLocalStorageRepository(() => window.localStorage)
}
