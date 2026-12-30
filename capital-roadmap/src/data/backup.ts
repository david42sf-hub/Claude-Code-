import type { Workspace } from '../domain/types'
import { parseWorkspace, type Result } from '../domain/validation'

const APP = 'trading-capital-roadmap'
const BACKUP_VERSION = 1

export function serializeBackup(workspace: Workspace, isDemo: boolean, now = new Date()): string {
  return JSON.stringify(
    { app: APP, version: BACKUP_VERSION, exportedAt: now.toISOString(), demo: isDemo, workspace },
    null,
    2,
  )
}

export function parseBackup(text: string): Result<{ workspace: Workspace; demo: boolean }> {
  let data: Record<string, unknown> | null
  try {
    data = JSON.parse(text)
  } catch {
    return { ok: false, errors: ['This file is not valid JSON.'] }
  }
  if (data?.app !== APP) return { ok: false, errors: ['This is not a Trading Capital Roadmap backup.'] }
  if (data.version !== BACKUP_VERSION)
    return { ok: false, errors: [`Backup version ${String(data.version)} is not supported.`] }
  const parsed = parseWorkspace(data.workspace)
  return parsed.ok
    ? { ok: true, value: { workspace: parsed.value, demo: data.demo === true } }
    : parsed
}
