import SwiftUI

/// Las cuatro preguntas, de una en una.
struct OnboardingView: View {
    @Environment(Store.self) private var store
    @State private var text = ""
    @State private var error: String?
    @State private var importing = false
    @State private var pending: Data?
    @FocusState private var typing: Bool

    private let questions = ["¿Cuál es tu único propósito para 2027?", "¿En qué número estás hoy?", "¿A qué número quieres llegar el 31 de diciembre de 2027?", "¿En qué lo cuentas?"]
    private let hints = ["Correr 1.000 km", "0", "0", "kilos"]

    var body: some View {
        let step = min(store.planner.step, 3)
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                HStack(spacing: 6) {
                    ForEach(0..<4, id: \.self) { Capsule().fill($0 <= step ? Theme.accent : Theme.line).frame(width: 26, height: 5) }
                    Text("Pregunta \(step + 1) de 4").font(.subheadline).foregroundStyle(Theme.soft).padding(.leading, 6)
                }
                .accessibilityElement(children: .combine)
                Text(questions[step]).font(.largeTitle.weight(.semibold)).tracking(-0.8).fixedSize(horizontal: false, vertical: true).accessibilityAddTraits(.isHeader)
                TextField(hints[step], text: $text).font(.title2.weight(.medium)).focused($typing).submitLabel(.next).onSubmit(next)
                    .keyboardType(step == 1 || step == 2 ? .numbersAndPunctuation : .default)
                    .padding(.horizontal, 18).frame(minHeight: 64).background(Theme.panel, in: .rect(cornerRadius: 18)).overlay(RoundedRectangle(cornerRadius: 18).strokeBorder(typing ? Theme.ink : Theme.line, lineWidth: typing ? 2 : 1))
                    .accessibilityLabel(questions[step]).accessibilityIdentifier("respuesta")
                if step == 3 {
                    ScrollView(.horizontal) { HStack { ForEach(["kilos", "euros", "libros", "páginas"], id: \.self) { u in Button { text = u } label: { Chip(on: text == u) { Text(u) } } } } }.scrollIndicators(.hidden).scrollClipDisabled()
                }
                if let note = error ?? readAs(step == 1 || step == 2 ? text : "") { Text(note).font(.subheadline.weight(error == nil ? .regular : .semibold)).foregroundStyle(error == nil ? Theme.soft : Theme.ink) }
                HStack(spacing: 10) {
                    if step > 0 { Button("Atrás") { store.answer { $0.step -= 1 } }.buttonStyle(BigButton()) }
                    Button(step == 3 ? "Montar mi 2027" : "Siguiente", action: next).buttonStyle(BigButton(goal: true)).accessibilityIdentifier("siguiente")
                }
                if step == 0 { Button("Ya tengo una copia guardada") { importing = true }.font(.subheadline).underline().foregroundStyle(Theme.soft).frame(minHeight: 44) }
            }
            .padding(24).padding(.top, 60).frame(maxWidth: 620, alignment: .leading).frame(maxWidth: .infinity)
        }
        .scrollIndicators(.hidden).scrollBounceBehavior(.basedOnSize).buttonStyle(.plain)
        .background { scenery.ignoresSafeArea() }
        .onChange(of: store.planner.step, initial: true) { fill() }
        .onChange(of: text) { error = nil }
        .modifier(ImportBackup(isPresented: $importing, data: $pending))
    }

    private var scenery: some View {
        Canvas { ctx, s in
            Art.moon(ctx, CGPoint(x: s.width - 34, y: 112), min(s.width * 0.11, 80))
            Art.stars(ctx, CGRect(x: 0, y: s.height * 0.62, width: s.width, height: s.height * 0.26), count: 14)
            var g = ctx
            g.translateBy(x: s.width * 0.66, y: s.height - 60); g.scaleBy(x: 1.5, y: 1.5)
            g.stroke(Path { $0.move(to: CGPoint(x: -2000, y: 0)); $0.addLine(to: CGPoint(x: 2000, y: 0)) }, with: .color(Theme.select), lineWidth: 1)
            Art.site(g, .zero)
            g.translateBy(x: 0, y: -25)
            Art.rocket(g, fire: false)
        }
        .accessibilityHidden(true)
    }

    private func fill() {
        let p = store.planner
        func plain(_ v: Double?) -> String { v.map { Num.text($0).replacingOccurrences(of: "−", with: "-") } ?? "" }
        switch p.step { case 0: text = p.name; case 1: text = plain(p.start); case 2: text = plain(p.goal); default: text = p.unit }
        error = nil; typing = true
    }

    private func next() {
        let t = text.trimmingCharacters(in: .whitespacesAndNewlines), step = store.planner.step, value = Num.parse(t)
        switch step {
        case 0: guard !t.isEmpty else { error = "Escribe tu propósito para seguir."; return }
        case 1, 2:
            guard let value else { error = "Escribe un número, por ejemplo 72,5."; return }
            if step == 2, value == store.planner.start { error = "La meta tiene que ser distinta del número de partida."; return }
        default: guard !t.isEmpty else { error = "Escribe en qué lo cuentas."; return }
        }
        store.answer { p in
            switch step { case 0: p.name = String(t.prefix(140)); case 1: p.start = value; case 2: p.goal = value; default: p.unit = String(t.prefix(24)); p.since = Year.iso(store.today) }
            p.step += 1
            if p.step == 4, p.start == p.goal { p.step = 2 }
        }
        typing = store.planner.step < 4
    }
}
