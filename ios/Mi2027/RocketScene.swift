import SwiftUI

/// El camino de la plataforma a la luna, con una marca por mes.
struct RocketScene: View, Animatable {
    var progress: Double
    var today: Int
    var animatableData: Double { get { progress } set { progress = newValue } }

    static func phase(_ p: Double) -> String {
        switch p {
        case ...0: "En la plataforma"
        case ...0.1: "Despegando"
        case ...0.25: "Entre las nubes"
        case ...0.42: "Saliendo de la atmósfera"
        case ...0.58: "Primera órbita"
        case ...0.74: "Junto a la estación"
        case ...0.9: "Rumbo a la luna"
        case ..<1: "Frenando para alunizar"
        default: "En la luna"
        }
    }
    private var percent: Int { Int(progress * 100 + 1e-9) }

    var body: some View {
        Canvas { ctx, size in draw(ctx, size) }
            .accessibilityElement().accessibilityLabel("Camino a la luna, con una marca por mes").accessibilityValue("Cohete al \(percent) por ciento")
            .accessibilityIdentifier("cohete")
    }

    private func draw(_ ctx: GraphicsContext, _ s: CGSize) {
        let wide = s.width > 560, r: CGFloat = wide ? 34 : 26, ground = s.height - 16, pad = CGPoint(x: wide ? 90 : 64, y: ground)
        let moon = CGPoint(x: s.width - r - 18, y: r + 20), end = CGPoint(x: moon.x - r - 14, y: moon.y + 6)
        Art.stars(ctx, CGRect(x: 8, y: 6, width: s.width - 16, height: s.height - 38), count: Int(s.width / 22))
        Art.moon(ctx, moon, r)
        Art.site(ctx, pad)
        ctx.stroke(Path { $0.move(to: CGPoint(x: -40, y: ground)); $0.addLine(to: CGPoint(x: s.width + 40, y: ground)) }, with: .color(Theme.select), lineWidth: 1.5)
        let hx = s.width * 0.42
        ctx.stroke(Path { p in
            p.move(to: CGPoint(x: hx, y: ground)); p.addLines([CGPoint(x: hx, y: ground), CGPoint(x: hx, y: ground - 34), CGPoint(x: hx + 34, y: ground - 34), CGPoint(x: hx + 60, y: ground - 25), CGPoint(x: hx + 60, y: ground)])
            p.addEllipse(in: CGRect(x: hx + 74, y: ground - 32, width: 22, height: 22))
            p.move(to: CGPoint(x: hx + 79, y: ground - 11)); p.addLine(to: CGPoint(x: hx + 76, y: ground))
            p.move(to: CGPoint(x: hx + 91, y: ground - 11)); p.addLine(to: CGPoint(x: hx + 94, y: ground))
        }, with: .color(Theme.select.opacity(0.7)), lineWidth: 1.2)

        let way = Way(from: CGPoint(x: pad.x, y: ground - 24), to: end, size: s), here = way.at(progress)
        ctx.stroke(way.path(0, 1), with: .color(Theme.select), style: StrokeStyle(lineWidth: 1.8, lineCap: .round, dash: [0.1, 6]))
        if progress > 0 { ctx.stroke(way.path(0, progress), with: .color(Theme.accent), style: StrokeStyle(lineWidth: 2.5, lineCap: .round)) }
        let now = (0...364).contains(today) ? Year.month(of: today) : -1
        for m in 0..<12 {
            let q = way.at(Double(m + 1) / 12), n = CGPoint(x: sin(q.angle), y: -cos(q.angle)), hit = progress >= Double(m + 1) / 12 - 1e-9
            ctx.stroke(Path { $0.move(to: CGPoint(x: q.point.x - n.x * 5, y: q.point.y - n.y * 5)); $0.addLine(to: CGPoint(x: q.point.x + n.x * 5, y: q.point.y + n.y * 5)) }, with: .color(hit ? Theme.accent : Theme.select), lineWidth: 2)
            if progress == 0 || hypot(q.point.x - here.point.x, q.point.y - here.point.y) > 24 {
                let name = Year.months[m]
                ctx.draw(Text(wide ? String(name.prefix(3)) : name.prefix(1).uppercased()).font(.system(size: 12, weight: m == now ? .bold : .medium)).foregroundStyle(m == now ? Theme.ink : Theme.soft),
                         at: CGPoint(x: q.point.x + n.x * 16, y: q.point.y + n.y * 16))
            }
        }
        var ship = ctx
        ship.translateBy(x: here.point.x, y: here.point.y)
        ship.rotate(by: .radians(progress == 0 ? 0 : here.angle + .pi / 2))
        Art.rocket(ship, fire: progress > 0 && progress < 1)

        let text = ctx.resolve(Text("\(percent) %").font(.system(size: 13, weight: .semibold)).foregroundStyle(Theme.ink)), w = text.measure(in: s).width + 32
        let low = progress < 0.12, x = min(max(here.point.x + (low ? 50 : progress < 0.4 ? 34 : 0), w / 2 + 4), s.width - w / 2 - 4), y = low ? here.point.y - 4 : here.point.y + 36
        let box = CGRect(x: x - w / 2, y: y - 13, width: w, height: 26)
        ctx.fill(Path(roundedRect: box, cornerRadius: 13), with: .color(Theme.bg)); ctx.stroke(Path(roundedRect: box, cornerRadius: 13), with: .color(Theme.line))
        ctx.fill(Path(ellipseIn: CGRect(x: box.minX + 10, y: y - 3.5, width: 7, height: 7)), with: .color(Theme.accent))
        ctx.draw(text, at: CGPoint(x: x + 7, y: y))
    }

