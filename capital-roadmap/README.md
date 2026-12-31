# Trading Capital Roadmap

Dashboard for growing a trading account from $20,000 to $80,000 through capital levels: four by default, and up to 12 of your own. It tracks the balance, daily, weekly and monthly targets, withdrawals, reinvestment and the daily loss limit. It is independent from the trading diary at the root of this repository.

Two dark themes, chosen in Settings and remembered per browser: Glass (default) and Solid. Both are sets of color variables in `src/index.css`.

React, TypeScript, Tailwind CSS, Recharts and Lucide. No server.

## Run it

Requires Node.js 22.13 or newer.

```bash
npm install
npm run dev        # development server
npm run build      # production files in dist/
npm test           # formulas, levels, aggregation, CSV, backup, storage
```

`npm run build:page` writes the whole app to one file, `dist-page/index.html`, for hosting it as a single page.

## How the numbers work

- **Closing balance** = opening balance + gross P&L − withdrawal. Reinvestment is the profit left in the account, so it is already inside the balance and never added again.
- **Gross P&L** means before withdrawals. *Net profit* is winning days minus losing days. *Total reinvested* counts winning days only, so net growth = reinvested − losses (minus any withdrawal larger than that day's profit).
- **Total wealth** = current balance + accumulated withdrawals.
- **Losing days** have no withdrawal and no reinvestment.
- **Levels** depend on the highest balance reached before the session. Crossing a threshold takes effect on the next trading day. Losses never lower the level; a manual choice in Settings applies from its date onward. Levels can be added, edited and removed in Settings; they are numbered by threshold, and a manual choice follows its level or returns to automatic if that level is removed.
- **Targets**: gross profit = trades × contracts × profit per trade. Each level trades minis or micros; a micro is a tenth of a mini. Each level has its own reinvested percentage, and the rest is withdrawn; data saved with a single withdrawal percentage keeps it in every level. Maximum daily loss = one gross profit target, however much is reinvested; the multiple can be changed. Older data, where it was a multiple of the reinvestment, keeps the same limit.
- **Day by day plan** (Daily Performance, and the PDF) lists the target and loss limit of each trading day. Days ahead assume every target is met. It skips weekends, January 1, December 25 and the 2027 holidays of the Compound table.
- **Percentages** compare an amount with the balance the day, week or month opened with. Totals and growth compare with the starting capital, and level parameters with the level's threshold.
- **Weeks and months** add up each recorded day at its own level. Planned days without a result use the level in force at the end of the period. If more days are recorded than planned, all of them count.
- **Daily risk** = the day's realized net loss ÷ limit. A profit uses no capacity and does not raise the limit. Warning at 75%, critical at 90%, breached at 100%.
- **Maximum drawdown** is measured on accumulated P&L, so withdrawals and deposits don't count as drawdown.
- **Balance adjustments** (setting the current balance by hand) move the balance but are never profit, loss or withdrawal.
- **Changing settings** recalculates targets, levels and limits for all recorded days. Recorded results and withdrawals stay as entered.
- **Projections** are theoretical. Losing days are spread evenly instead of drawn at random, so the same inputs always give the same result.
- **Time to each level** (overview, roadmap, PDF) assumes every target is met until there are results, then follows them, with the plan's date beside it.
- **Goal dates** continue your recorded win rate, average win and loss (as % of target and limit) and actual withdrawal share. Dates follow the calendar of the day by day plan, or your real frequency if it is lower after four weeks. Under 20 recorded days they are marked as an early estimate.
- **Start date** (optional, Settings) is where the plan begins. Earlier results stay saved but are not counted, and until the first trading day arrives the app shows that day's target.
- **Edit plan** (Overview and Roadmap; the same form as in Settings) changes the plan and previews its targets, dates and year-end totals before saving. Recorded results and withdrawals never change. Once there are results, the plan line they are measured against can restart from the current balance (`planStart`).
- **Compound** is a theoretical table for 2027, separate from the account and its levels. Capital, daily gain, reinvested share and start date can be edited; the original is $20,000 growing 2% a day with 95% reinvested. Its daily target is shown beside the account's own, for reference only, and the overview charts it against the account's plan level by level, with the recorded results as a third line, and to the end of 2027, with what each leaves and takes out, and how long it takes to each step from $1,000 to $100,000. The rule lives in `src/domain/compound.ts` and is tested against the original table in `tests/fixtures/`.
- **Prop Firms** is separate from the account: nothing in it moves the balance, levels or targets. Invested is every cost you paid, collected is every payout received, and net is the difference. An account's own result is money inside the firm and is not counted. Roadmap steps are written by the trader and stay reached once met; a funded account stops counting the day it ends. Estimated dates continue the average since the first cost or payout, from 2 payouts and 14 days on. Formulas are in `src/domain/propFirms.ts`.

## Data

**Download PDF** (sidebar and Settings) creates a printable report with everything: summary, milestone dates, daily, weekly and monthly results, settings, prop firms and the Compound table. `src/domain/report.ts` decides the contents and `src/lib/reportPdf.ts` lays them out.

Records are saved in the browser's LocalStorage. They stay in that browser: use **Settings → Download backup** regularly. Demo data lives in a separate slot and never mixes with real records.

CSV import needs the columns `date` (YYYY-MM-DD) and `gross_pnl`; `withdrawal` and `note` are optional. Balances and levels in the file are ignored and recalculated.

## Structure

| Folder | Contents |
|---|---|
| `src/domain` | All formulas, as pure functions without React |
| `src/data` | Storage, CSV and backup |
| `src/state` | Account state and navigation |
| `src/components`, `src/pages` | Interface |
| `tests` | Vitest specs |

### Moving to Supabase

The app only reaches storage through the `AccountRepository` interface in `src/data/repository.ts`. Write a `createSupabaseRepository(client)` that implements it and return it from `createRepository()` in `src/data/index.ts`; nothing else changes. `load` must reject when the data cannot be read (never return `empty`), so a connection failure can't lead to overwriting real records. `src/data/claudeRepository.ts`, used when the app is hosted on claude.ai, is a working example of a remote implementation.
