import SwiftUI
import UIKit

/// Calendario que se arrastra: crea planes, los mueve y tira de sus bordes. Sirve para el año y para el mes.
struct CalendarBoard: View {
    @Environment(Store.self) private var store
    var style: CalendarMap.Style
    var width: CGFloat
    var filter: Filter = .all
    var edit: (PlanDraft) -> Void
    var openDay: (Int) -> Void

    private struct Drag { enum Mode { case create, move, start, end }; var mode: Mode; var anchor: Int; var original: Plan?; var plan: Plan?; var range: ClosedRange<Int>; var point: CGPoint }
    @State private var drag: Drag?

    private var plans: [Plan] {
        store.planner.plans.map { $0.id == drag?.plan?.id ? drag!.plan! : $0 }.filter { filter.matches($0.goal, $0.kind) }
    }
    private var routines: [Routine] { store.planner.routines.filter { filter.matches($0.goal, $0.kind) } }

    var body: some View {
        let plans = plans, routines = routines
        let map = CalendarMap(style: style, width: width, plans: plans, routines: routines)
        Canvas { ctx, _ in draw(ctx, map, plans, routines) }
            .frame(width: map.size.width, height: map.size.height)
            .overlay { TouchLayer(tap: { tap($0, map) }, begin: { begin($0, map) }, move: { move($0, map) }, end: finish, cancel: { drag = nil }) }
            .overlay(alignment: .topLeading) { tip }
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(style == .grid || style == .timeline ? "Calendario de 2027" : "Calendario del mes")
            .accessibilityValue("\(Year.days(store.planner.goalDays(visible))) reservados para el propósito")
            .accessibilityHint("Para añadir un plan sin arrastrar, usa el botón Añadir plan")
            .accessibilityIdentifier("calendario")
            .sensoryFeedback(.selection, trigger: drag?.range)
    }
    private var visible: Range<Int> { if case .month(let m) = style { Year.range(m) } else { 0..<365 } }

    @ViewBuilder private var tip: some View {
        if let d = drag {
            let verb = switch d.mode { case .create: "Nuevo"; case .move: "Mover"; case .start, .end: "Alargar" }
            VStack(spacing: 1) {
                Text(verb).font(.caption2.weight(.medium)).opacity(0.7)
                Text("\(Year.span(d.range.lowerBound, d.range.upperBound)), \(Year.days(d.range.count))").font(.footnote.weight(.semibold))
            }
            .fixedSize().foregroundStyle(Theme.bg).padding(.horizontal, 12).padding(.vertical, 6).background(Theme.ink, in: .rect(cornerRadius: 12))
            .position(x: min(max(d.point.x, 95), width - 95), y: d.point.y - 58)
            .allowsHitTesting(false)
        }
    }

    // MARK: Gestos

    private func tap(_ p: CGPoint, _ map: CalendarMap) {
        if let m = map.header(at: p) { store.month = m; store.tab = .month; return }
        if let b = map.bar(at: p), b.routineDay == nil, let plan = store.planner.plans.first(where: { $0.id == b.id }) { return edit(PlanDraft(plan)) }
        guard let d = map.day(at: p) else { return }
        store.planner.items(on: d).isEmpty ? edit(PlanDraft(start: d, end: d)) : openDay(d)
    }

    private func begin(_ p: CGPoint, _ map: CalendarMap) -> Bool {
        guard map.day(at: p) != nil || map.bar(at: p) != nil else { return false }
        let day = map.nearestDay(p)
        var found: Plan?, mode = Drag.Mode.move
        if style == .grid {
            // En la cuadrícula cada día es una casilla: el primero y el último hacen de bordes.
            found = Self.top(plans, day)
            if let f = found, let r = map.days[day] {
                let long = f.end - f.start >= 2, right = p.x > r.midX
                if day == f.end && (long || right) { mode = .end } else if day == f.start && long { mode = .start }
            }
        } else if let b = map.bar(at: p) {
            if b.routineDay != nil { return false }
            found = plans.first { $0.id == b.id }
            let edge = min(16, b.rect.width * 0.3)
            if b.last && p.x > b.rect.maxX - edge { mode = .end } else if b.first && p.x < b.rect.minX + edge { mode = .start }
        }
        if let f = found { drag = Drag(mode: mode, anchor: day, original: f, plan: f, range: f.start...f.end, point: p) }
        else { drag = Drag(mode: .create, anchor: day, range: day...day, point: p) }
        return true
    }

    private func move(_ p: CGPoint, _ map: CalendarMap) {
        guard var d = drag else { return }
        let day = map.nearestDay(p)
        d.point = p
        switch d.mode {
        case .create: d.range = min(d.anchor, day)...max(d.anchor, day)
        case .move: d.plan = d.original?.moved(by: day - d.anchor)
        case .start: d.plan = d.original?.withStart(day)
        case .end: d.plan = d.original?.withEnd(day)
        }
        if let q = d.plan { d.range = q.start...q.end }
        drag = d
    }