    /// Dos curvas unidas, medidas para poder recorrerlas a paso constante.
    private struct Way {
        var points: [CGPoint] = [], lengths: [CGFloat] = [0]
        init(from a: CGPoint, to e: CGPoint, size s: CGSize) {
            let m = CGPoint(x: s.width * 0.5, y: s.height * 0.29), c2 = CGPoint(x: s.width * 0.26, y: s.height * 0.3)
            curve(a, CGPoint(x: a.x, y: s.height * 0.36), c2, m)
            curve(m, CGPoint(x: 2 * m.x - c2.x, y: 2 * m.y - c2.y), CGPoint(x: min(s.width * 0.8, e.x - 30), y: e.y), e)
            for i in points.indices.dropFirst() { lengths.append(lengths[i - 1] + hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y)) }
        }
        private mutating func curve(_ a: CGPoint, _ b: CGPoint, _ c: CGPoint, _ d: CGPoint) {
            for i in (points.isEmpty ? 0 : 1)...80 {
                let t = CGFloat(i) / 80, u = 1 - t, k = (u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t)
                points.append(CGPoint(x: k.0 * a.x + k.1 * b.x + k.2 * c.x + k.3 * d.x, y: k.0 * a.y + k.1 * b.y + k.2 * c.y + k.3 * d.y))
            }
        }
        func at(_ q: Double) -> (point: CGPoint, angle: CGFloat, index: Int) {
            let want = CGFloat(min(max(q, 0), 1)) * lengths.last!
            let i = min(max(lengths.firstIndex { $0 >= want } ?? 1, 1), points.count - 1), a = points[i - 1], b = points[i]
            let t = (want - lengths[i - 1]) / max(lengths[i] - lengths[i - 1], 0.0001)
            return (CGPoint(x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t), atan2(b.y - a.y, b.x - a.x), i)
        }
        func path(_ from: Double, _ to: Double) -> Path {
            let e = at(to)
            return Path { p in p.addLines(Array(points[0..<e.index]) + [e.point]) }
        }
    }
}

