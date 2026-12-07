// CryptoKit'in ML-DSA-87 örneğini üretir: swift test-verileri/ml-dsa/uret.swift (macOS 26 ve sonrası)
//
// Apple'ın CryptoKit'i (iPhone'un yerel arka ucu, KARMA_MUHUR.md 3.14) bir anahtar üretir ve bir mesajı imzalar; çekirdeğin
// WebCrypto arka ucu (src/__tests__/core/dsa.test.ts) bu tohumdan aynı açık anahtarı çıkarmalı ve imzayı doğrulamalı.
// Ters yönü (WebCrypto'nun örneğini CryptoKit'in doğrulaması) ornekler.json ve apple/Tests/CodeyzerKasaTests/MlDsaTests.swift
// denetler. Yeniden çalıştırmak yeni anahtar üretir ve dosyayı baştan yazar.
import CryptoKit
import Foundation

func b64url(_ data: Data) -> String {
    data.base64EncodedString()
        .replacingOccurrences(of: "+", with: "-")
        .replacingOccurrences(of: "/", with: "_")
        .replacingOccurrences(of: "=", with: "")
}

guard #available(macOS 26.0, *) else {
    print("CryptoKit'in ML-DSA-87'i macOS 26 ister.")
    exit(1)
}
let key = try MLDSA87.PrivateKey()
let message = "Codeyzer Pass: CryptoKit'in imzası (ğüşıöç)"
let signature = try key.signature(for: Data(message.utf8))
guard key.publicKey.isValidSignature(signature, for: Data(message.utf8)) else { exit(1) }
let file: [String: Any] = [
    "description": [
        "CryptoKit'in (macOS 26 ve sonrası) ürettiği ML-DSA-87 anahtarı ve imzası. Üreteç: test-verileri/ml-dsa/uret.swift.",
        "seed: CryptoKit'in seedRepresentation'ı (32 bayt), WebCrypto'nun 'raw-seed' biçimiyle aynı; publicKey: 2592 bayt;",
        "signature: mesajın (UTF-8) imzası, 4627 bayt, bağlam boş.",
    ],
    "seed": b64url(key.seedRepresentation),
    "publicKey": b64url(key.publicKey.rawRepresentation),
    "message": message,
    "signature": b64url(signature),
]
let url = URL(fileURLWithPath: #filePath).deletingLastPathComponent().appendingPathComponent("cryptokit.json")
var data = try JSONSerialization.data(withJSONObject: file, options: [.prettyPrinted, .sortedKeys, .withoutEscapingSlashes])
data.append(Data("\n".utf8))
try data.write(to: url)
print("test-verileri/ml-dsa/cryptokit.json yazıldı")
