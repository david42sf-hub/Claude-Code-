import { useSyncExternalStore } from 'react'

export const ROUTES = [
  'overview',
  'roadmap',
  'daily',
  'weekly',
  'monthly',
  'analytics',
  'projections',
  'compound',
  'propfirms',
  'preferences',
] as const
export type Route = (typeof ROUTES)[number]

function read(): Route {
  const hash = window.location.hash.slice(1)
  return (ROUTES as readonly string[]).includes(hash) ? (hash as Route) : 'overview'
}

function subscribe(onChange: () => void) {
  window.addEventListener('hashchange', onChange)
  return () => window.removeEventListener('hashchange', onChange)
}

export function useRoute(): Route {
  return useSyncExternalStore(subscribe, read)
}
