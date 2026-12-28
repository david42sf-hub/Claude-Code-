import PhotosUI
import SwiftUI

struct BoardView: View {
    @Environment(Store.self) private var store
    @State private var selected: String?
    @State private var editing: String?
    @State private var photos: [PhotosPickerItem] = []
    @State private var corner = CGPoint.zero          // parte del tablero que se está viendo

    var body: some View {
        let items = store.planner.board
        VStack(spacing: 0) {
            HStack(spacing: 8) {
                Button { addNote(at: nil) } label: { Chip { Image(systemName: "note.text"); Text("Añadir nota") } }
                PhotosPicker(selection: $photos, maxSelectionCount: 10, matching: .images) { Chip { Image(systemName: "photo"); Text("Añadir imagen") } }
                Spacer()
            }
            .padding(12)
            Divider().overlay(Theme.line)
            GeometryReader { geo in
                ScrollView([.horizontal, .vertical]) {
                    ZStack(alignment: .topLeading) {
                        Color.clear.contentShape(.rect)
                            .onTapGesture(count: 2) { addNote(at: $0) }
                            .onTapGesture { selected = nil; editing = nil }
                        ForEach(items) { item in
                            BoardCard(item: item, selected: $selected, editing: $editing).offset(x: item.x, y: item.y)
                        }
                    }
                    .frame(width: extent(items.map { $0.x + $0.w }, geo.size.width), height: extent(items.map { $0.y + $0.h }, geo.size.height), alignment: .topLeading)
                    .background(GeometryReader { g in Color.clear.preference(key: Corner.self, value: g.frame(in: .named("tablero")).origin) })
                }
                .coordinateSpace(name: "tablero").scrollIndicators(.hidden).scrollBounceBehavior(.basedOnSize, axes: [.horizontal, .vertical])
                .onPreferenceChange(Corner.self) { corner = CGPoint(x: -$0.x, y: -$0.y) }
                .overlay { if items.isEmpty { Text("Añade imágenes o toca dos veces para escribir una nota.").multilineTextAlignment(.center).foregroundStyle(Theme.soft).padding(40).allowsHitTesting(false) } }
                .dropDestination(for: Data.self) { drops, p in add(drops, at: CGPoint(x: p.x + corner.x, y: p.y + corner.y)) }
            }
        }
        .background(Theme.panel).clipShape(.rect(cornerRadius: 22)).overlay(RoundedRectangle(cornerRadius: 22).strokeBorder(Theme.line))
        .padding(.horizontal, 10).padding(.bottom, 10)
        .onChange(of: photos) { _, picked in
            guard !picked.isEmpty else { return }
            photos = []
            Task {
                var data: [Data] = []
                for p in picked { if let d = try? await p.loadTransferable(type: Data.self) { data.append(d) } }
                if !add(data, at: nil) || data.count < picked.count { store.problem = "Alguna imagen no se ha podido abrir o guardar." }
            }
        }
    }
    private struct Corner: PreferenceKey { static let defaultValue = CGPoint.zero; static func reduce(value: inout CGPoint, nextValue: () -> CGPoint) { value = nextValue() } }

    /// El tablero mide lo que la pantalla y crece si algo se acerca al borde.
    private func extent(_ edges: [Double], _ screen: CGFloat) -> CGFloat { let m = CGFloat(edges.max() ?? 0); return m + 24 > screen ? m + 160 : screen }
    private func spot(_ i: Int) -> CGPoint { let n = CGFloat((store.planner.board.count + i) % 6) * 24; return CGPoint(x: corner.x + 24 + n, y: corner.y + 24 + n * 2) }

    private func addNote(at p: CGPoint?) {
        let o = p.map { CGPoint(x: max(0, $0.x - 20), y: max(0, $0.y - 20)) } ?? spot(0)
        let note = BoardItem(type: "note", x: o.x, y: o.y, w: 200, h: 120)
        store.commit { $0.board.append(note) }
        selected = note.id; editing = note.id
    }
    @discardableResult private func add(_ data: [Data], at p: CGPoint?) -> Bool {
        var made: [BoardItem] = []
        for (i, d) in data.enumerated() {
            guard let pic = store.addImage(d) else { continue }
            let k = min(1, 220 / max(pic.size.width, pic.size.height)), w = max(60, pic.size.width * k), h = max(60, pic.size.height * k), s = spot(i)
            let o = p.map { CGPoint(x: max(0, $0.x - w / 2 + CGFloat(i) * 24), y: max(0, $0.y - h / 2 + CGFloat(i) * 24)) } ?? s
            made.append(BoardItem(type: "img", x: o.x, y: o.y, w: w, h: h, text: "imagen", image: pic.id))
        }
        if !made.isEmpty { store.commit { $0.board += made } }
        return made.count == data.count && !made.isEmpty
    }
}

