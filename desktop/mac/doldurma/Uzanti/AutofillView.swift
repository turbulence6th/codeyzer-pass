import CodeyzerKopru
import SwiftUI

/// Uygulamanın renkleri (src/ui/theme/tokens.ts); iPhone uzantısıyla aynı düzen.
enum Palette {
    static let ground = Color(hex: 0x0E1013)
    static let surface = Color(hex: 0x16191E)
    static let text = Color(hex: 0xECEEF2)
    static let muted = Color(hex: 0xA2A9B4)
    static let accent = Color(hex: 0x5EEAD4)
    static let primary = Color(hex: 0x0B7A75)
    static let warning = Color(hex: 0xFCD34D)
    static let avatars: [(bg: Color, fg: Color)] = [
        (Color(hex: 0x0F3330), Color(hex: 0x99F6E4)),
        (Color(hex: 0x3D1E1E), Color(hex: 0xFCA5A5)),
        (Color(hex: 0x16304A), Color(hex: 0x93C5FD)),
        (Color(hex: 0x14321F), Color(hex: 0x86EFAC)),
        (Color(hex: 0x3A2F12), Color(hex: 0xFCD34D)),
    ]

    /// Uygulamadaki RecordAvatar'ın aynısı: başlığa göre sabit renk tonu.
    static func avatar(for title: String) -> (bg: Color, fg: Color) {
        var hash: UInt32 = 0
        for scalar in title.lowercased(with: Locale(identifier: "tr")).unicodeScalars {
            hash = hash &* 31 &+ scalar.value
        }
        return avatars[Int(hash % UInt32(avatars.count))]
    }
}

struct AutofillView: View {
    @ObservedObject var model: AutofillModel
    @FocusState private var searching: Bool

    var body: some View {
        VStack(spacing: 0) {
            header
            if model.screen == .list { list } else { state }
        }
        .frame(minWidth: 380, idealWidth: 420, minHeight: 440, idealHeight: 520)
        .background(Palette.ground)
        .preferredColorScheme(.dark)
        // Sayfanın sitesine uymayan hesap (inceleme bulgusu H5): güvenli seçenek (Vazgeç) öndedir
        .alert(
            Loc.t("Bu hesap {site} için kayıtlı değil", ["site": model.siteName ?? ""]),
            isPresented: Binding(get: { model.confirming != nil }, set: { if !$0 { model.confirming = nil } }),
            presenting: model.confirming
        ) { account in
            Button(Loc.t("Vazgeç"), role: .cancel) { model.confirming = nil }
            Button(Loc.t("Yine de doldur"), role: .destructive) { model.chooseAnyway(account) }
        } message: { account in
            Text(model.mode == .code
                ? Loc.t("{name} başka bir sitenin hesabı. Bu sayfa o sitenin taklidi olabilir: doğrulama kodunu yalnız adresinden emin olduğun sayfaya yaz.", ["name": account.title])
                : Loc.t("{name} başka bir sitenin hesabı. Bu sayfa o sitenin taklidi olabilir: parolayı yalnız adresinden emin olduğun sayfaya yaz.", ["name": account.title]))
        }
    }

    private var header: some View {
        HStack(spacing: 8) {
            (Text("Codeyzer ").foregroundColor(Palette.text) + Text("Pass").foregroundColor(Palette.accent))
                .font(.system(size: 17, weight: .bold))
            if model.busy { ProgressView().controlSize(.small) }
            Spacer()
            Button(Loc.t("Vazgeç")) { model.cancel() }
                .buttonStyle(.plain)
                .foregroundColor(Palette.accent)
                .keyboardShortcut(.cancelAction)
        }
        .padding(.horizontal, 16)
        .padding(.top, 14)
        .padding(.bottom, 10)
    }

