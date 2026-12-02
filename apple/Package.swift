// swift-tools-version: 5.9
// Codeyzer Pass'in Apple platformlarındaki ortak Swift kodu.
// - CodeyzerAg: cihazlar arası ağ (Bonjour + TCP, masaüstünün protokolüyle aynı); iOS uygulaması ve Mac yardımcısı kullanır.
// - CodeyzerKasa: kasa kayıtlarının çözülmesi (src/core/crypto/LocalCipher.ts ile birebir); iOS otomatik doldurma uzantısı kullanır.
// - CodeyzerBulut: iCloud posta kutusu (CloudKit): mühürlü mektuplar kullanıcının özel iCloud alanından taşınır.
// - CodeyzerKopru: Mac uygulamasının yerel soketine istek (masaüstünün çerçevesiyle); Mac otomatik doldurma uzantısı kullanır.
// - CodeyzerDil: yerel arayüzlerin dili (Loc.t, İngilizce katalog; AGENTS.md 16). CodeyzerKasa ve CodeyzerKopru onu yeniden
//   dışa açar (@_exported): uzantılar zaten bağlı oldukları modülle Loc'u görür, Xcode projelerine yeni ürün eklenmez.
// - codeyzer-pass-host: Mac uygulamasının Chrome köprüsü (pakette adı Codeyzer Pass Bridge). Ağ yardımcısı (CodeyzerAg + CodeyzerBulut) iCloud yetkisi için
//   kendi imza profili olan bir uygulama paketidir ve Xcode ile derlenir: desktop/mac/ag.
import PackageDescription

let package = Package(
    name: "CodeyzerNative",
    platforms: [.iOS(.v17), .macOS(.v13)],
    products: [
        .library(name: "CodeyzerAg", targets: ["CodeyzerAg"]),
        .library(name: "CodeyzerKasa", targets: ["CodeyzerKasa"]),
        .library(name: "CodeyzerBulut", targets: ["CodeyzerBulut"]),
        .library(name: "CodeyzerKopru", targets: ["CodeyzerKopru"]),
        .library(name: "CodeyzerDil", targets: ["CodeyzerDil"]),
        .executable(name: "codeyzer-pass-host", targets: ["codeyzer-pass-host"]),
    ],
    targets: [
        .target(name: "CodeyzerAg"),
        .target(name: "CodeyzerDil"),
        .target(name: "CodeyzerKasa", dependencies: ["CodeyzerDil"]),
        .target(name: "CodeyzerBulut"),
        .target(name: "CodeyzerKopru", dependencies: ["CodeyzerDil"]),
        .executableTarget(name: "codeyzer-pass-host"),
        .testTarget(name: "CodeyzerAgTests", dependencies: ["CodeyzerAg"]),
        .testTarget(name: "CodeyzerKasaTests", dependencies: ["CodeyzerKasa"]),
        .testTarget(name: "CodeyzerBulutTests", dependencies: ["CodeyzerBulut"]),
        .testTarget(name: "CodeyzerKopruTests", dependencies: ["CodeyzerKopru"]),
        .testTarget(name: "CodeyzerDilTests", dependencies: ["CodeyzerDil"]),
    ]
)