private struct BoardCard: View {
    @Environment(Store.self) private var store
    var item: BoardItem
    @Binding var selected: String?
    @Binding var editing: String?
    @State private var shift = CGSize.zero
    @State private var grow = CGSize.zero
    @State private var text = ""
    @FocusState private var typing: Bool

    private var isEditing: Bool { editing == item.id }
    private var size: CGSize {
        if item.isNote { return CGSize(width: max(110, item.w + grow.width), height: max(60, item.h + grow.height)) }
        let k = max(60 / min(item.w, item.h), (item.w + grow.width) / item.w, (item.h + grow.height) / item.h)
        return CGSize(width: item.w * k, height: item.h * k)
    }

    var body: some View {
        content.frame(width: size.width, height: size.height)
            .clipShape(.rect(cornerRadius: 14)).shadow(color: .black.opacity(shift == .zero ? 0.25 : 0.5), radius: shift == .zero ? 8 : 18, y: 4)
            .overlay { if selected == item.id { RoundedRectangle(cornerRadius: 14).strokeBorder(Theme.ink, lineWidth: 2) } }
            .contentShape(.rect)
            .onTapGesture { if item.isNote && selected == item.id { editing = item.id } else { selected = item.id; if !isEditing { editing = nil } } }
            .gesture(DragGesture(minimumDistance: 6, coordinateSpace: .global).onChanged { selected = item.id; shift = $0.translation }.onEnded { _ in place() }, including: isEditing ? .subviews : .all)
            .overlay(alignment: .topTrailing) { if selected == item.id { control("xmark", "Quitar") {}.onTapGesture(perform: remove).offset(x: 14, y: -14) } }
            .overlay(alignment: .bottomTrailing) {
                if selected == item.id {
                    control("arrow.up.left.and.arrow.down.right", "Cambiar tamaño") {}.offset(x: 14, y: 14)
                        .highPriorityGesture(DragGesture(minimumDistance: 2, coordinateSpace: .global).onChanged { grow = $0.translation }.onEnded { _ in place() })
                }
            }
            .offset(x: max(-item.x, shift.width), y: max(-item.y, shift.height))
            .zIndex(selected == item.id ? 1 : 0)
            .accessibilityElement(children: .contain).accessibilityLabel(item.isNote ? "Nota: \(item.text)" : "Imagen").accessibilityIdentifier(item.isNote ? "nota" : "imagen")
            .accessibilityAction(named: "Quitar", remove)
            .onChange(of: editing, initial: true) { old, new in
                if new == item.id { text = item.text; typing = true } else if old == item.id { typing = false; finish() }
            }
            .onDisappear { if isEditing { finish(); editing = nil } }
    }

    @ViewBuilder private var content: some View {
        if item.isNote {
            Group {
                if isEditing { TextEditor(text: $text).focused($typing).scrollContentBackground(.hidden).padding(8).accessibilityIdentifier("textoNota") }
                else { Text(item.text.isEmpty ? "Nota vacía" : item.text).foregroundStyle(item.text.isEmpty ? Theme.soft : Theme.ink).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading).padding(14) }
            }
            .background(Theme.panel2)
        } else if let i = item.image.flatMap(store.image) { Image(uiImage: i).resizable().scaledToFill() } else { Theme.panel2.overlay { Text("No se encuentra la imagen").font(.footnote).foregroundStyle(Theme.soft).padding(8) } }
    }
    private func control(_ icon: String, _ label: String, _ action: @escaping () -> Void) -> some View {
        Image(systemName: icon).font(.system(size: 12, weight: .bold)).foregroundStyle(Theme.bg).frame(width: 30, height: 30).background(Theme.ink, in: .circle).padding(7).contentShape(.rect)
            .accessibilityElement().accessibilityLabel(label).accessibilityAddTraits(.isButton)
    }

    private func place() {
        var moved = item
        moved.x = max(0, item.x + shift.width); moved.y = max(0, item.y + shift.height); moved.w = size.width; moved.h = size.height
        shift = .zero; grow = .zero
        store.commit { s in s.board.removeAll { $0.id == moved.id }; s.board.append(moved) }
    }
    /// Al terminar de escribir se guarda; una nota que se queda vacía desaparece.
    private func finish() {
        let t = String(text.prefix(5000)), id = item.id
        guard store.planner.board.contains(where: { $0.id == id }) else { return }
        if t.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { store.commit(item.text.isEmpty ? nil : "Nota vacía quitada") { $0.board.removeAll { $0.id == id } } }
        else { store.commit { s in if let i = s.board.firstIndex(where: { $0.id == id }) { s.board[i].text = t } } }
    }
    private func remove() { let id = item.id; editing = nil; selected = nil; store.commit(item.isNote ? "Nota quitada" : "Imagen quitada") { $0.board.removeAll { $0.id == id } } }
}
