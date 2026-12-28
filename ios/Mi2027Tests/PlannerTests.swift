import XCTest
@testable import Mi2027

final class PlannerTests: XCTestCase {
    private func weight() -> Planner { var p = Planner(); p.step = 4; p.name = "Bajar a mi peso"; p.start = 84.5; p.goal = 72.5; p.unit = "kilos"; return p }

    func testCalendar() {
        XCTAssertEqual(Year.length.reduce(0, +), 365)
        XCTAssertEqual(Year.long(0), "viernes 1 de enero")
        XCTAssertEqual(Year.long(364), "viernes 31 de diciembre")
        XCTAssertEqual(Year.index("2027-01-01"), 0)
        XCTAssertEqual(Year.index("2026-12-26"), -6)
        XCTAssertNil(Year.index("2027-02-30"))
        XCTAssertEqual(Year.iso(364), "2027-12-31")
        XCTAssertEqual(Year.weeks(0).first, [nil, nil, nil, nil, 0, 1, 2])
        XCTAssertEqual((0..<12).flatMap { Year.weeks($0) }.flatMap { $0 }.compactMap { $0 }, Array(0..<365))
        for d in 0..<365 { XCTAssertEqual(Year.index(Year.iso(d)), d); XCTAssertEqual(Year.index(of: Year.date(d)), d) }
    }

    func testEqualMonthlyTargets() {
        let p = weight()
        XCTAssertEqual((0..<12).map(p.target), [83.5, 82.5, 81.5, 80.5, 79.5, 78.5, 77.5, 76.5, 75.5, 74.5, 73.5, 72.5])
        for m in 0..<12 { XCTAssertEqual(p.planned(at: Double(Year.first[m] + Year.length[m])), p.target(m), accuracy: 1e-9) }
    }

    func testRocketMovesOnlyWithResults() {
        var p = weight()
        p.plans = [Plan(title: "Correr", start: 0, end: 30, goal: true, done: true)]
        p.routines = [Routine(title: "Gimnasio", goal: true, weekdays: [0, 2], done: [3, 5])]
        XCTAssertEqual(p.progress, 0)
        p.register(78.5, on: 40)
        XCTAssertEqual(p.progress, 0.5)
        p.register(90, on: 50); XCTAssertEqual(p.progress, 0)
        p.register(60, on: 60); XCTAssertEqual(p.progress, 1)
        p.register(81.5, on: 20); XCTAssertEqual(p.current, 60, "manda la fecha más reciente")
        XCTAssertTrue(p.register(78.5, on: 60)); XCTAssertEqual(p.entries.count, 4)
    }

    func testMoveAndStretchStayInsideTheYear() {
        let p = Plan(title: "Viaje", start: 10, end: 14)
        XCTAssertEqual([p.moved(by: 3).start, p.moved(by: 3).end], [13, 17])
        XCTAssertEqual([p.moved(by: 900).start, p.moved(by: 900).end], [360, 364])
        XCTAssertEqual(p.moved(by: -900).start, 0)
        XCTAssertEqual(p.withEnd(20).end, 20); XCTAssertEqual(p.withEnd(2).end, 10); XCTAssertEqual(p.withStart(99).start, 14)
    }

    func testRoutines() {
        var p = weight()
        p.routines = [Routine(title: "Correr", goal: true, weekdays: [0, 2, 4])]
        XCTAssertEqual(p.routines[0].dates.count, 157)
        XCTAssertEqual(p.goalDays(Year.range(0)), 13)
        XCTAssertEqual(p.routines[0].weekdaysText, "Cada lun, mié y vie")
        let item = p.items(on: 3)[0]
        p.toggle(item, on: 3); XCTAssertEqual(p.doneDays, 1); p.toggle(item, on: 3); XCTAssertEqual(p.doneDays, 0)
    }

    func testNumbers() {
        for (t, v) in [("72,5", 72.5), ("1.500", 1500), ("1.500,50", 1500.5), ("72.5", 72.5), ("1,500.25", 1500.25), ("-3", -3), ("0.125", 0.125)] { XCTAssertEqual(Num.parse(t), v, t) }
        for t in ["", "abc", "1-2", ","] { XCTAssertNil(Num.parse(t), t) }
        XCTAssertEqual([Num.text(12000), Num.text(84.5), Num.text(-1), Num.text(83.3333), Num.text(1.999), Num.text(0.05), Num.text(-0.001)], ["12.000", "84,5", "−1", "83,33", "2", "0,05", "0"])
        XCTAssertEqual(Num.with(1, "libros"), "1 libro")
    }

    func testOpensWebBackup() throws {
        let json = #"{"app":"planificador-2027","state":{"v":1,"step":4,"name":"Correr","start":0,"goal":1000,"unit":"km","since":"2026-12-26","plans":[{"id":"a","t":"Media","s":97,"e":101,"g":true,"d":false,"k":"hito"},{"id":"b","t":"Sin tipo","s":1,"e":2,"g":false},{"id":"c","t":"Roto"}],"weekly":[{"id":"w","t":"Salir","k":"tarea","g":true,"s":0,"e":364,"days":[0,2],"done":[3]}],"logs":[{"id":"1","day":"2027-01-31","n":70}],"board":[{"id":"n","k":"note","x":20,"y":30,"w":220,"h":140,"t":"Hola"}]},"images":{}}"#
        let b = try JSONDecoder().decode(Backup.self, from: Data(json.utf8))
        XCTAssertTrue(b.state.isReady); XCTAssertEqual(b.state.plans.map(\.id), ["a", "b"]); XCTAssertEqual(b.state.plans[1].kind, .tarea)
        XCTAssertEqual(b.state.routines[0].done, [3]); XCTAssertEqual(b.state.current, 70); XCTAssertEqual(b.state.board[0].text, "Hola")
        XCTAssertEqual(try JSONDecoder().decode(Planner.self, from: JSONEncoder().encode(b.state)), b.state)
    }
}
