import Foundation

// Lógica del planificador, sin interfaz. Cada día de 2027 es un número de 0 (1 de enero) a 364.
// Los nombres de los campos coinciden con los de la copia de seguridad del planificador web,
// para que esa copia se pueda abrir también aquí.

enum Kind: String, Codable, CaseIterable, Identifiable {
    case proyecto, hito, tarea, evento, viaje, cumple
    var id: String { rawValue }
    var name: String {
        switch self {
        case .proyecto: "Proyecto"
        case .hito: "Hito"
        case .tarea: "Tarea"
        case .evento: "Evento"
        case .viaje: "Viaje"
        case .cumple: "Cumpleaños"
        }
    }
    var symbol: String {
        switch self {
        case .proyecto: "square.3.layers.3d"
        case .hito: "flag"
        case .tarea: "checkmark.square"
        case .evento: "calendar"
        case .viaje: "paperplane"
        case .cumple: "birthday.cake"
        }
    }
}

struct Plan: Codable, Identifiable, Equatable {
    var id = newID()
    var title: String
    var kind: Kind = .tarea
    var start: Int
    var end: Int
    var goal = false
    var done = false
    enum CodingKeys: String, CodingKey { case id, title = "t", kind = "k", start = "s", end = "e", goal = "g", done = "d" }

    func covers(_ day: Int) -> Bool { day >= start && day <= end }

    /// Lo mueve sin cambiar su duración ni salirse de 2027.
    func moved(by days: Int) -> Plan {
        var p = self
        let length = end - start
        p.start = min(max(start + days, 0), 364 - length)
        p.end = p.start + length
        return p
    }
    func withStart(_ day: Int) -> Plan { var p = self; p.start = min(max(day, 0), end); return p }
    func withEnd(_ day: Int) -> Plan { var p = self; p.end = max(min(day, 364), start); return p }
}

struct Routine: Codable, Identifiable, Equatable {
    var id = newID()
    var title: String
    var kind: Kind = .tarea
    var goal = false
    var start = 0
    var end = 364
    var weekdays: [Int]          // lunes = 0
    var done: [Int] = []
    enum CodingKeys: String, CodingKey { case id, title = "t", kind = "k", goal = "g", start = "s", end = "e", weekdays = "days", done }

    func covers(_ day: Int) -> Bool { day >= start && day <= end && weekdays.contains(Year.weekday(day)) }
    func isDone(_ day: Int) -> Bool { done.contains(day) }
    var dates: [Int] { start > end ? [] : (start...end).filter(covers) }
    var doneCount: Int { done.filter(covers).count }
    var weekdaysText: String {
        if weekdays.count == 7 { return "Cada día" }
        let names = weekdays.sorted().map { Year.shortWeekdays[$0] }
        guard names.count > 1 else { return "Cada " + (names.first ?? "") }
        return "Cada " + names.dropLast().joined(separator: ", ") + " y " + names.last!
    }
}

struct Entry: Codable, Identifiable, Equatable {
    var id = newID()
    var day: String              // aaaa-mm-dd
    var value: Double
    enum CodingKeys: String, CodingKey { case id, day, value = "n" }
}

struct BoardItem: Codable, Identifiable, Equatable {
    var id = newID()
    var type: String             // "note" o "img"
    var x: Double
    var y: Double
    var w: Double
    var h: Double
    var text = ""
    var image: String?
    enum CodingKeys: String, CodingKey { case id, type = "k", x, y, w, h, text = "t", image = "img" }
    var isNote: Bool { type == "note" }
}

func newID() -> String { UUID().uuidString.lowercased() }

struct Planner: Codable, Equatable {
    var step = 0                 // preguntas ya contestadas; con 4 está listo
    var name = ""
    var start: Double?
    var goal: Double?
    var unit = ""
    var since: String?
    var plans: [Plan] = []
    var routines: [Routine] = []
    var entries: [Entry] = []
    var board: [BoardItem] = []
    enum CodingKeys: String, CodingKey { case step, name, start, goal, unit, since, plans, routines = "weekly", entries = "logs", board }

    init() {}