    private var list: some View {
        VStack(spacing: 0) {
            HStack(spacing: 8) {
                Image(systemName: "magnifyingglass").foregroundColor(Palette.muted)
                TextField(Loc.t("Tüm kasada ara"), text: $model.query)
                    .textFieldStyle(.plain)
                    .foregroundColor(Palette.text)
                    .focused($searching)
                    .onSubmit { if let account = model.enterChoice { model.choose(account) } }
            }
            .padding(.horizontal, 12)
            .frame(height: 34)
            .background(RoundedRectangle(cornerRadius: 10).fill(Palette.surface))
            .padding(.horizontal, 16)
            .padding(.bottom, 6)
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 2) {
                    ForEach(model.sections) { section in
                        Text(section.title)
                            .font(.system(size: 12, weight: .semibold))
                            .foregroundColor(Palette.muted)
                            .padding(.horizontal, 8)
                            .padding(.top, 10)
                            .padding(.bottom, 4)
                        if section.accounts.isEmpty {
                            Text(Loc.t("Sonuç yok.")).font(.system(size: 13)).foregroundColor(Palette.muted).padding(.horizontal, 8)
                        }
                        ForEach(section.accounts) { account in
                            AccountRow(account: account) { model.choose(account) }
                        }
                    }
                }
                .padding(.horizontal, 8)
                .padding(.bottom, 12)
            }
        }
        // Liste açılınca doğrudan yazılabilsin
        .onAppear { searching = true }
    }

    private struct StateContent {
        let symbol: String
        let tint: Color
        let title: String
        let detail: String?
        let button: (title: String, action: () -> Void)?
    }

    private var content: StateContent {
        switch model.screen {
        case .connecting, .list:
            return StateContent(symbol: "lock.open", tint: Palette.accent, title: Loc.t("Kasaya bağlanılıyor…"), detail: nil, button: nil)
        case .unlocking:
            return StateContent(symbol: "lock.open", tint: Palette.accent, title: Loc.t("Kasa açılıyor…"), detail: nil, button: nil)
        case let .locked(device):
            let detail = device.isEmpty ? Loc.t("Hesaplarını görmek için kilidi aç.") : Loc.t("{device} üzerindeki kasanın kilidini aç.", ["device": device])
            return StateContent(symbol: "lock.fill", tint: Palette.muted, title: Loc.t("Kasa kilitli"), detail: detail, button: (Loc.t("Kilidi aç"), model.unlock))
        case .notRunning:
            return StateContent(
                symbol: "macwindow", tint: Palette.muted, title: Loc.t("Codeyzer Pass açık değil"),
                detail: Loc.t("Parolalar Mac'teki Codeyzer Pass uygulamasından gelir."), button: (Loc.t("Codeyzer Pass'i aç"), model.openApp)
            )
        case let .info(symbol, title, detail):
            return StateContent(symbol: symbol, tint: Palette.muted, title: title, detail: detail, button: nil)
        case let .failed(message):
            return StateContent(symbol: "exclamationmark.triangle.fill", tint: Palette.warning, title: "Bir sorun oldu", detail: message, button: ("Tekrar dene", model.load))
        }
    }

    private var state: some View {
        let content = content
        return VStack(spacing: 10) {
            Spacer()
            Image(systemName: content.symbol).font(.system(size: 40)).foregroundColor(content.tint)
            Text(content.title)
                .font(.system(size: 17, weight: .semibold))
                .foregroundColor(Palette.text)
                .multilineTextAlignment(.center)
            if let detail = content.detail {
                Text(detail).font(.system(size: 13)).foregroundColor(Palette.muted).multilineTextAlignment(.center)
            }
            if let hint = model.hint {
                Text(hint).font(.system(size: 12)).foregroundColor(Palette.warning)
            }
            if let button = content.button {
                Button(action: button.action) {
                    Text(button.title)
                        .font(.system(size: 14, weight: .semibold))
                        .foregroundColor(.white)
                        .frame(minWidth: 180)
                        .padding(.vertical, 9)
                        .padding(.horizontal, 18)
                        .background(RoundedRectangle(cornerRadius: 10).fill(Palette.primary))
                }
                .buttonStyle(.plain)
                .keyboardShortcut(.defaultAction)
                .padding(.top, 8)
            }
            Spacer()
        }
        .padding(.horizontal, 32)
        .frame(maxWidth: .infinity)
    }
}

private struct AccountRow: View {
    let account: AutofillAccount
    let action: () -> Void
    @State private var hovering = false

    var body: some View {
        Button(action: action) {
            HStack(spacing: 10) {
                Avatar(title: account.title)
                VStack(alignment: .leading, spacing: 2) {
                    Text(account.title).font(.system(size: 14, weight: .semibold)).foregroundColor(Palette.text).lineLimit(1)
                    // Bağlı sitenin hesabında kaydın alan adı da (AutofillList.detail; CHROME_EKLENTISI.md 6.15)
                    Text(AutofillList.detail(account))
                        .font(.system(size: 12))
                        .foregroundColor(Palette.muted)
                        .lineLimit(1)
                }
                Spacer(minLength: 0)
            }
            .padding(.horizontal, 8)
            .padding(.vertical, 6)
            .background(RoundedRectangle(cornerRadius: 10).fill(hovering ? Palette.surface : Color.clear))
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .onHover { hovering = $0 }
    }
}

private struct Avatar: View {
    let title: String

    var body: some View {
        let tone = Palette.avatar(for: title)
        let initial = String(title.trimmingCharacters(in: .whitespaces).first ?? "?").uppercased(with: Locale(identifier: "tr"))
        Text(initial)
            .font(.system(size: 15, weight: .bold))
            .foregroundColor(tone.fg)
            .frame(width: 32, height: 32)
            .background(RoundedRectangle(cornerRadius: 8).fill(tone.bg))
    }
}

private extension Color {
    init(hex: UInt32) {
        self.init(red: Double(hex >> 16 & 0xFF) / 255, green: Double(hex >> 8 & 0xFF) / 255, blue: Double(hex & 0xFF) / 255)
    }
}
