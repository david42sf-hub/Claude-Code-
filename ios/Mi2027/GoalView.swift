import Charts
import SwiftUI

struct GoalView: View {
    @Environment(Store.self) private var store
    var edit: () -> Void
    @State private var text = ""
    @State private var date = Date.now
    @State private var error: String?
    @State private var picked: Double?
    @FocusState private var typing: Bool

    private var lastDay: Int { min(store.today, 364) }
    private var firstDay: Int { min(store.planner.since.flatMap(Year.index) ?? 0, 0, lastDay) }

    var body: some View {
        let p = store.planner
        ScrollView {
            VStack(spacing: 12) {
                VStack(alignment: .leading, spacing: 14) {
                    HStack(alignment: .top) {
                        Text(p.name).font(.title2.weight(.semibold))
                        Spacer()
                        Button(action: edit) { Text("Editar").font(.subheadline.weight(.semibold)).padding(.horizontal, 16).frame(minHeight: 44).background(Theme.panel2, in: .capsule).overlay(Capsule().strokeBorder(Theme.line)) }
                    }
                    HStack(alignment: .top, spacing: 12) {
                        figure("Partida", p.from, p.unit)
                        figure("Ahora", p.current, p.sorted.last.map { Year.short(Year.index($0.day) ?? 0) } ?? "sin resultados", accent: true).accessibilityIdentifier("ahora")
                        figure("Meta", p.to, "31 dic")
                    }
                }
                .card()
                form(p).card()
                chart(p).card()
                table(p).card()
                entries(p).card()
            }
            .padding(.horizontal, 10).padding(.bottom, 80)
        }
        .scrollIndicators(.hidden).scrollDismissesKeyboard(.interactively)
        .onAppear { date = Year.date(lastDay) }
    }