/// Los dibujos: luna, estrellas, plataforma y cohete.
enum Art {
    static func stars(_ ctx: GraphicsContext, _ r: CGRect, count: Int) {
        for i in 0..<max(count, 0) {
            let x = r.minX + (CGFloat(i) * 0.61803).truncatingRemainder(dividingBy: 1) * r.width, y = r.minY + (CGFloat(i) * 0.7548 + 0.13).truncatingRemainder(dividingBy: 1) * r.height
            if i % 6 == 2 {
                ctx.stroke(Path { $0.move(to: CGPoint(x: x - 3.5, y: y)); $0.addLine(to: CGPoint(x: x + 3.5, y: y)); $0.move(to: CGPoint(x: x, y: y - 3.5)); $0.addLine(to: CGPoint(x: x, y: y + 3.5)) }, with: .color(Theme.soft.opacity(0.7)))
            } else { let d: CGFloat = i % 5 == 0 ? 2.6 : 1.6; ctx.fill(Path(ellipseIn: CGRect(x: x, y: y, width: d, height: d)), with: .color(Theme.soft.opacity(0.4 + Double(i % 4) * 0.15))) }
        }
    }
    static func moon(_ ctx: GraphicsContext, _ c: CGPoint, _ r: CGFloat) {
        func disc(_ x: CGFloat, _ y: CGFloat, _ q: CGFloat) -> Path { Path(ellipseIn: CGRect(x: x - q, y: y - q, width: q * 2, height: q * 2)) }
        ctx.fill(disc(c.x, c.y, r * 1.25), with: .color(Theme.moon.opacity(0.07)))
        ctx.fill(disc(c.x, c.y, r), with: .color(Theme.moon))
        for (a, b, q) in [(-0.38, -0.32, 0.19), (0.22, -0.5, 0.1), (0.3, 0.12, 0.23), (-0.3, 0.36, 0.12), (-0.7, 0.06, 0.08), (0.02, 0.68, 0.1)] as [(CGFloat, CGFloat, CGFloat)] { ctx.fill(disc(c.x + a * r, c.y + b * r, q * r), with: .color(Theme.crater)) }
    }
    static func site(_ ctx: GraphicsContext, _ o: CGPoint) {
        func p(_ x: CGFloat, _ y: CGFloat) -> CGPoint { CGPoint(x: o.x + x, y: o.y + y) }
        func shape(_ pts: [CGPoint]) -> Path { Path { $0.addLines(pts); $0.closeSubpath() } }
        ctx.fill(shape([p(-44, -50), p(-14, -4), p(14, -4), p(-42, -54)]), with: .color(Theme.ink.opacity(0.16)))
        ctx.fill(shape([p(62, -50), p(14, -4), p(-14, -4), p(60, -54)]), with: .color(Theme.ink.opacity(0.16)))
        ctx.stroke(Path { q in
            func l(_ a: CGPoint, _ b: CGPoint) { q.move(to: a); q.addLine(to: b) }
            l(p(-46, 0), p(-46, -48)); l(p(64, 0), p(64, -48)); l(p(18, 0), p(18, -60)); l(p(27, 0), p(27, -60)); l(p(22.5, -60), p(22.5, -69)); l(p(18, -34), p(9, -34))
            for i in 0..<6 { let y = CGFloat(-10 * i); l(p(18, y), p(27, y - 10)); l(p(27, y), p(18, y - 10)); l(p(18, y - 10), p(27, y - 10)) }
            q.addLines([p(-26, 0), p(-18, -5), p(18, -5), p(26, 0)])
        }, with: .color(Theme.select), lineWidth: 1.2)
        ctx.fill(Path(ellipseIn: CGRect(x: o.x + 20, y: o.y - 72.5, width: 5, height: 5)), with: .color(Theme.accent))
        ctx.fill(shape([p(-52, -56), p(-39, -50), p(-42, -45), p(-55, -51)]), with: .color(Theme.ink))
        ctx.fill(shape([p(70, -56), p(57, -50), p(60, -45), p(73, -51)]), with: .color(Theme.ink))
    }
    static func rocket(_ ctx: GraphicsContext, fire: Bool) {
        func p(_ x: CGFloat, _ y: CGFloat) -> CGPoint { CGPoint(x: x, y: y) }
        func shape(_ pts: [CGPoint]) -> Path { Path { $0.addLines(pts); $0.closeSubpath() } }
        if fire { ctx.fill(Path { $0.move(to: p(-4, 16)); $0.addQuadCurve(to: p(0, 35), control: p(-6, 27)); $0.addQuadCurve(to: p(4, 16), control: p(6, 27)) }, with: .color(Theme.accent)) }
        ctx.fill(shape([p(-6, 4), p(-13, 14), p(-13, 20), p(-5, 15)]), with: .color(Theme.crater)); ctx.fill(shape([p(6, 4), p(13, 14), p(13, 20), p(5, 15)]), with: .color(Theme.crater))
        let body = Path { $0.move(to: p(0, -22)); $0.addCurve(to: p(6, 15), control1: p(8, -14), control2: p(9, -2)); $0.addLine(to: p(-6, 15)); $0.addCurve(to: p(0, -22), control1: p(-9, -2), control2: p(-8, -14)) }
        ctx.fill(body, with: .color(.white))
        var inside = ctx
        inside.clip(to: body)
        inside.fill(Path(CGRect(x: 3, y: -22, width: 8, height: 38)), with: .color(Color(white: 0.8)))
        inside.fill(Path(CGRect(x: -10, y: 5.5, width: 20, height: 3.5)), with: .color(Theme.accent)); inside.fill(Path(CGRect(x: -10, y: -12, width: 20, height: 3)), with: .color(Theme.accent))
        ctx.stroke(body, with: .color(Theme.select), lineWidth: 0.8)
        ctx.fill(Path(ellipseIn: CGRect(x: -3.7, y: -6.2, width: 7.4, height: 7.4)), with: .color(Color(white: 0.08))); ctx.fill(Path(ellipseIn: CGRect(x: -2, y: -4.5, width: 4, height: 4)), with: .color(Theme.accent))
    }
}
