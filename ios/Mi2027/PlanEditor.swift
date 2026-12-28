import SwiftUI

/// Lo que se está escribiendo en la ficha, antes de guardarlo.
struct PlanDraft: Identifiable {
    let id = UUID()
    var existing: String?
    var title = ""
    var kind = Kind.tarea
    var goal = false
    var done = false
    var start: Int
    var end: Int
    var weekly = false
    var weekdays: Set<Int> = []

    init(start: Int, end: Int) { self.start = start; self.end = end; weekdays = [Year.weekday(start)] }
    init(_ p: Plan) { existing = p.id; title = p.title; kind = p.kind; goal = p.goal; done = p.done; start = p.start; end = p.end }
    init(_ r: Routine) { existing = r.id; title = r.title; kind = r.kind; goal = r.goal; start = r.start; end = r.end; weekly = true; weekdays = Set(r.weekdays) }
}

struct PlanEditor: View {
    @Environment(Store.self) private var store
    @Environment(\.dismiss) private var dismiss
    @State var draft: PlanDraft
    @State private var error: String?
    @FocusState private var typing: Bool
    private let year = Year.date(0)...Year.date(364)

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    TextField("¿Qué vas a hacer?", text: $draft.title).focused($typing).submitLabel(.done).accessibilityIdentifier("nombre")
                    Toggle(isOn: $draft.goal) { Label { Text("Es trabajo de mi propósito") } icon: { GoalMark(size: 13) } }.tint(Theme.accent).accessibilityIdentifier("esPropósito")
                    Picker("Tipo", selection: $draft.kind) { ForEach(Kind.allCases) { Label($0.name, systemImage: $0.symbol).tag($0) } }
                }
                .listRowBackground(Theme.panel2)
                Section {
                    if draft.existing == nil {
                        Picker("Repetir", selection: $draft.weekly) { Text("Una vez").tag(false); Text("Cada semana").tag(true) }.pickerStyle(.segmented)
                            .onChange(of: draft.weekly) { _, on in weekly(on) }
                    }
                    if draft.weekly { weekdays }
                    DatePicker("Desde", selection: date(\.start), in: year, displayedComponents: .date)
                    DatePicker("Hasta", selection: date(\.end), in: Year.date(draft.start)...Year.date(364), displayedComponents: .date)
                    if !draft.weekly { Toggle("Hecho", isOn: $draft.done).tint(Theme.select) }
                }
                .listRowBackground(Theme.panel2)
                if let error { Text(error).fontWeight(.semibold).listRowBackground(Theme.panel2) }
                if draft.existing != nil { Button(draft.weekly ? "Borrar rutina" : "Borrar plan", role: .destructive, action: remove).listRowBackground(Theme.panel2) }
            }
            .scrollContentBackground(.hidden).background(Theme.panel)
            .navigationTitle(draft.existing == nil ? "Nuevo plan" : draft.weekly ? "Editar rutina" : "Editar plan").navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancelar") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) { Button("Guardar", action: save).fontWeight(.semibold) }
            }
        }
        .foregroundStyle(Theme.ink).presentationBackground(Theme.panel).presentationCornerRadius(26)
        .onAppear { original = (draft.start, draft.end); if draft.existing == nil { typing = true } }
    }

    @State private var original = (0, 364)
    /// Una rutina nueva vale para todo el año; al volver a «Una vez» se recuperan los días elegidos.
    private func weekly(_ on: Bool) {
        if on, (draft.start, draft.end) == original { draft.start = 0; draft.end = 364 } else if !on, (draft.start, draft.end) == (0, 364) { (draft.start, draft.end) = original }
    }

    private var weekdays: some View {
        HStack(spacing: 5) {
            ForEach(0..<7, id: \.self) { i in
                let on = draft.weekdays.contains(i)
                Button { if on { draft.weekdays.remove(i) } else { draft.weekdays.insert(i) } } label: {
                    Text(["L", "M", "X", "J", "V", "S", "D"][i]).fontWeight(.semibold).frame(maxWidth: .infinity, minHeight: 44)
                        .foregroundStyle(on ? Theme.bg : Theme.ink).background(on ? Theme.ink : Theme.panel, in: .rect(cornerRadius: 12))
                }
                .buttonStyle(.plain).accessibilityLabel(Year.weekdays[i]).accessibilityAddTraits(on ? .isSelected : [])
            }
        }
    }

    private func date(_ key: WritableKeyPath<PlanDraft, Int>) -> Binding<Date> {
        Binding { Year.date(draft[keyPath: key]) } set: {
            draft[keyPath: key] = min(max(Year.index(of: $0), 0), 364)
            if draft.end < draft.start { draft.end = draft.start }
        }
    }

    private func save() {
        let title = String(draft.title.trimmingCharacters(in: .whitespacesAndNewlines).prefix(140)), d = draft
        guard !title.isEmpty else { error = "Ponle un nombre al plan."; typing = true; return }
        if d.weekly {
            var r = Routine(title: title, kind: d.kind, goal: d.goal, start: d.start, end: d.end, weekdays: d.weekdays.sorted())
            guard !r.weekdays.isEmpty else { error = "Elige al menos un día de la semana."; return }
            guard !r.dates.isEmpty else { error = "Entre esas fechas no cae ninguno de esos días."; return }
            store.commit { s in
                if let i = s.routines.firstIndex(where: { $0.id == d.existing }) { r.id = s.routines[i].id; r.done = s.routines[i].done; s.routines[i] = r } else { s.routines.append(r) }
            }
        } else {
            var p = Plan(title: title, kind: d.kind, start: d.start, end: d.end, goal: d.goal, done: d.done)
            store.commit { s in
                if let i = s.plans.firstIndex(where: { $0.id == d.existing }) { p.id = s.plans[i].id; s.plans[i] = p } else { s.plans.append(p) }
            }
        }
        dismiss()
    }
    private func remove() {
        let id = draft.existing
        store.commit(draft.weekly ? "Rutina borrada" : "Plan borrado") { s in s.plans.removeAll { $0.id == id }; s.routines.removeAll { $0.id == id } }
        dismiss()
    }
}