    private func figure(_ label: String, _ v: Double, _ note: String, accent: Bool = false) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(label).font(.footnote).foregroundStyle(Theme.soft)
            Text(Num.text(v)).font(.system(size: 32, weight: .semibold)).tracking(-1).lineLimit(1).minimumScaleFactor(0.4).foregroundStyle(accent ? Theme.accentText : Theme.ink)
            Text(note).font(.footnote).foregroundStyle(Theme.soft).lineLimit(1).minimumScaleFactor(0.8)
        }
        .frame(maxWidth: .infinity, alignment: .leading).accessibilityElement(children: .combine)
    }

    private func form(_ p: Planner) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Registrar un resultado").font(.headline)
            VStack(alignment: .leading, spacing: 6) {
                Text("¿En qué número estás? (\(p.unit))").font(.subheadline).foregroundStyle(Theme.soft)
                TextField("", text: $text).keyboardType(.numbersAndPunctuation).submitLabel(.done).focused($typing).onSubmit(register)
                    .font(.system(size: 26, weight: .semibold)).padding(.horizontal, 14).frame(minHeight: 58)
                    .background(Theme.panel2, in: .rect(cornerRadius: 14)).overlay(RoundedRectangle(cornerRadius: 14).strokeBorder(Theme.line))
                    .accessibilityLabel("¿En qué número estás?").accessibilityIdentifier("resultado")
                Text(readAs(text) ?? "El total al que has llegado, no lo que has sumado.").font(.footnote).foregroundStyle(Theme.soft)
            }
            DatePicker("Fecha", selection: $date, in: Year.date(firstDay)...Year.date(lastDay), displayedComponents: .date)
            if let error { Text(error).font(.subheadline.weight(.semibold)) }
            Button(action: register) { Text("Registrar").frame(maxWidth: .infinity) }.buttonStyle(BigButton(goal: true)).accessibilityIdentifier("registrar")
        }
        .onChange(of: text) { error = nil }
    }

    private func register() {
        guard let v = Num.parse(text) else { error = "Escribe un número, por ejemplo 72,5."; return }
        let day = min(max(Year.index(of: date), firstDay), lastDay)
        var after = store.planner
        let replaced = after.register(v, on: day)
        text = ""; typing = false
        store.commit(replaced ? "Sustituido el resultado del \(Year.short(day))" : "Registrado. El cohete ya está al \(Int(after.progress * 100 + 1e-9)) %") { $0 = after }
    }

    // MARK: Gráfica

    private struct Point: Identifiable { var id: Int; var x: Double; var y: Double; var real: Bool }

    private func chart(_ p: Planner) -> some View {
        let real = p.sorted.compactMap { e in Year.index(e.day).map { Point(id: $0, x: Double($0 + 1), y: e.value, real: true) } }
        let left = Double(min(real.first.map { min($0.id, firstDay) } ?? 0, 0)), from = Point(id: -9999, x: left, y: p.from, real: false)
        let plan = (left < 0 ? [Point(id: -1, x: left, y: p.from, real: false)] : []) + [Point(id: 0, x: 0, y: p.from, real: false)] + (0..<12).map { Point(id: $0 + 1, x: Double(Year.first[$0] + Year.length[$0]), y: p.target($0), real: false) }
        return VStack(alignment: .leading, spacing: 8) {
            Text(state(p)).font(.headline).accessibilityIdentifier("estado")
            HStack(spacing: 16) {
                Label { Text("Plan") } icon: { Rectangle().fill(.clear).frame(width: 22, height: 2).overlay(Line().stroke(Theme.soft, style: StrokeStyle(lineWidth: 2, dash: [5, 4]))) }
                Label { Text("Registrado") } icon: { Capsule().fill(Theme.accent).frame(width: 22, height: 2).overlay(Circle().fill(Theme.accent).frame(width: 8)) }
            }
            .font(.footnote).foregroundStyle(Theme.soft)
            Chart {
                ForEach(plan) { LineMark(x: .value("Día", $0.x), y: .value("Valor", $0.y), series: .value("Serie", "Plan")).foregroundStyle(Theme.soft).lineStyle(StrokeStyle(lineWidth: 2, dash: [5, 4])) }
                if !real.isEmpty { ForEach([from] + real) { LineMark(x: .value("Día", $0.x), y: .value("Valor", $0.y), series: .value("Serie", "Registrado")).foregroundStyle(Theme.accent).lineStyle(StrokeStyle(lineWidth: 2)) } }
                ForEach(real) { PointMark(x: .value("Día", $0.x), y: .value("Valor", $0.y)).foregroundStyle(Theme.accent).symbolSize(48) }
                if let x = picked {
                    RuleMark(x: .value("Día", x)).foregroundStyle(Theme.select).lineStyle(StrokeStyle(lineWidth: 1))
                        .annotation(position: .top, overflowResolution: .init(x: .fit(to: .chart), y: .fit(to: .chart))) { reading(p, x, real) }
                }
            }
            .chartXScale(domain: left...365)
            .chartYScale(domain: .automatic(includesZero: false))
            .chartXSelection(value: $picked)
            .chartXAxis { AxisMarks(values: (0..<12).map { Double(Year.first[$0]) + Double(Year.length[$0]) / 2 }) { v in AxisValueLabel(centered: false) { if let x = v.as(Double.self) { Text(Year.months[Year.month(of: Int(x))].prefix(1).uppercased()) } } } }
            .chartYAxis { AxisMarks(position: .leading) { v in AxisGridLine().foregroundStyle(Theme.line); AxisValueLabel { if let y = v.as(Double.self) { Text(Num.text(y)) } } } }
            .frame(height: 240)
            .accessibilityLabel("Línea del plan frente a los resultados registrados. Los valores están en la tabla de abajo.")
        }
    }
    private func reading(_ p: Planner, _ x: Double, _ real: [Point]) -> some View {
        let near = real.min { abs($0.x - x) < abs($1.x - x) }.flatMap { abs($0.x - x) < 9 ? $0 : nil }, at = near?.x ?? x
        return VStack(alignment: .leading, spacing: 1) {
            Text(Year.short(Int(at.rounded()) - 1)).bold()
            if let near { Text("Registrado: \(Num.with(near.y, p.unit))") }
            Text("Plan: \(Num.with(p.planned(at: at), p.unit))")
        }
        .font(.caption).foregroundStyle(Theme.bg).padding(8).background(Theme.ink, in: .rect(cornerRadius: 10))
    }
    private func state(_ p: Planner) -> String {
        let dir: Double = p.diff < 0 ? -1 : 1, gap = (p.current - p.planned(at: Double(store.today + 1))) * dir
        if (p.current - p.to) * dir >= 0 { return "Meta alcanzada" }
        if store.today < 0 { return "Cada mes, \(Num.signed(p.diff / 12)) \(p.unit)" }
        if abs(gap) < 0.005 { return "Vas justo en el plan" }
        return "Vas \(Num.with(abs(gap), p.unit)) por \(gap > 0 ? "delante" : "detrás") del plan"
    }

    private func table(_ p: Planner) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("Objetivo de cada mes").font(.headline)
            Grid(alignment: .trailing, horizontalSpacing: 8, verticalSpacing: 9) {
                GridRow { Text("Mes").gridColumnAlignment(.leading); Text("Objetivo"); Text("Registrado"); Text("Diferencia") }.font(.footnote).foregroundStyle(Theme.soft).lineLimit(1).minimumScaleFactor(0.7)
                ForEach(0..<12, id: \.self) { m in
                    let e = p.lastEntry(in: m), name = Year.months[m], now = (0...364).contains(store.today) && Year.month(of: store.today) == m
                    Divider().overlay(Theme.line)
                    GridRow {
                        Text(name.prefix(1).uppercased() + name.dropFirst()).frame(maxWidth: .infinity, alignment: .leading)
                        Text(Num.text(p.target(m))); Text(e.map { Num.text($0.value) } ?? "–"); Text(e.map { Num.signed($0.value - p.target(m)) } ?? "–")
                    }
                    .font(.subheadline.weight(now ? .bold : .regular)).monospacedDigit().lineLimit(1).minimumScaleFactor(0.7)
                }
            }
        }
    }

    private func entries(_ p: Planner) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text("Registrados").font(.headline)
            if p.entries.isEmpty { Text("El cohete espera tu primer resultado.").font(.subheadline).foregroundStyle(Theme.soft).padding(.vertical, 6) }
            ForEach(p.sorted.reversed()) { e in
                HStack {
                    Text(Num.with(e.value, p.unit)).fontWeight(.semibold)
                    Spacer()
                    Text(Year.short(Year.index(e.day) ?? 0)).foregroundStyle(Theme.soft)
                    Button { store.commit("Resultado borrado") { $0.entries.removeAll { $0.id == e.id } } } label: { Image(systemName: "xmark").font(.footnote.weight(.semibold)).foregroundStyle(Theme.soft).frame(width: 44, height: 44).contentShape(.rect) }
                        .accessibilityLabel("Borrar el resultado del \(Year.short(Year.index(e.day) ?? 0))")
                }
                Divider().overlay(Theme.line)
            }
        }
    }
}

