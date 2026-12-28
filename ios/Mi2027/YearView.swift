import SwiftUI

struct DayRef: Identifiable { var id: Int }

struct YearView: View {
    @Environment(Store.self) private var store
    @Environment(\.accessibilityReduceMotion) private var still
    var edit: (PlanDraft) -> Void
    @State private var filter = Filter.all
    @State private var day: DayRef?
    @State private var next: PlanDraft?

    var body: some View {
        let p = store.planner
        GeometryReader { geo in
            ScrollView {
                VStack(spacing: 12) {
                    sky(p)
                    VStack(alignment: .leading, spacing: 12) {
                        VStack(alignment: .leading, spacing: 3) {
                            Text("Los 365 días").font(.headline)
                            Text(summary(p)).font(.footnote).foregroundStyle(Theme.soft).accessibilityIdentifier("resumen")
                        }
                        modePicker
                        filters
                        if !p.routines.isEmpty { routines(p) }
                        CalendarBoard(style: store.timeline ? .timeline : .grid, width: max(geo.size.width - 44, 200), filter: filter, edit: edit, openDay: { day = DayRef(id: $0) })
                        Text("Toca un día para ver o añadir. Para arrastrar, desliza el dedo de lado o mantén pulsado. El nombre del mes abre su calendario.").font(.footnote).foregroundStyle(Theme.soft)
                    }
                    .card(12)
                }
                .padding(.horizontal, 10).padding(.bottom, 80)
            }
            .scrollIndicators(.hidden)
        }
        .sheet(item: $day, onDismiss: { if let n = next { next = nil; edit(n) } }) { DaySheet(day: $0.id) { next = $0 } }
        .onAppear(perform: fly)
        .onChange(of: p.progress) { fly() }
    }

    /// El cohete viaja hasta donde lo ha llevado el último resultado registrado.
    private func fly() {
        let to = store.planner.progress
        guard let from = store.shownProgress, from != to, !still else { store.shownProgress = to; return }
        withAnimation(.easeInOut(duration: 0.9 + 1.4 * abs(to - from)).delay(0.25)) { store.shownProgress = to }
    }

    private func sky(_ p: Planner) -> some View {
        let left = -store.today, progress = store.shownProgress ?? p.progress
        return VStack(alignment: .leading, spacing: 4) {
            Group {
                HStack(spacing: 10) {
                    Text("2027").font(.title.weight(.semibold)).tracking(-1)
                    VStack(alignment: .leading, spacing: 0) {
                        Text(left > 0 ? (left == 1 ? "Falta 1 día" : "Faltan \(left) días") : RocketScene.phase(p.progress)).font(.subheadline.weight(.semibold)).foregroundStyle(Theme.accentText).accessibilityIdentifier("fase")
                        Text(left > 0 ? "para el despegue" : store.today < 365 ? "día \(store.today + 1) de 365" : "año terminado").font(.footnote).foregroundStyle(Theme.soft)
                    }
                }
                HStack(alignment: .firstTextBaseline, spacing: 8) {
                    GoalMark(size: 18).accessibilityHidden(true)
                    Text(p.name).font(.title.weight(.semibold)).tracking(-0.5).lineLimit(3).minimumScaleFactor(0.7)
                }
                (p.progress >= 1 ? Text(Num.with(p.current, p.unit)).bold() + Text(", meta alcanzada").foregroundStyle(Theme.soft)
                    : Text(Num.text(p.current)).bold() + Text(" ahora, ").foregroundStyle(Theme.soft) + Text(Num.text(abs(p.to - p.current))).bold() + Text(" para llegar a \(Num.with(p.to, p.unit))").foregroundStyle(Theme.soft))
                    .font(.body)
            }
            .padding(.horizontal, 16)
            RocketScene(progress: progress, today: store.today).frame(height: 172)
        }
        .padding(.top, 16)
        .background(Theme.panel).clipShape(.rect(cornerRadius: 22)).overlay(RoundedRectangle(cornerRadius: 22).strokeBorder(Theme.line))
    }

    private func summary(_ p: Planner) -> String {
        if p.plans.isEmpty && p.routines.isEmpty { return "Arrastra sobre los días para añadir tu primer plan." }
        let n = p.plans.count, r = p.routines.count, g = p.goalDays(0..<365), h = p.doneDays
        return (n == 1 ? "1 plan" : "\(n) planes") + (r == 0 ? "" : r == 1 ? " y 1 rutina" : " y \(r) rutinas") + ". " + (g == 1 ? "1 día reservado" : "\(g) días reservados") + " para el propósito"
            + (h == 0 ? "" : h == 1 ? " y 1 día hecho" : " y \(h) días hechos") + "."
    }

    private var modePicker: some View {
        HStack(spacing: 0) {
            ForEach([true, false], id: \.self) { line in
                let on = store.timeline == line
                Button { store.timeline = line } label: {
                    Label(line ? "Línea de tiempo" : "Cuadrícula", systemImage: line ? "rectangle.grid.1x2" : "square.grid.2x2").font(.subheadline.weight(.medium)).lineLimit(1).minimumScaleFactor(0.8)
                        .frame(maxWidth: .infinity, minHeight: 38).foregroundStyle(on ? Theme.bg : Theme.soft).background(on ? Theme.ink : .clear, in: .capsule).contentShape(.capsule)
                }
                .accessibilityAddTraits(on ? .isSelected : [])
            }
        }
        .padding(3).background(Theme.bg, in: .capsule).overlay(Capsule().strokeBorder(Theme.line))
    }