    // Tolerante: una copia antigua o con un elemento dañado no impide abrir el resto.
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        func list<T: Decodable>(_ key: CodingKeys) -> [T] {
            ((try? c.decodeIfPresent([Safe<T>].self, forKey: key)) ?? []).compactMap(\.value)
        }
        name = (try? c.decode(String.self, forKey: .name)) ?? ""
        start = try? c.decode(Double.self, forKey: .start)
        goal = try? c.decode(Double.self, forKey: .goal)
        unit = (try? c.decode(String.self, forKey: .unit)) ?? ""
        since = (try? c.decode(String.self, forKey: .since)).flatMap { Year.index($0) == nil ? nil : $0 }
        step = min(max((try? c.decode(Int.self, forKey: .step)) ?? 0, 0), 4)
        plans = (list(.plans) as [LoosePlan]).map(\.plan).filter { $0.start >= 0 && $0.end <= 364 && $0.start <= $0.end }
        routines = (list(.routines) as [LooseRoutine]).map(\.routine).filter {
            $0.start >= 0 && $0.end <= 364 && !$0.weekdays.isEmpty && $0.weekdays.allSatisfy((0...6).contains)
        }
        entries = (list(.entries) as [Entry]).filter { Year.index($0.day) != nil && $0.value.isFinite }
        board = list(.board)
        if step == 4 && (name.isEmpty || unit.isEmpty || start == nil || goal == nil || start == goal) { step = 0 }
    }

    var isReady: Bool { step == 4 }

    // MARK: Propósito

    var from: Double { start ?? 0 }
    var to: Double { goal ?? 1 }
    var diff: Double { to - from }
    var sorted: [Entry] { entries.sorted { $0.day < $1.day } }
    var current: Double { sorted.last?.value ?? from }

    /// De 0 a 1. Depende solo de los resultados registrados: ni planes ni tareas mueven el cohete.
    var progress: Double { diff == 0 ? 0 : min(max((current - from) / diff, 0), 1) }

    /// Objetivo al cerrar el mes (0 = enero): la diferencia repartida en doce partes iguales.
    func target(_ month: Int) -> Double { from + diff * Double(month + 1) / 12 }

    /// Valor del plan tras `x` días de 2027 (de 0 a 365).
    func planned(at x: Double) -> Double {
        if x <= 0 { return from }
        if x >= 365 { return to }
        let m = (0..<12).last { Double(Year.first[$0]) <= x } ?? 0
        return from + diff * (Double(m) + (x - Double(Year.first[m])) / Double(Year.length[m])) / 12
    }

    func lastEntry(in month: Int) -> Entry? {
        sorted.last { Year.index($0.day).map { (0...364).contains($0) && Year.month(of: $0) == month } ?? false }
    }

    /// Un resultado por día: si ya había uno, lo sustituye. Devuelve si lo hizo.
    @discardableResult
    mutating func register(_ value: Double, on day: Int) -> Bool {
        let iso = Year.iso(day)
        if let i = entries.firstIndex(where: { $0.day == iso }) { entries[i].value = value; return true }
        entries.append(Entry(day: iso, value: value))
        return false
    }

    // MARK: Días

    struct Item: Identifiable {
        enum Source { case plan(Plan), routine(Routine) }
        var source: Source
        var done: Bool
        var id: String { switch source { case .plan(let p): p.id; case .routine(let r): r.id } }
        var title: String { switch source { case .plan(let p): p.title; case .routine(let r): r.title } }
        var goal: Bool { switch source { case .plan(let p): p.goal; case .routine(let r): r.goal } }
        var kind: Kind { switch source { case .plan(let p): p.kind; case .routine(let r): r.kind } }
    }

    func items(on day: Int) -> [Item] {
        let a = plans.filter { $0.covers(day) }.map { Item(source: .plan($0), done: $0.done) }
        let b = routines.filter { $0.covers(day) }.map { Item(source: .routine($0), done: $0.isDone(day)) }
        return (a + b).filter(\.goal) + (a + b).filter { !$0.goal }
    }

    func goalDays(_ range: Range<Int>) -> Int {
        range.filter { d in plans.contains { $0.goal && $0.covers(d) } || routines.contains { $0.goal && $0.covers(d) } }.count
    }

    var doneDays: Int {
        var days = Set(routines.flatMap { r in r.done.filter(r.covers) })
        for p in plans where p.done { days.formUnion(p.start...p.end) }
        return days.count
    }

    mutating func toggle(_ item: Item, on day: Int) {
        switch item.source {
        case .plan(let p):
            if let i = plans.firstIndex(where: { $0.id == p.id }) { plans[i].done.toggle() }
        case .routine(let r):
            guard let i = routines.firstIndex(where: { $0.id == r.id }) else { return }
            if let j = routines[i].done.firstIndex(of: day) { routines[i].done.remove(at: j) } else { routines[i].done.append(day) }
        }
    }
}