func readAs(_ t: String) -> String? { t.contains { ".,".contains($0) } ? Num.parse(t).map { "Se lee como \(Num.text($0))" } : nil }

private struct Line: Shape { func path(in r: CGRect) -> Path { Path { $0.move(to: CGPoint(x: r.minX, y: r.midY)); $0.addLine(to: CGPoint(x: r.maxX, y: r.midY)) } } }

struct GoalEditor: View {
    @Environment(Store.self) private var store
    @Environment(\.dismiss) private var dismiss
    @State private var name = ""
    @State private var start = ""
    @State private var goal = ""
    @State private var unit = ""
    @State private var error: String?

    var body: some View {
        NavigationStack {
            Form {
                Section("Propósito") { TextField("Propósito", text: $name) }.listRowBackground(Theme.panel2)
                Section("Punto de partida") { TextField("Punto de partida", text: $start).keyboardType(.numbersAndPunctuation) }.listRowBackground(Theme.panel2)
                Section("Meta para el 31 de diciembre de 2027") { TextField("Meta", text: $goal).keyboardType(.numbersAndPunctuation) }.listRowBackground(Theme.panel2)
                Section("Lo cuento en") { TextField("Unidad", text: $unit) }.listRowBackground(Theme.panel2)
                if let error { Text(error).fontWeight(.semibold).listRowBackground(Theme.panel2) }
            }
            .scrollContentBackground(.hidden).background(Theme.panel)
            .navigationTitle("Mi propósito").navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancelar") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) { Button("Guardar", action: save).fontWeight(.semibold) }
            }
        }
        .foregroundStyle(Theme.ink).presentationBackground(Theme.panel).presentationCornerRadius(26)
        .onAppear {
            let p = store.planner
            name = p.name; unit = p.unit
            // Sin puntos de millar y con todos los decimales, para no redondear al volver a guardar.
            start = "\(p.from)".replacingOccurrences(of: ".0", with: "", options: [.anchored, .backwards]).replacingOccurrences(of: ".", with: ",")
            goal = "\(p.to)".replacingOccurrences(of: ".0", with: "", options: [.anchored, .backwards]).replacingOccurrences(of: ".", with: ",")
        }
    }
    private func save() {
        let n = name.trimmingCharacters(in: .whitespaces), u = unit.trimmingCharacters(in: .whitespaces)
        guard !n.isEmpty else { error = "Escribe tu propósito."; return }
        guard let a = Num.parse(start), let b = Num.parse(goal) else { error = "Escribe los dos números, por ejemplo 72,5."; return }
        guard a != b else { error = "La meta tiene que ser distinta del punto de partida."; return }
        guard !u.isEmpty else { error = "Escribe en qué lo cuentas."; return }
        store.commit("Propósito actualizado") { $0.name = String(n.prefix(140)); $0.start = a; $0.goal = b; $0.unit = String(u.prefix(24)) }
        dismiss()
    }
}
