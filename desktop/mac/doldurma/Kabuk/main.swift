// Sadece imza için: Xcode bu kabukla ana uygulamanın (com.codeyzer.pass) Developer ID profilini alır ve uzantıyı
// imzalar. Kabuk dağıtılmaz; profil Electron uygulamasına, uzantı onun Contents/PlugIns klasörüne konur (desktop/derleme/build.mjs).
import AppKit

NSApplication.shared.run()
