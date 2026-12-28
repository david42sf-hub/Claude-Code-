import SwiftUI
import UIKit
import UniformTypeIdentifiers

/// Guarda todo en el teléfono: un archivo con los datos y una carpeta con las imágenes. No usa red.
@Observable @MainActor
final class Store {
    private(set) var planner = Planner()
    private(set) var today = 0
    var tab: Tab { didSet { prefs.set(tab.rawValue, forKey: "tab") } }
    var timeline: Bool { didSet { prefs.set(timeline, forKey: "timeline") } }
    var light: Bool { didSet { prefs.set(light, forKey: "light") } }
    var month = 0
    /// Punto del camino donde se ve el cohete. Va detrás de `planner.progress` para poder animar el salto.
    var shownProgress: Double?
    var problem: String?
    struct Toast: Equatable { let id = UUID(); var text: String; var undo: Bool }
    var toast: Toast?

    private var history: [Planner] = []
    var canUndo: Bool { !history.isEmpty }
    @ObservationIgnored private let prefs: UserDefaults
    @ObservationIgnored private let folder: URL
    @ObservationIgnored private var pictures: [String: UIImage] = [:]
    @ObservationIgnored private var fixedToday: Int?
    private var file: URL { folder.appendingPathComponent("planificador.json") }
    private var imageFolder: URL { folder.appendingPathComponent("imagenes", isDirectory: true) }

    init() {
        let args = ProcessInfo.processInfo.arguments
        var root = URL.applicationSupportDirectory.appendingPathComponent("Mi2027", isDirectory: true)
        var defaults = UserDefaults.standard
        #if DEBUG
        // Solo para pruebas: datos aparte y una fecha fija.
        if args.contains("-pruebas") {
            root = URL.temporaryDirectory.appendingPathComponent("pruebas", isDirectory: true)
            defaults = UserDefaults(suiteName: "pruebas")!
            if !args.contains("-conservar") {
                try? FileManager.default.removeItem(at: root)
                defaults.removePersistentDomain(forName: "pruebas")
            }
        }
        if let i = args.firstIndex(of: "-hoy"), i + 1 < args.count { fixedToday = Year.index(args[i + 1]) }
        #endif
        folder = root
        prefs = defaults
        tab = Tab(rawValue: defaults.string(forKey: "tab") ?? "") ?? .year
        timeline = defaults.bool(forKey: "timeline")
        light = defaults.bool(forKey: "light")
        today = fixedToday ?? Year.index(of: .now)
        month = Year.month(of: min(max(today, 0), 364))
        try? FileManager.default.createDirectory(at: imageFolder, withIntermediateDirectories: true)
        load()
        #if DEBUG
        if args.contains("-ejemplo") { planner = .example; save() }
        #endif
    }

    func refreshToday() { today = fixedToday ?? Year.index(of: .now) }

    // MARK: Guardar y deshacer

    private func load() {
        guard let data = try? Data(contentsOf: file) else {
            if FileManager.default.fileExists(atPath: file.path) { problem = "No se han podido leer los datos guardados." }
            return
        }
        do { planner = try JSONDecoder().decode(Planner.self, from: data); cleanImages() } catch {
            // Se aparta el archivo dañado en vez de escribir encima.
            try? FileManager.default.moveItem(at: file, to: folder.appendingPathComponent("planificador-ilegible-\(Int(Date.now.timeIntervalSince1970)).json"))
            problem = "No se han podido leer los datos guardados. El archivo original se ha apartado sin borrarlo."
        }
    }
    private func save() {
        do { try JSONEncoder().encode(planner).write(to: file, options: .atomic) } catch {
            problem = "Puede que no quede espacio en el teléfono. \(error.localizedDescription)"
        }
    }
    func commit(_ message: String? = nil, _ change: (inout Planner) -> Void) {
        var next = planner
        change(&next)
        guard next != planner else { return }
        history.append(planner)
        if history.count > 60 { history.removeFirst() }
        planner = next
        save()
        if let message { withAnimation { toast = Toast(text: message, undo: true) } }
    }
    /// Cambios que no se deshacen: las cuatro preguntas.
    func answer(_ change: (inout Planner) -> Void) { change(&planner); save() }
    func undo() {
        guard let last = history.popLast() else { return }
        planner = last
        save()
        withAnimation { toast = Toast(text: "Deshecho", undo: false) }
    }
    func reset() {
        planner = Planner(); history = []; shownProgress = nil; toast = nil; tab = .year
        save(); cleanImages()
    }

    // MARK: Imágenes

