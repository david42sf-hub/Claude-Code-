import SwiftUI

struct MonthView: View {
    @Environment(Store.self) private var store
    var edit: (PlanDraft) -> Void
    @State private var day: DayRef?
    @State private var next: PlanDraft?

    var body: some View {
        @Bindable var store = store
        let m = store.month, p = store.planner, range = Year.range(m), name = Year.months[m]
        GeometryReader { geo in
            ScrollView {
                VStack(spacing: 12) {
                    VStack(spacing: 10) {
                        HStack {
                            Text(name.prefix(1).uppercased() + name.dropFirst() + " 2027").font(.title2.weight(.semibold))
                            Spacer()
                            Button { store.month -= 1 } label: { RoundIcon(name: "chevron.left") }.disabled(m == 0).opacity(m == 0 ? 0.35 : 1).accessibilityLabel("Mes anterior")
                            Button { store.month += 1 } label: { RoundIcon(name: "chevron.right") }.disabled(m == 11).opacity(m == 11 ? 0.35 : 1).accessibilityLabel("Mes siguiente")
                        }
                        HStack(spacing: 0) { ForEach(Year.shortWeekdays, id: \.self) { Text($0).font(.footnote).foregroundStyle(Theme.soft).frame(maxWidth: .infinity, alignment: .leading).padding(.leading, 6) } }
                        CalendarBoard(style: .month(m), width: max(geo.size.width - 44, 200), edit: edit, openDay: { day = DayRef(id: $0) })
                    }
                    .card(12)

                    VStack(alignment: .leading, spacing: 2) {
                        Text("Objetivo de \(name)").foregroundStyle(Theme.soft)
                        Text(Num.text(p.target(m))).font(.system(size: 50, weight: .semibold)).tracking(-2).lineLimit(1).minimumScaleFactor(0.5).accessibilityIdentifier("objetivoMes")
                        Text(p.unit)
                        Text("\(Num.signed(p.diff / 12)) \(p.unit) este mes. " + (p.lastEntry(in: m).map { "Último registro: \(Num.with($0.value, p.unit)) el \(Year.short(Year.index($0.day) ?? 0))." } ?? "Aún sin resultados registrados."))
                            .font(.subheadline).foregroundStyle(Theme.soft).padding(.top, 8)
                    }
                    .card()

                    list(p, range, name).card()
                }
                .padding(.horizontal, 10).padding(.bottom, 80)
            }
            .scrollIndicators(.hidden)
        }
        .sheet(item: $day, onDismiss: { if let n = next { next = nil; edit(n) } }) { DaySheet(day: $0.id) { next = $0 } }
    }

    private func list(_ p: Planner, _ range: Range<Int>, _ name: String) -> some View {
        let plans = p.plans.filter { $0.start < range.upperBound && $0.end >= range.lowerBound }.sorted { ($0.start, $0.end) < ($1.start, $1.end) }
        let routines = p.routines.compactMap { r in let d = r.dates.filter(range.contains); return d.isEmpty ? nil : (r, d) }
        return VStack(alignment: .leading, spacing: 4) {
            Text("Planes de \(name)").font(.headline)
            if plans.isEmpty && routines.isEmpty { Text("Nada todavía. Toca un día o arrastra sobre varios para añadir un plan.").font(.subheadline).foregroundStyle(Theme.soft) }
            ForEach(plans) { q in
                ItemRow(item: .init(source: .plan(q), done: q.done), detail: Year.span(q.start, q.end), toggle: { store.commit { $0.toggle(.init(source: .plan(q), done: q.done), on: q.start) } }) { edit(PlanDraft(q)) }
                Divider().overlay(Theme.line)
            }
            ForEach(routines, id: \.0.id) { r, dates in
                ItemRow(item: .init(source: .routine(r), done: false), detail: "\(r.weekdaysText), \(dates.filter(r.isDone).count) de \(dates.count) hechos") { edit(PlanDraft(r)) }
                Divider().overlay(Theme.line)
            }
        }
    }
}