// MARK: Lectura tolerante

private struct Safe<T: Decodable>: Decodable {
    var value: T?
    init(from decoder: Decoder) throws { value = try? T(from: decoder) }
}
private struct LoosePlan: Decodable {
    var plan: Plan
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: Plan.CodingKeys.self)
        plan = Plan(id: try c.decode(String.self, forKey: .id), title: try c.decode(String.self, forKey: .title),
                    kind: (try? c.decode(Kind.self, forKey: .kind)) ?? .tarea,
                    start: try c.decode(Int.self, forKey: .start), end: try c.decode(Int.self, forKey: .end),
                    goal: (try? c.decode(Bool.self, forKey: .goal)) ?? false, done: (try? c.decode(Bool.self, forKey: .done)) ?? false)
    }
}
private struct LooseRoutine: Decodable {
    var routine: Routine
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: Routine.CodingKeys.self)
        routine = Routine(id: try c.decode(String.self, forKey: .id), title: try c.decode(String.self, forKey: .title),
                          kind: (try? c.decode(Kind.self, forKey: .kind)) ?? .tarea, goal: (try? c.decode(Bool.self, forKey: .goal)) ?? false,
                          start: try c.decode(Int.self, forKey: .start), end: try c.decode(Int.self, forKey: .end),
                          weekdays: try c.decode([Int].self, forKey: .weekdays), done: (try? c.decode([Int].self, forKey: .done)) ?? [])
    }
}

// MARK: Calendario de 2027

enum Year {
    static let months = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"]
    static let length = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
    static let first = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334]
    static let shortWeekdays = ["lun", "mar", "mié", "jue", "vie", "sáb", "dom"]
    static let weekdays = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"]

    private static let utc: Calendar = { var c = Calendar(identifier: .gregorian); c.timeZone = TimeZone(identifier: "UTC")!; return c }()
    private static let zero = utc.date(from: DateComponents(year: 2027, month: 1, day: 1))!

    static func range(_ month: Int) -> Range<Int> { first[month]..<(first[month] + length[month]) }
    static func month(of day: Int) -> Int { (0..<12).last { first[$0] <= day } ?? 0 }
    /// El 1 de enero de 2027 es viernes. Lunes = 0.
    static func weekday(_ day: Int) -> Int { ((day + 4) % 7 + 7) % 7 }
    static func weeks(_ month: Int) -> [[Int?]] {
        var cells: [Int?] = Array(repeating: nil, count: weekday(first[month])) + range(month).map { $0 }
        while cells.count % 7 != 0 { cells.append(nil) }
        return stride(from: 0, to: cells.count, by: 7).map { Array(cells[$0..<$0 + 7]) }
    }

    private static func parts(_ day: Int) -> DateComponents {
        utc.dateComponents([.year, .month, .day], from: utc.date(byAdding: .day, value: day, to: zero)!)
    }
    static func dayOfMonth(_ day: Int) -> Int { parts(day).day! }
    static func iso(_ day: Int) -> String { let p = parts(day); return String(format: "%04d-%02d-%02d", p.year!, p.month!, p.day!) }
    static func index(_ iso: String) -> Int? {
        let n = iso.split(separator: "-").compactMap { Int($0) }
        guard n.count == 3, iso.count == 10, let d = utc.date(from: DateComponents(year: n[0], month: n[1], day: n[2])) else { return nil }
        let i = utc.dateComponents([.day], from: zero, to: d).day!
        return Year.iso(i) == iso ? i : nil
    }
    /// Día según el calendario del teléfono: antes de 2027 es negativo.
    static func index(of date: Date, calendar: Calendar = .current) -> Int {
        var g = Calendar(identifier: .gregorian); g.timeZone = calendar.timeZone
        let p = g.dateComponents([.year, .month, .day], from: date)
        return utc.dateComponents([.day], from: zero, to: utc.date(from: p)!).day!
    }
    static func date(_ day: Int) -> Date {
        let g = Calendar(identifier: .gregorian), p = parts(day)
        return g.date(from: DateComponents(year: p.year, month: p.month, day: p.day, hour: 12))!
    }

    static func short(_ day: Int) -> String {
        let p = parts(day)
        return "\(p.day!) \(months[p.month! - 1].prefix(3))" + (p.year! == 2027 ? "" : " \(p.year!)")
    }
    static func long(_ day: Int) -> String { let p = parts(day); return "\(weekdays[weekday(day)]) \(p.day!) de \(months[p.month! - 1])" }
    static func span(_ a: Int, _ b: Int) -> String { a == b ? short(a) : "\(short(a)) a \(short(b))" }
    static func days(_ n: Int) -> String { n == 1 ? "1 día" : "\(n) días" }
}

