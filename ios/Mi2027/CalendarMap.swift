import SwiftUI

/// Dónde cae cada día y cada barra. Lo usan tanto el dibujo como los gestos, así siempre coinciden.
struct CalendarMap {
    struct Bar: Identifiable { var id: String; var rect: CGRect; var title: String; var goal: Bool; var done: Bool; var first: Bool; var last: Bool; var routineDay: Int? }
    struct Header { var month: Int; var rect: CGRect }
    enum Style: Equatable { case grid, timeline, month(Int) }

    var style: Style
    var days: [Int: CGRect] = [:]
    var bars: [Bar] = []
    var headers: [Header] = []
    var cards: [CGRect] = []
    var size: CGSize = .zero

    init(style: Style, width: CGFloat, plans: [Plan], routines: [Routine]) {
        self.style = style
        switch style {
        case .grid: grid(width)
        case .timeline: timeline(width, plans)
        case .month(let m): month(m, width, plans, routines)
        }
    }

    private mutating func grid(_ width: CGFloat) {
        let columns = width > 700 ? 4 : 3, gap: CGFloat = 6, pad: CGFloat = 6, top: CGFloat = 26, foot: CGFloat = 22
        let w = (width - gap * CGFloat(columns - 1)) / CGFloat(columns), c = (w - pad * 2) / 7
        let h = top + c * 6 + foot
        for m in 0..<12 {
            let x = CGFloat(m % columns) * (w + gap), y = CGFloat(m / columns) * (h + gap)
            cards.append(CGRect(x: x, y: y, width: w, height: h))
            headers.append(Header(month: m, rect: CGRect(x: x, y: y, width: w, height: top)))
            for (r, week) in Year.weeks(m).enumerated() {
                for (i, d) in week.enumerated() { if let d { days[d] = CGRect(x: x + pad + CGFloat(i) * c, y: y + top + CGFloat(r) * c, width: c, height: c) } }
            }
        }
        size = CGSize(width: width, height: CGFloat((12 + columns - 1) / columns) * (h + gap) - gap)
    }

    private mutating func timeline(_ width: CGFloat, _ plans: [Plan]) {
        let label: CGFloat = 32, h: CGFloat = 36, w = (width - label) / 31, top: CGFloat = 16
        for m in 0..<12 {
            let y = top + CGFloat(m) * h, r = Year.range(m)
            headers.append(Header(month: m, rect: CGRect(x: 0, y: y, width: label, height: h)))
            for d in r { days[d] = CGRect(x: label + CGFloat(d - r.lowerBound) * w, y: y, width: w, height: h) }
            let (placed, lanes) = Self.pack(plans.filter { $0.start < r.upperBound && $0.end >= r.lowerBound })
            let step = (h - 4) / (CGFloat(lanes) + 0.55)
            for (p, lane) in placed {
                let a = max(p.start, r.lowerBound), b = min(p.end, r.upperBound - 1)
                bars.append(Bar(id: p.id, rect: CGRect(x: label + CGFloat(a - r.lowerBound) * w + 1, y: y + 2 + CGFloat(lane) * step, width: CGFloat(b - a + 1) * w - 2, height: max(4, step - 2)),
                                title: p.title, goal: p.goal, done: p.done, first: a == p.start, last: b == p.end))
            }
        }
        size = CGSize(width: width, height: top + 12 * h)
    }

    private mutating func month(_ m: Int, _ width: CGFloat, _ plans: [Plan], _ routines: [Routine]) {
        let w = width / 7, top: CGFloat = 26, step: CGFloat = 22
        var y: CGFloat = 0
        for week in Year.weeks(m) {
            let ds = week.compactMap { $0 }, a0 = ds.first!, b0 = ds.last!, shift = week.firstIndex { $0 != nil }!
            var (placed, lanes) = Self.pack(plans.filter { $0.start <= b0 && $0.end >= a0 })
            var busy: [Int: Set<Int>] = [:]
            for (p, lane) in placed { for d in max(p.start, a0)...min(p.end, b0) { busy[d, default: []].insert(lane) } }
            func x(_ d: Int) -> CGFloat { CGFloat(d - a0 + shift) * w }
            for (p, lane) in placed {
                let a = max(p.start, a0), b = min(p.end, b0)
                bars.append(Bar(id: p.id, rect: CGRect(x: x(a) + 1, y: y + top + CGFloat(lane) * step, width: CGFloat(b - a + 1) * w - 2, height: step - 3),
                                title: p.title, goal: p.goal, done: p.done, first: a == p.start, last: b == p.end))
            }
            for r in routines { for d in ds where r.covers(d) {
                var lane = 0
                while busy[d, default: []].contains(lane) { lane += 1 }
                busy[d, default: []].insert(lane); lanes = max(lanes, lane + 1)
                bars.append(Bar(id: r.id, rect: CGRect(x: x(d) + 1, y: y + top + CGFloat(lane) * step, width: w - 2, height: step - 3),
                                title: r.title, goal: r.goal, done: r.isDone(d), first: true, last: true, routineDay: d))
            } }
            placed = []
            let h = max(60, top + CGFloat(lanes) * step + 10)
            for d in ds { days[d] = CGRect(x: x(d), y: y, width: w, height: h) }
            y += h
        }
        size = CGSize(width: width, height: y)
    }

    /// Coloca los planes que se solapan en carriles distintos.
    static func pack(_ plans: [Plan]) -> ([(Plan, Int)], Int) {
        var ends: [Int] = [], out: [(Plan, Int)] = []
        for p in plans.sorted(by: { ($0.start, -$0.end) < ($1.start, -$1.end) }) {
            if let i = ends.firstIndex(where: { $0 < p.start }) { ends[i] = p.end; out.append((p, i)) } else { ends.append(p.end); out.append((p, ends.count - 1)) }
        }
        return (out, ends.count)
    }

    // MARK: Qué hay bajo el dedo

    func nearestDay(_ p: CGPoint) -> Int {
        days.min { Self.distance($0.value, p) < Self.distance($1.value, p) }?.key ?? 0
    }
    func day(at p: CGPoint) -> Int? { days.first { $0.value.contains(p) }?.key }
    func header(at p: CGPoint) -> Int? { headers.first { $0.rect.contains(p) }?.month }
    func bar(at p: CGPoint) -> Bar? { bars.last { $0.rect.insetBy(dx: -1, dy: -2).contains(p) } }
    private static func distance(_ r: CGRect, _ p: CGPoint) -> CGFloat {
        let dx = max(r.minX - p.x, 0, p.x - r.maxX), dy = max(r.minY - p.y, 0, p.y - r.maxY)
        return dx * dx + dy * dy
    }
}

enum Filter: Hashable { case all, goal, kind(Kind)
    func matches(_ goal: Bool, _ kind: Kind) -> Bool { switch self { case .all: true; case .goal: goal; case .kind(let k): k == kind } }
}
