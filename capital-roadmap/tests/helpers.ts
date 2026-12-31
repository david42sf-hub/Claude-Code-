import { addDays, weekday } from '../src/domain/dates'
import { emptyWorkspace } from '../src/domain/defaults'
import type { DailyRecord, Workspace } from '../src/domain/types'

export const record = (date: string, grossPnl: number, withdrawal = 0): DailyRecord => ({
  id: date,
  date,
  grossPnl,
  withdrawal,
  note: '',
})

export const withRecords = (...records: DailyRecord[]): Workspace => ({
  ...emptyWorkspace(),
  records,
})

/** The next `count` weekdays starting at `from`. */
export function weekdays(from: string, count: number): string[] {
  const dates: string[] = []
  for (let date = from; dates.length < count; date = addDays(date, 1))
    if (weekday(date) % 6 !== 0) dates.push(date)
  return dates
}