// MARK: Números en formato español

enum Num {
    static func text(_ value: Double, decimals: Int = 2) -> String {
        let scale = pow(10, Double(decimals)), v = (abs(value) * scale).rounded() / scale
        let whole = String(format: "%.0f", v.rounded(.down))
        var grouped = ""
        for (i, c) in whole.reversed().enumerated() { if i > 0 && i % 3 == 0 { grouped.append(".") }; grouped.append(c) }
        var out = String(grouped.reversed())
        let rest = Int(((v - v.rounded(.down)) * scale).rounded())
        if rest > 0 {
            var d = String(rest); while d.count < decimals { d = "0" + d }; while d.hasSuffix("0") { d.removeLast() }
            out += "," + d
        }
        return (value < 0 && v > 0 ? "−" : "") + out
    }
    static func signed(_ v: Double) -> String { (v >= 0.005 ? "+" : "") + text(v) }

    /// Entiende «72,5», «1.500», «1.500,50» y «72.5».
    static func parse(_ raw: String) -> Double? {
        var t = raw.filter { !$0.isWhitespace }.replacingOccurrences(of: "−", with: "-")
        guard t.contains(where: \.isNumber), t.allSatisfy({ "0123456789.,-+".contains($0) }) else { return nil }
        if let c = t.lastIndex(of: ","), let p = t.lastIndex(of: ".") {
            t = c > p ? t.replacingOccurrences(of: ".", with: "").replacingOccurrences(of: ",", with: ".") : t.replacingOccurrences(of: ",", with: "")
        } else if t.contains(",") {
            t = t.replacingOccurrences(of: ",", with: ".")
        } else if t.contains(".") {
            let g = t.trimmingCharacters(in: CharacterSet(charactersIn: "+-")).split(separator: ".", omittingEmptySubsequences: false)
            if let head = g.first, (1...3).contains(head.count), !head.hasPrefix("0"), g.dropFirst().allSatisfy({ $0.count == 3 }) { t = t.replacingOccurrences(of: ".", with: "") }
        }
        guard let n = Double(t), n.isFinite, abs(n) < 1e12 else { return nil }
        return n
    }
    private static let singular = ["kilos": "kilo", "euros": "euro", "libros": "libro", "páginas": "página", "horas": "hora", "kilómetros": "kilómetro"]
    static func with(_ v: Double, _ unit: String) -> String { text(v) + " " + (abs(v) == 1 ? singular[unit.lowercased()] ?? unit : unit) }
}

// MARK: Copia de seguridad (mismo formato que el planificador web)

struct Backup: Codable {
    struct Picture: Codable { var type: String; var data: String }
    static let app = "planificador-2027"
    var app = Backup.app
    var state: Planner
    var images: [String: Picture] = [:]
}