    private func finish() {
        guard let d = drag else { return }
        drag = nil
        guard let q = d.plan else { return edit(PlanDraft(start: d.range.lowerBound, end: d.range.upperBound)) }
        guard q != d.original else { return }
        store.commit((d.mode == .move ? "Movido: " : "Ahora: ") + Year.span(q.start, q.end)) { s in
            if let i = s.plans.firstIndex(where: { $0.id == q.id }) { s.plans[i] = q }
        }
    }

    private static func top(_ plans: [Plan], _ day: Int) -> Plan? {
        plans.filter { $0.covers(day) }.min { ($0.goal ? 0 : 1, $0.end - $0.start) < ($1.goal ? 0 : 1, $1.end - $1.start) }
    }

    // MARK: Dibujo

    private func draw(_ ctx: GraphicsContext, _ map: CalendarMap, _ plans: [Plan], _ routines: [Routine]) {
        let grid = style == .grid, line = style == .timeline
        for r in map.cards { ctx.stroke(Path(roundedRect: r.insetBy(dx: 0.5, dy: 0.5), cornerRadius: 12), with: .color(Theme.line)) }
        for h in map.headers { header(ctx, h, map) }
        if line {
            for d in 0..<31 where d % 2 == 0 { if let r = map.days[d] { ctx.draw(Text("\(d + 1)").font(.system(size: 9)).foregroundStyle(Theme.soft), at: CGPoint(x: r.midX, y: 7)) } }
        }
        for (d, full) in map.days {
            let r = full.insetBy(dx: line ? 0.6 : 1, dy: line ? 0.6 : 1), radius: CGFloat = grid ? 4 : line ? 2 : 9
            let on = plans.filter { $0.covers(d) }, wk = routines.filter { $0.covers(d) }
            var fill = Year.weekday(d) > 4 ? Theme.weekend : Theme.cell, ink = Theme.number, under = false
            if grid || line {
                let goalWk = wk.filter(\.goal), otherDone = wk.contains { !$0.goal && $0.isDone(d) }
                let solid = (grid && on.contains(where: \.goal)) || goalWk.contains { $0.isDone(d) }
                let other = (grid && on.contains { !$0.goal }) || otherDone
                if solid { fill = Theme.accent; ink = Theme.accentInk } else if !goalWk.isEmpty { fill = Theme.tint; ink = Theme.accentText }
                else if other { fill = Theme.bar; ink = Theme.barInk }
                under = (other && (solid || !goalWk.isEmpty)) || (wk.contains { !$0.goal } && !otherDone && !solid && goalWk.isEmpty)
            }
            let chosen = drag?.mode == .create && drag!.range.contains(d)
            if chosen { fill = Theme.ink; ink = Theme.bg }
            ctx.fill(Path(roundedRect: r, cornerRadius: radius), with: .color(fill))
            if under && !chosen { ctx.fill(Path(CGRect(x: r.minX + 2, y: r.maxY - 2, width: r.width - 4, height: 1.6)), with: .color(Theme.select)) }
            if grid { ctx.draw(Text("\(Year.dayOfMonth(d))").font(.system(size: min(13, full.width * 0.58), weight: .medium)).foregroundStyle(ink), at: CGPoint(x: r.midX, y: r.midY)) }
            else if !line { ctx.draw(Text("\(Year.dayOfMonth(d))").font(.system(size: 13, weight: .semibold)).foregroundStyle(chosen ? ink : d == store.today ? Theme.ink : Theme.number), at: CGPoint(x: r.minX + 6, y: r.minY + 13), anchor: .leading) }
        }
        for b in map.bars { bar(ctx, b) }
        if let r = map.days[store.today] { ctx.stroke(Path(roundedRect: r.insetBy(dx: 0.5, dy: 0.5), cornerRadius: grid ? 4 : line ? 2 : 9), with: .color(Theme.ink), lineWidth: 2) }
    }

    private func header(_ ctx: GraphicsContext, _ h: CalendarMap.Header, _ map: CalendarMap) {
        let name = Year.months[h.month], r = h.rect
        guard style == .grid else {
            return ctx.draw(Text(name.prefix(3)).font(.system(size: 12, weight: .semibold)).foregroundStyle(Theme.ink), at: CGPoint(x: 0, y: r.midY), anchor: .leading)
        }
        ctx.draw(Text(name.prefix(1).uppercased() + name.dropFirst()).font(.system(size: 13, weight: .semibold)).foregroundStyle(Theme.ink), at: CGPoint(x: r.minX + 8, y: r.minY + 14), anchor: .leading)
        let n = ctx.resolve(Text("\(store.planner.goalDays(Year.range(h.month)))").font(.system(size: 12)).foregroundStyle(Theme.soft)), w = n.measure(in: r.size).width
        ctx.draw(n, at: CGPoint(x: r.maxX - 8, y: r.minY + 14), anchor: .trailing)
        ctx.draw(Text(Image(systemName: "triangle.fill")).font(.system(size: 7)).foregroundStyle(Theme.accentText), at: CGPoint(x: r.maxX - 12 - w, y: r.minY + 14), anchor: .trailing)
        let t = store.planner.target(h.month), text = Num.text(t, decimals: abs(store.planner.diff) >= 100 ? 0 : 2), card = map.cards[h.month]
        ctx.draw(Text("\(Image(systemName: "flag")) \(text)").font(.system(size: 12, weight: .medium)).foregroundStyle(Theme.accentText), at: CGPoint(x: card.minX + 8, y: card.maxY - 12), anchor: .leading)
    }

