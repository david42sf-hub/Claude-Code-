import SwiftUI
import UIKit

// Un único color de acento, reservado al propósito. Todo lo demás va en gris.
enum Theme {
    static let bg = pair(0x0D0B0C, 0xEFEDEA), panel = pair(0x171514, 0xFFFFFF), panel2 = pair(0x211E1D, 0xF4F2EF)
    static let ink = pair(0xF4F0ED, 0x1A1716), soft = pair(0xA39D98, 0x69625D), line = pair(0x302C2A, 0xDFDAD5)
    static let cell = pair(0x1F1C1B, 0xF1EEEB), weekend = pair(0x110F0F, 0xE2DEDA), number = pair(0xA39D98, 0x5D5651)
    static let bar = pair(0x5D5753, 0xB5AEA8), barInk = pair(0xFFFFFF, 0x1A1716), select = pair(0x8B8580, 0x8B8580)
    static let accent = pair(0x34EDB2, 0x22D89E), accentInk = pair(0x06241A, 0x06241A)
    static let accentText = pair(0x34EDB2, 0x08775A), tint = pair(0x17382E, 0xCDF5E6)
    static let moon = pair(0xE6E2DF, 0xD9D4CF), crater = pair(0xB9B3AE, 0xB9B3AE)

    private static func pair(_ dark: UInt32, _ light: UInt32) -> Color {
        Color(uiColor: UIColor { $0.userInterfaceStyle == .light ? rgb(light) : rgb(dark) })
    }
    private static func rgb(_ v: UInt32) -> UIColor {
        UIColor(red: CGFloat(v >> 16 & 255) / 255, green: CGFloat(v >> 8 & 255) / 255, blue: CGFloat(v & 255) / 255, alpha: 1)
    }
}

struct Card: ViewModifier {
    var padding: CGFloat = 16
    func body(content: Content) -> some View {
        content.padding(padding).frame(maxWidth: .infinity, alignment: .leading)
            .background(Theme.panel, in: .rect(cornerRadius: 22))
            .overlay(RoundedRectangle(cornerRadius: 22).strokeBorder(Theme.line))
    }
}
extension View { func card(_ padding: CGFloat = 16) -> some View { modifier(Card(padding: padding)) } }

struct RoundIcon: View {
    var name: String
    var strong = false
    var body: some View {
        Image(systemName: name).font(.system(size: 16, weight: .semibold))
            .foregroundStyle(strong ? Theme.bg : Theme.ink).frame(width: 44, height: 44)
            .background(strong ? Theme.ink : Theme.panel, in: .circle)
            .overlay(Circle().strokeBorder(strong ? .clear : Theme.line)).contentShape(.circle)
    }
}

/// El triángulo que marca lo que es trabajo del propósito.
struct GoalMark: View {
    var size: CGFloat = 10
    var body: some View { Image(systemName: "triangle.fill").font(.system(size: size)).foregroundStyle(Theme.accentText) }
}

struct CheckCircle: View {
    var on: Bool
    var goal: Bool
    var body: some View {
        ZStack {
            Circle().fill(on ? (goal ? Theme.accent : Theme.select) : .clear)
            Circle().strokeBorder(goal ? Theme.accentText : Theme.select, lineWidth: 2)
            if on { Image(systemName: "checkmark").font(.system(size: 11, weight: .bold)).foregroundStyle(goal ? Theme.accentInk : Theme.bg) }
        }
        .frame(width: 24, height: 24)
    }
}

struct Chip<Label: View>: View {
    var on = false
    @ViewBuilder var label: Label
    var body: some View {
        HStack(spacing: 6) { label }.font(.subheadline.weight(.medium)).lineLimit(1)
            .foregroundStyle(on ? Theme.bg : Theme.ink).padding(.horizontal, 13).frame(minHeight: 38)
            .background(on ? Theme.ink : .clear, in: .capsule).overlay(Capsule().strokeBorder(on ? .clear : Theme.line)).contentShape(.capsule)
    }
}

struct BigButton: ButtonStyle {
    var goal = false
    func makeBody(configuration: Configuration) -> some View {
        configuration.label.font(.headline).frame(minHeight: 50).padding(.horizontal, 22)
            .foregroundStyle(goal ? Theme.accentInk : Theme.ink)
            .background(goal ? Theme.accent : Theme.panel2, in: .capsule)
            .overlay(Capsule().strokeBorder(goal ? .clear : Theme.line)).contentShape(.capsule)
            .opacity(configuration.isPressed ? 0.75 : 1)
    }
}
