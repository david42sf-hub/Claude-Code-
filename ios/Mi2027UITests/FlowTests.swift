import XCTest

/// Recorre la app como lo haría una persona y guarda una foto de cada pantalla.
final class FlowTests: XCTestCase {
    private var app: XCUIApplication!
    override func setUp() { continueAfterFailure = false }

    private func launch(_ day: String, _ extra: [String] = []) {
        app = XCUIApplication()
        app.launchArguments = ["-pruebas", "-hoy", day] + extra
        app.launch()
    }
    private func photo(_ name: String) {
        let a = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        a.name = name; a.lifetime = .keepAlways
        add(a)
    }
    private func see(_ e: XCUIElement, _ why: String = "", line: UInt = #line) { XCTAssertTrue(e.waitForExistence(timeout: 8), "no aparece \(e) \(why)", line: line) }
    private var calendar: XCUIElement { app.descendants(matching: .any)["calendario"].firstMatch }
    private var rocket: XCUIElement { app.descendants(matching: .any)["cohete"].firstMatch }
    private func answer(_ t: String) {
        let f = app.textFields["respuesta"]
        see(f); f.tap(); f.typeText(t); app.buttons["siguiente"].tap()
    }
    private func title(_ t: String) { let f = app.textFields["nombre"]; see(f); f.tap(); f.typeText(t) }

    func testQuestionsAndPersistence() {
        launch("2026-12-28")
        see(app.staticTexts["¿Cuál es tu único propósito para 2027?"]); photo("01-pregunta")
        answer("Correr 1.000 km"); answer("0")
        see(app.staticTexts["¿A qué número quieres llegar el 31 de diciembre de 2027?"])
        app.terminate()
        launch("2026-12-28", ["-conservar"])
        see(app.staticTexts["¿A qué número quieres llegar el 31 de diciembre de 2027?"], "tras cerrar la app")
        answer("1000"); answer("km")
        see(app.staticTexts["Faltan 4 días"]); photo("02-cuenta-atras")
        app.terminate()
        launch("2026-12-28", ["-conservar"])
        see(app.staticTexts["Correr 1.000 km"], "tras cerrar la app")
    }

    func testRocketMovesOnlyWithResults() {
        launch("2027-04-05", ["-ejemplo"])
        see(rocket); XCTAssertEqual(rocket.value as? String, "Cohete al 26 por ciento"); sleep(1); photo("03-ano")
        let check = app.buttons["Hecho hoy: Salir a correr"]
        see(check); check.tap()
        XCTAssertEqual(rocket.value as? String, "Cohete al 26 por ciento", "una tarea hecha no mueve el cohete")
        app.buttons["Objetivo"].tap()
        let f = app.textFields["resultado"]
        see(f); photo("04-objetivo")
        f.tap(); f.typeText("400\n"); see(app.staticTexts["Registrado. El cohete ya está al 40 %"]); photo("05-registrado")
        app.buttons["Año"].tap(); sleep(2)
        XCTAssertEqual(rocket.value as? String, "Cohete al 40 por ciento")
        app.buttons["Deshacer"].firstMatch.tap(); sleep(2)
        XCTAssertEqual(rocket.value as? String, "Cohete al 26 por ciento")
    }

    func testDragOnTheMonth() {
        launch("2027-01-05", ["-ejemplo"])
        app.buttons["Mes"].tap(); see(calendar)
        XCTAssertEqual(app.staticTexts["objetivoMes"].label, "83,33"); photo("06-mes")
        app.swipeUp(velocity: .slow); app.swipeDown(velocity: .slow)
        // La segunda semana de enero, de lunes a jueves.
        let w = calendar.frame.width / 7
        func at(_ column: CGFloat, _ y: CGFloat) -> XCUICoordinate { calendar.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: w * (column + 0.5), dy: y)) }
        at(1, 72).press(forDuration: 0.05, thenDragTo: at(3, 72), withVelocity: .slow, thenHoldForDuration: 0.1)
        title("Viaje a Lisboa"); photo("07-nuevo-plan"); app.buttons["Guardar"].tap()
        see(app.staticTexts["5 ene a 7 ene"])
        // Moverlo un día y después alargarlo dos.
        let bar: CGFloat = 60 + 26 + 9
        at(2, bar).press(forDuration: 0.05, thenDragTo: at(3, bar), withVelocity: .slow, thenHoldForDuration: 0.1)
        see(app.staticTexts["6 ene a 8 ene"], "tras mover"); photo("08-movido")
        let edge = calendar.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: w * 5 - 6, dy: bar))
        edge.press(forDuration: 0.05, thenDragTo: at(6, bar), withVelocity: .slow, thenHoldForDuration: 0.1)
        see(app.staticTexts["6 ene a 10 ene"], "tras alargar")
        app.buttons["Deshacer"].firstMatch.tap(); see(app.staticTexts["6 ene a 8 ene"], "tras deshacer")
    }

    func testDragOnTheYear() {
        launch("2027-01-05", ["-ejemplo"])
        see(calendar); app.swipeUp(); sleep(1); photo("09-cuadricula")
        app.buttons["Línea de tiempo"].tap(); sleep(1); photo("10-linea")
        // Fila de septiembre (la novena), del día 6 al 12.
        let w = (calendar.frame.width - 32) / 31, y: CGFloat = 16 + 36 * 8 + 18
        func at(_ d: Int) -> XCUICoordinate { calendar.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: 32 + w * (CGFloat(d) - 0.5), dy: y)) }
        at(6).press(forDuration: 0.05, thenDragTo: at(12), withVelocity: .slow, thenHoldForDuration: 0.1)
        title("Curso"); app.buttons["Guardar"].tap()
        app.swipeDown(); see(app.staticTexts["resumen"])
        XCTAssertTrue(app.staticTexts["resumen"].label.hasPrefix("6 planes"), app.staticTexts["resumen"].label)
    }

    func testMoveAndResizeOnTheBoard() {
        launch("2027-01-05", ["-ejemplo"])
        app.buttons["Tablero"].tap()
        let note = app.staticTexts["Zapatillas nuevas antes de marzo"]
        see(note)
        let before = note.frame, grab = note.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
        grab.press(forDuration: 0.05, thenDragTo: grab.withOffset(CGVector(dx: 60, dy: 180)), withVelocity: .slow, thenHoldForDuration: 0.1)
        sleep(1)
        let moved = note.frame
        XCTAssertEqual(moved.minX - before.minX, 60, accuracy: 12); XCTAssertEqual(moved.minY - before.minY, 180, accuracy: 12)
        let handle = app.buttons["Cambiar tamaño"]
        see(handle)
        let h = handle.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
        h.press(forDuration: 0.05, thenDragTo: h.withOffset(CGVector(dx: 50, dy: 70)), withVelocity: .slow, thenHoldForDuration: 0.1)
        sleep(1); XCTAssertGreaterThan(note.frame.height, moved.height + 40); photo("15-tablero-movido")
        app.buttons["Quitar"].tap(); XCTAssertTrue(note.waitForNonExistence(timeout: 5))
        app.buttons["Deshacer"].firstMatch.tap(); see(note, "tras deshacer")
    }

    func testBoardAndLightMode() {
        launch("2027-01-05", ["-ejemplo"])
        app.buttons["Tablero"].tap(); app.buttons["Añadir nota"].tap()
        let t = app.textViews["textoNota"]
        see(t); t.typeText("Reservar hotel"); photo("11-tablero")
        app.buttons["Mes"].tap(); app.buttons["Tablero"].tap()
        see(app.staticTexts["Reservar hotel"], "la nota se guarda al salir")
        app.buttons["Más opciones"].tap(); see(app.buttons["Modo claro"]); photo("12-menu"); app.buttons["Modo claro"].tap()
        app.buttons["Año"].tap(); sleep(1); photo("13-claro")
        app.buttons["Objetivo"].tap(); app.swipeUp(); sleep(1); photo("14-grafica-claro")
    }
}