    private func bar(_ ctx: GraphicsContext, _ b: CalendarMap.Bar) {
        let radii = RectangleCornerRadii(topLeading: b.first ? 5 : 0, bottomLeading: b.first ? 5 : 0, bottomTrailing: b.last ? 5 : 0, topTrailing: b.last ? 5 : 0)
        let shape = UnevenRoundedRectangle(cornerRadii: radii).path(in: b.rect), pale = b.routineDay != nil && !b.done
        ctx.fill(shape, with: .color(pale ? (b.goal ? Theme.tint : Theme.panel2) : (b.goal ? Theme.accent : Theme.bar)))
        if pale && !b.goal { ctx.stroke(shape, with: .color(Theme.bar)) }
        if b.id == drag?.plan?.id { ctx.stroke(shape, with: .color(Theme.ink), lineWidth: 2) }
        guard b.rect.height >= 9 else { return }
        var inner = ctx
        inner.clip(to: Path(b.rect.insetBy(dx: 3, dy: 0)))
        let ink = pale ? (b.goal ? Theme.accentText : Theme.ink) : (b.goal ? Theme.accentInk : Theme.barInk)
        inner.draw(Text((b.done ? "✓ " : "") + b.title).font(.system(size: min(12, b.rect.height - 3), weight: .semibold)).strikethrough(b.done && b.routineDay == nil).foregroundStyle(ink),
                   at: CGPoint(x: b.rect.minX + 4, y: b.rect.midY), anchor: .leading)
    }
}

/// Reconoce el toque, el arrastre de lado y el de mantener pulsado, y deja pasar el gesto vertical para desplazar la página.
struct TouchLayer: UIViewRepresentable {
    var tap: (CGPoint) -> Void
    var begin: (CGPoint) -> Bool
    var move: (CGPoint) -> Void
    var end: () -> Void
    var cancel: () -> Void

    func makeCoordinator() -> Coordinator { Coordinator(self) }
    func makeUIView(context: Context) -> UIView {
        let v = UIView(), c = context.coordinator
        let press = UILongPressGestureRecognizer(target: c, action: #selector(Coordinator.drag)), pan = UIPanGestureRecognizer(target: c, action: #selector(Coordinator.drag))
        press.minimumPressDuration = 0.28
        pan.maximumNumberOfTouches = 1
        press.delegate = c; pan.delegate = c
        v.addGestureRecognizer(UITapGestureRecognizer(target: c, action: #selector(Coordinator.tapped)))
        v.addGestureRecognizer(press)
        v.addGestureRecognizer(pan)
        return v
    }
    func updateUIView(_ view: UIView, context: Context) { context.coordinator.layer = self }

    final class Coordinator: NSObject, UIGestureRecognizerDelegate {
        var layer: TouchLayer
        private weak var active: UIGestureRecognizer?
        private var origin = CGPoint.zero          // donde se apoyó el dedo
        init(_ layer: TouchLayer) { self.layer = layer }

        @objc func tapped(_ g: UITapGestureRecognizer) { layer.tap(g.location(in: g.view)) }

        @objc func drag(_ g: UIGestureRecognizer) {
            let p = g.location(in: g.view)
            switch g.state {
            case .began:
                guard active == nil else { return }
                // El arrastre empieza donde se apoyó el dedo, no donde el sistema lo reconoció.
                if layer.begin(origin) { active = g; layer.move(p) }
            case .changed: if active === g { layer.move(p) }
            case .ended: if active === g { active = nil; layer.move(p); layer.end() }
            case .cancelled, .failed: if active === g { active = nil; layer.cancel() }
            default: break
            }
        }
        func gestureRecognizer(_ g: UIGestureRecognizer, shouldReceive touch: UITouch) -> Bool {
            if active == nil { origin = touch.location(in: g.view) }
            return true
        }
        func gestureRecognizerShouldBegin(_ g: UIGestureRecognizer) -> Bool {
            if active != nil { return false }
            guard let pan = g as? UIPanGestureRecognizer else { return true }
            let v = pan.velocity(in: pan.view)
            return abs(v.x) > abs(v.y)
        }
    }
}
