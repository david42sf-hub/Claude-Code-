import SwiftUI

@main
struct Mi2027App: App {
    @State private var store = Store()
    @Environment(\.scenePhase) private var phase

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(store)
                .environment(\.locale, Locale(identifier: "es_ES"))
                .preferredColorScheme(store.light ? .light : .dark)
                .tint(Theme.ink)
                .onReceive(NotificationCenter.default.publisher(for: .NSCalendarDayChanged).receive(on: RunLoop.main)) { _ in store.refreshToday() }
        }
        .onChange(of: phase) { _, new in if new == .active { store.refreshToday() } }
    }
}

struct RootView: View {
    @Environment(Store.self) private var store
    var body: some View {
        ZStack {
            Theme.bg.ignoresSafeArea()
            if store.planner.isReady { MainView() } else { OnboardingView() }
        }
        .foregroundStyle(Theme.ink)
        .overlay(alignment: .bottom) { ToastView() }
        .alert("No se ha podido guardar", isPresented: Binding(get: { store.problem != nil }, set: { if !$0 { store.problem = nil } })) {
            Button("Entendido", role: .cancel) {}
        } message: { Text(store.problem ?? "") }
    }
}

enum Tab: String, CaseIterable, Identifiable {
    case year = "Año", month = "Mes", goal = "Objetivo", board = "Tablero"
    var id: String { rawValue }
}

struct MainView: View {
    @Environment(Store.self) private var store
    @State private var editing: PlanDraft?
    @State private var goalSheet = false
    @State private var confirmReset = false
    @State private var importing = false
    @State private var pendingImport: Data?
    @State private var export: BackupFile?

    var body: some View {
        @Bindable var store = store
        VStack(spacing: 10) {
            HStack(spacing: 8) {
                Image(systemName: "location.north.fill").rotationEffect(.degrees(45)).font(.system(size: 15, weight: .bold))
                    .foregroundStyle(Theme.accentInk).frame(width: 36, height: 36).background(Theme.accent, in: .rect(cornerRadius: 11))
                    .accessibilityHidden(true)
                Text("Mi 2027").font(.headline).lineLimit(1)
                Spacer()
                Button { store.undo() } label: { RoundIcon(name: "arrow.uturn.backward") }
                    .disabled(!store.canUndo).opacity(store.canUndo ? 1 : 0.35).accessibilityLabel("Deshacer")
                Menu {
                    Button("Editar mi propósito", systemImage: "pencil") { goalSheet = true }
                    Button(store.light ? "Modo oscuro" : "Modo claro", systemImage: store.light ? "moon" : "sun.max") { store.light.toggle() }
                    Section {
                        Button("Guardar una copia", systemImage: "square.and.arrow.up") { export = store.backup() }
                        Button("Abrir una copia", systemImage: "square.and.arrow.down") { importing = true }
                    }
                    Button("Empezar de cero", systemImage: "trash", role: .destructive) { confirmReset = true }
                } label: { RoundIcon(name: "ellipsis") }
                .accessibilityLabel("Más opciones")
                Button { editing = store.newDraft() } label: { RoundIcon(name: "plus", strong: true) }.accessibilityLabel("Añadir plan")
            }
            .padding(.horizontal, 16)

            HStack(spacing: 0) {
                ForEach(Tab.allCases) { t in
                    Button { store.tab = t } label: {
                        Text(t.rawValue).font(.subheadline.weight(.medium)).lineLimit(1).minimumScaleFactor(0.8)
                            .frame(maxWidth: .infinity, minHeight: 38)
                            .foregroundStyle(store.tab == t ? Theme.bg : Theme.soft)
                            .background(store.tab == t ? Theme.ink : .clear, in: .capsule)
                            .contentShape(.capsule)
                    }
                    .accessibilityAddTraits(store.tab == t ? .isSelected : [])
                }
            }
            .padding(3).background(Theme.panel, in: .capsule).overlay(Capsule().strokeBorder(Theme.line))
            .padding(.horizontal, 16)

            switch store.tab {
            case .year: YearView(edit: { editing = $0 })
            case .month: MonthView(edit: { editing = $0 })
            case .goal: GoalView(edit: { goalSheet = true })
            case .board: BoardView()
            }
        }
        .buttonStyle(.plain)
        .padding(.top, 6)
        .sheet(item: $editing) { PlanEditor(draft: $0) }
        .sheet(isPresented: $goalSheet) { GoalEditor() }
        .confirmationDialog("¿Empezar de cero?", isPresented: $confirmReset, titleVisibility: .visible) {
            Button("Borrar todo", role: .destructive) { store.reset() }
            Button("Cancelar", role: .cancel) {}
        } message: { Text("Se borrará todo: propósito, planes, rutinas, resultados y tablero. No se puede deshacer.") }
        .fileExporter(isPresented: Binding(get: { export != nil }, set: { if !$0 { export = nil } }), document: export, contentType: .json,
                      defaultFilename: "planificador-2027-copia") { result in
            if case .failure(let e) = result { store.problem = "La copia no se ha guardado. \(e.localizedDescription)" }
        }
        .modifier(ImportBackup(isPresented: $importing, data: $pendingImport))
    }
}

/// Elegir un archivo de copia y confirmar antes de sustituir lo que haya.
struct ImportBackup: ViewModifier {
    @Environment(Store.self) private var store
    @Binding var isPresented: Bool
    @Binding var data: Data?

    func body(content: Content) -> some View {
        content
            .fileImporter(isPresented: $isPresented, allowedContentTypes: [.json]) { result in
                guard case .success(let url) = result else { return }
                let scoped = url.startAccessingSecurityScopedResource()
                defer { if scoped { url.stopAccessingSecurityScopedResource() } }
                guard let d = try? Data(contentsOf: url), store.canRead(d) else {
                    store.problem = "Ese archivo no es una copia de este planificador."
                    return
                }
                if store.planner.isReady { data = d } else { store.restore(d) }
            }
            .confirmationDialog("¿Abrir esta copia?", isPresented: Binding(get: { data != nil }, set: { if !$0 { data = nil } }), titleVisibility: .visible, presenting: data) { d in
                Button("Sustituir por la copia", role: .destructive) { store.restore(d) }
                Button("Cancelar", role: .cancel) {}
            } message: { _ in Text("Lo que tienes ahora se sustituirá por la copia.") }
    }
}

struct ToastView: View {
    @Environment(Store.self) private var store
    var body: some View {
        if let t = store.toast {
            HStack(spacing: 4) {
                Text(t.text).font(.subheadline.weight(.medium)).padding(.leading, 18).padding(.vertical, 8)
                if t.undo {
                    Button("Deshacer") { store.undo() }.font(.subheadline.weight(.bold)).underline().frame(minWidth: 44, minHeight: 44).padding(.horizontal, 12)
                } else { Color.clear.frame(width: 12, height: 44) }
            }
            .foregroundStyle(Theme.bg).background(Theme.ink, in: .rect(cornerRadius: 18))
            .shadow(color: .black.opacity(0.4), radius: 16, y: 6)
            .padding(.horizontal, 16).padding(.bottom, 12)
            .transition(.move(edge: .bottom).combined(with: .opacity))
            .task(id: t.id) { try? await Task.sleep(for: .seconds(5)); if !Task.isCancelled { withAnimation { store.toast = nil } } }
        }
    }
}