    func image(_ id: String) -> UIImage? {
        if let i = pictures[id] { return i }
        guard let i = UIImage(contentsOfFile: imageFolder.appendingPathComponent(id).path) else { return nil }
        pictures[id] = i
        return i
    }
    /// Reduce la foto y la guarda. Devuelve su nombre y su tamaño.
    func addImage(_ data: Data) -> (id: String, size: CGSize)? {
        guard let original = UIImage(data: data), original.size.width > 0, original.size.height > 0 else { return nil }
        let k = min(1, 1800 / max(original.size.width, original.size.height))
        let size = CGSize(width: original.size.width * k, height: original.size.height * k)
        let format = UIGraphicsImageRendererFormat(); format.scale = 1
        let small = UIGraphicsImageRenderer(size: size, format: format).image { _ in original.draw(in: CGRect(origin: .zero, size: size)) }
        let id = newID()
        guard let out = small.jpegData(compressionQuality: 0.86), (try? out.write(to: imageFolder.appendingPathComponent(id), options: .atomic)) != nil else { return nil }
        pictures[id] = small
        return (id, size)
    }
    private func cleanImages() {
        let used = Set(planner.board.compactMap(\.image))
        for f in (try? FileManager.default.contentsOfDirectory(atPath: imageFolder.path)) ?? [] where !used.contains(f) {
            try? FileManager.default.removeItem(at: imageFolder.appendingPathComponent(f)); pictures[f] = nil
        }
    }

    // MARK: Copia de seguridad

    func backup() -> BackupFile? {
        var b = Backup(state: planner)
        for id in planner.board.compactMap(\.image) {
            if let d = try? Data(contentsOf: imageFolder.appendingPathComponent(id)) { b.images[id] = .init(type: d.starts(with: [0x89, 0x50]) ? "image/png" : "image/jpeg", data: d.base64EncodedString()) }
        }
        do { return BackupFile(data: try JSONEncoder().encode(b)) } catch { problem = "No se ha podido preparar la copia."; return nil }
    }
    private func read(_ data: Data) -> Backup? {
        guard let b = try? JSONDecoder().decode(Backup.self, from: data), b.app == Backup.app else { return nil }
        return b
    }
    func canRead(_ data: Data) -> Bool { read(data) != nil }
    func restore(_ data: Data) {
        guard var b = read(data) else { return }
        var names: [String: String] = [:]
        for (old, pic) in b.images {
            guard let raw = Data(base64Encoded: pic.data) else { continue }
            let id = newID()                                  // nombre propio: el del archivo no se usa como ruta
            do { try raw.write(to: imageFolder.appendingPathComponent(id), options: .atomic); names[old] = id } catch {
                problem = "No hay sitio para las imágenes de la copia. No se ha cambiado nada."; cleanImages(); return
            }
        }
        for i in b.state.board.indices { if let old = b.state.board[i].image { b.state.board[i].image = names[old] ?? newID() } }
        planner = b.state; history = []; shownProgress = nil; tab = .year
        save(); cleanImages()
        withAnimation { toast = Toast(text: "Copia abierta", undo: false) }
    }

    func newDraft(on day: Int? = nil, to end: Int? = nil) -> PlanDraft {
        var d = min(max(today, 0), 364)
        if tab == .month, Year.month(of: d) != month { d = Year.first[month] }
        return PlanDraft(start: day ?? d, end: end ?? day ?? d)
    }
}

struct BackupFile: FileDocument {
    static let readableContentTypes: [UTType] = [.json]
    var data: Data
    init(data: Data) { self.data = data }
    init(configuration: ReadConfiguration) throws { data = configuration.file.regularFileContents ?? Data() }
    func fileWrapper(configuration: WriteConfiguration) throws -> FileWrapper { FileWrapper(regularFileWithContents: data) }
}

#if DEBUG
extension Planner {
    static var example: Planner {
        var p = Planner()
        p.step = 4; p.name = "Correr 1.000 km"; p.start = 0; p.goal = 1000; p.unit = "km"; p.since = "2026-12-26"
        p.plans = [Plan(title: "Media maratón", kind: .hito, start: 97, end: 101, goal: true), Plan(title: "Vacaciones en Asturias", kind: .viaje, start: 215, end: 228),
                   Plan(title: "Cumpleaños de Ana", kind: .cumple, start: 50, end: 50), Plan(title: "Semana de carga", start: 128, end: 132, goal: true), Plan(title: "Mudanza", kind: .proyecto, start: 160, end: 168)]
        p.routines = [Routine(title: "Salir a correr", goal: true, weekdays: [0, 2, 4], done: [3, 5, 7, 10, 12, 14, 17, 19, 21, 24, 26, 28]), Routine(title: "Planear la semana", weekdays: [6], done: [2, 9])]
        p.entries = [Entry(day: "2027-01-31", value: 70), Entry(day: "2027-02-28", value: 180), Entry(day: "2027-03-31", value: 262)]
        p.board = [BoardItem(type: "note", x: 24, y: 30, w: 200, h: 120, text: "Zapatillas nuevas antes de marzo")]
        return p
    }
}
#endif