    private var filters: some View {
        ScrollView(.horizontal) {
            HStack(spacing: 8) {
                Button { filter = .all } label: { Chip(on: filter == .all) { Text("Todo") } }
                Button { filter = .goal } label: { Chip(on: filter == .goal) { GoalMark(); Text("Propósito") } }
                ForEach(Kind.allCases) { k in Button { filter = .kind(k) } label: { Chip(on: filter == .kind(k)) { Image(systemName: k.symbol).font(.footnote); Text(k.name) } } }
            }
        }
        .scrollIndicators(.hidden).scrollClipDisabled()
    }

    private func routines(_ p: Planner) -> some View {
        ScrollView(.horizontal) {
            HStack(spacing: 8) {
                ForEach(p.routines.filter { filter.matches($0.goal, $0.kind) }) { r in
                    HStack(spacing: 8) {
                        if (0...364).contains(store.today), r.covers(store.today) {
                            Button { store.commit { $0.toggle(.init(source: .routine(r), done: false), on: store.today) } } label: { CheckCircle(on: r.isDone(store.today), goal: r.goal).padding(.vertical, 7).contentShape(.rect) }
                                .accessibilityLabel("Hecho hoy: \(r.title)").accessibilityAddTraits(r.isDone(store.today) ? .isSelected : [])
                        }
                        Button { edit(PlanDraft(r)) } label: {
                            (Text(r.weekdaysText).foregroundStyle(r.goal ? Theme.accentText : Theme.ink).fontWeight(.semibold) + Text("  \(r.title)  ") + Text("\(r.doneCount)/\(r.dates.count)").foregroundStyle(Theme.soft)).font(.subheadline)
                        }
                    }
                    .padding(.horizontal, 12).frame(minHeight: 40)
                    .background(r.goal ? Theme.tint : .clear, in: .capsule).overlay(Capsule().strokeBorder(r.goal ? Theme.accentText : Theme.line))
                }
            }
        }
        .scrollIndicators(.hidden).scrollClipDisabled()
    }
}

/// Un plan o una rutina en una lista, con su casilla de hecho.
struct ItemRow: View {
    var item: Planner.Item
    var detail: String
    var toggle: (() -> Void)?
    var open: () -> Void
    var body: some View {
        HStack(spacing: 12) {
            if let toggle {
                Button(action: toggle) { CheckCircle(on: item.done, goal: item.goal).frame(width: 34, height: 50, alignment: .leading).contentShape(.rect) }
                    .accessibilityLabel("Hecho: \(item.title)").accessibilityAddTraits(item.done ? .isSelected : [])
            }
            Button(action: open) {
                HStack {
                    VStack(alignment: .leading, spacing: 1) {
                        Text(item.title).fontWeight(.semibold).strikethrough(item.done).foregroundStyle(item.done ? Theme.soft : Theme.ink).multilineTextAlignment(.leading)
                        Text(detail).font(.footnote).foregroundStyle(Theme.soft)
                    }
                    Spacer()
                    if item.goal { GoalMark() } else { Image(systemName: item.kind.symbol).font(.footnote).foregroundStyle(Theme.soft) }
                }
                .frame(minHeight: 50).contentShape(.rect)
            }
        }
        .buttonStyle(.plain)
    }
}

struct DaySheet: View {
    @Environment(Store.self) private var store
    @Environment(\.dismiss) private var dismiss
    @State var day: Int
    var next: (PlanDraft) -> Void

    var body: some View {
        let items = store.planner.items(on: day), title = Year.long(day)
        VStack(spacing: 14) {
            HStack {
                Button { day -= 1 } label: { RoundIcon(name: "chevron.left") }.disabled(day == 0).accessibilityLabel("Día anterior")
                Text(title.prefix(1).uppercased() + title.dropFirst()).font(.headline).frame(maxWidth: .infinity)
                Button { day += 1 } label: { RoundIcon(name: "chevron.right") }.disabled(day == 364).accessibilityLabel("Día siguiente")
            }
            ScrollView {
                VStack(spacing: 0) {
                    if items.isEmpty { Text("Nada este día.").foregroundStyle(Theme.soft).frame(maxWidth: .infinity, minHeight: 60, alignment: .leading) }
                    ForEach(items) { i in
                        ItemRow(item: i, detail: detail(i), toggle: { store.commit { $0.toggle(i, on: day) } }) {
                            switch i.source { case .plan(let p): next(PlanDraft(p)); case .routine(let r): next(PlanDraft(r)) }
                            dismiss()
                        }
                        Divider().overlay(Theme.line)
                    }
                }
            }
            HStack {
                Button("Cerrar") { dismiss() }.buttonStyle(BigButton())
                Button("Añadir plan aquí") { next(PlanDraft(start: day, end: day)); dismiss() }.buttonStyle(BigButton())
            }
        }
        .buttonStyle(.plain).padding(20).foregroundStyle(Theme.ink)
        .presentationDetents([.medium, .large]).presentationBackground(Theme.panel).presentationCornerRadius(26)
    }
    private func detail(_ i: Planner.Item) -> String {
        switch i.source { case .plan(let p): Year.span(p.start, p.end); case .routine(let r): r.weekdaysText }
    }
}
