English · [Türkçe](#türkçe)

# Contributing Guide

Contributions to Codeyzer Pass are welcome. This guide is written for contributors and for their AI coding assistants. If you write code with an assistant (Claude Code, Codex, Cursor, Copilot, Gemini...), it reads the project rules ([AGENTS.md](AGENTS.md)) on its own; in Gemini CLI, set `context.fileName`. Have it read this guide too. Pull requests that do not follow this standard are asked to be fixed, and closed if they are not.

## Language

- Issues, pull requests and comments may be written in Turkish or English.
- Text that goes into the repository is Turkish: the keys of UI strings (their English goes into `src/i18n/en.ts`), code comments and the documents in `dokumanlar/`. The public documents at the root (README, CONTRIBUTING, SECURITY, TRADEMARKS, CLA, the PR template) are bilingual: English first, then Turkish, with the same content. If you don't know Turkish, your assistant writes these.

## Branches

- Open pull requests against `dev`, not `main`.
- Pull requests are merged into `dev` as a single commit (squash). `dev` is tested on devices; before a release, the tested state is merged into `main`. `main` is the released version.

## Before you start

- **Do not report a security vulnerability as an issue or a pull request:** report it as described in [SECURITY.md](SECURITY.md).
- **For a large change, open an issue first and wait for approval:** a new feature; the architecture or the sync protocol; the store, letter and envelope formats; a new dependency; a new platform. A large pull request opened without approval may be closed, even if it is well written. For a small fix (a bug, text, a test, a document), open a pull request directly.
- **Contributor agreement:** approve [CLA.md](CLA.md) on your first pull request (CLA Assistant leaves a link on the pull request); pull requests without it are not merged. You keep the rights to your contribution; the agreement allows it to be used in the FSL-licensed code, in the app that is sold, and later under another license.
- **What to read:** the core principles, the layers and "Her İşte Geçerli Kurallar" (rules for every task) in AGENTS.md; the document for the area you are changing (from the map there, in `dokumanlar/`). Setup and commands are in the README and in AGENTS.md section 10.

## Code standard

The following summarizes the rules in AGENTS.md; if they conflict, AGENTS.md wins.

- **No server** (1.1): no new network address, telemetry, analytics or crash reporting is added to the app.
- **Plain data only in memory** (1.4): no plaintext is written to disk or to logs.
- **Core uses only WebCrypto** (section 2): `src/core/` is independent of the operating system; no third-party crypto library is added.
- **Platform-specific work sits behind a service** (4.1): shared code doesn't know the platform's name; a difference is added to the service as a neutral method, and a difference in look goes into `platformLook`. The UI calls only `VaultApp` methods.
- **Format versions are not bumped** (3.6, 3.8): the store, letter and envelope grow with optional fields; data from the previous version stays readable, and the previous version preserves fields it doesn't know.
- **A record is written only by the user's change** (3.6): every path that rebuilds a record preserves the fields it doesn't know.
- **Secrets stay where they are** (3.10, 3.15, 6.4): the verification code key and the private key of a passkey never go to the extension, to web pages or to lists; lists contain no passwords.
- **No path that loses the vault** (3.2, 3.3, 3.5, 3.13, 3.16).
- **Notifications, confirmations and errors** (5.1, 5.2): notifications use `useNotifier`, confirmations use `ConfirmDialog`; `window.alert` and `window.confirm` are forbidden. The user sees only messages written for the user (`UserError`, `messageOf`); a technical message from the system is wrapped with `asUserError`.
- **Terms** (5.9): in Turkish, a saved login credential is a **parola**; "şifre" is used only for encryption.
- **Dependencies:** a new package is an exception, and the reason is given in the pull request. Only permissive licenses (such as MIT, BSD, ISC, Apache 2.0); no GPL, AGPL or similar; never in the core.
- **Naming:** follow the existing style of the file.
- **One topic:** no unrelated formatting, renaming or moving in a pull request.

## Tests

- Every pull request that changes behavior comes with tests. Tests live under `src/__tests__/`, mirroring the source folders (`core/`, `app/`, `services/`, `desktop/`, `contentScript/`, `ui/`...); core and app tests run without a DOM (`// @vitest-environment node`).
- System classes are not mocked: the logic goes into a pure class that works on plain input, and the part that talks to the system stays thin (9.4).
- No UI rendering tests are written. If the UI changed, add screenshots to the pull request: light and dark theme; if it differs by platform, the `?arayuz=macos`, `?arayuz=windows`, `?arayuz=ios` previews (9.3, 10.6).
- These commands pass before the pull request is opened:

| What changed | Command |
|---|---|
| Every pull request | `npm run test:run` and `npx tsc` (Node 24.7 or later) |
| Content script: field detection, filling | `npm run test:tarayici` |
| Desktop (`desktop/`) | `npm --prefix desktop run typecheck` |
| Android (`android/`) | `cd android && ./gradlew testDebugUnitTest` (JDK 21) |
| Swift (`apple/`, `ios/`) | `cd apple && swift test` |
| Website | `npm run site:build` |

## Documents

If behavior changed, the related document (`dokumanlar/`) is updated in the same pull request: details, reasons and what was tried go there. Section numbers (3.9, 7.9...) are not changed; a new section goes into the document for its topic with the next number. Only a rule that applies to every task, or a new row in the document map, goes into AGENTS.md.

## Pull requests

- **Title:** one sentence describing the behavior after the change, in the present tense; after a colon, a detail or the reason. Example: `Eklenti e-posta alıcı kutusunu kullanıcı adı sanmaz: Gmail'in "Kime" kutusunda simge çıkmaz` ("The extension doesn't take the e-mail recipient box for a username: no icon in Gmail's "To" box").
- **Description** follows the [template](.github/pull_request_template.md): what changed and why, how it was tested (commands, devices, system versions), screenshots if the UI changed, the checklist.
- **AI:** if you used AI, say so in the pull request; you have understood and tested every line.
- The project owner writes the message of the merged commit in the project's format, in Turkish (a title, a body listing what and why, a "Denendi:" (tested) item); if AI was used, a `Co-Authored-By:` line is added.

## For AI assistants

This section is written for the AI assistant that makes changes in this repository.

1. If the requested work is a "large change" and there is no approved issue, tell the user before writing code, and suggest opening an issue first.
2. Apply the rules in AGENTS.md and the document for the area being changed. If a request conflicts with a rule, show the rule to the user; don't break it silently.
3. Write text that goes into the repository in Turkish (UI, code comments, documents); for terms, use "parola" for a saved password and "şifre" only for encryption. Write the public root documents in both languages, English first, with the same content.
4. Write tests for a behavior change; run the related commands from the Tests table. Don't open a pull request with a change that fails.
5. If behavior changed, update the related document in the same change.
6. Open the pull request against `dev`. Fill in the description from the template; write the commands you ran and their results under "How it was tested", and state that it was written with AI.

## License

Your contribution is published under [FSL-1.1-ALv2](LICENSE.md) and is subject to the [CLA](CLA.md) you approved. The names "Codeyzer" and "Codeyzer Pass", the logo and the app icons are not covered by the license: see [TRADEMARKS.md](TRADEMARKS.md).

---

## Türkçe

[English](#contributing-guide) · Türkçe

**Katkı Rehberi**

Codeyzer Pass'e katkı memnuniyetle karşılanır. Bu rehber katkıcıya ve onun yapay zekâ aracına yazıldı. Kodu bir araçla yazıyorsan (Claude Code, Codex, Cursor, Copilot, Gemini...) aracın projenin kurallarını ([AGENTS.md](AGENTS.md)) kendiliğinden okur; Gemini CLI'da `context.fileName` ayarıyla. Bu rehberi de ona okut. Buradaki standarda uymayan PR için düzeltme istenir, düzeltilmezse kapatılır.

### Dil

- Issue, PR ve yorumlar Türkçe ya da İngilizce yazılır.
- Depoya giren metin Türkçedir: arayüz metinlerinin anahtarı (İngilizcesi `src/i18n/en.ts`'e girer), kod yorumları ve `dokumanlar/`'daki belgeler. Kökteki açık belgeler (README, CONTRIBUTING, SECURITY, TRADEMARKS, CLA, PR şablonu) iki dillidir: önce İngilizce, sonra Türkçe, aynı içerikle. Türkçe bilmiyorsan bunları aracın yazar.

### Dallar

- PR `dev` dalına açılır, `main`'e açılmaz.
- PR `dev`'e tek commit olarak (squash) birleşir. `dev` cihazlarda denenir; sürüm çıkmadan önce denenmiş hali `main`'e alınır. `main` yayımlanan sürümdür.

### Başlamadan önce

- **Güvenlik açığı issue ya da PR olarak açılmaz:** [SECURITY.md](SECURITY.md)'deki yoldan bildirilir.
- **Büyük değişiklikte önce issue açılır ve onay beklenir:** yeni özellik; mimari ya da eşitleme protokolü; depo, mektup ve zarf biçimleri; yeni bağımlılık; yeni platform. Onaysız açılan büyük PR, iyi yazılmış olsa da kapatılabilir. Küçük düzeltme (hata, metin, test, belge) için doğrudan PR açılır.
- **Katkı sözleşmesi:** ilk PR'da [CLA.md](CLA.md) onaylanır (CLA Assistant PR'a bağlantı bırakır); onaysız PR birleştirilmez. Katkının hakları sende kalır; sözleşme katkının FSL lisanslı kodda, satılan uygulamada ve ileride başka bir lisansla kullanılmasına izin verir.
- **Okunacaklar:** AGENTS.md'deki temel prensipler, katmanlar ve "Her İşte Geçerli Kurallar"; değiştirilecek alanın belgesi (oradaki haritadan, `dokumanlar/`). Kurulum ve komutlar README'de ve AGENTS.md bölüm 10'da.

### Kod standardı

Aşağıdakiler AGENTS.md'deki kuralların özetidir; çelişki olursa AGENTS.md geçerlidir.

- **Sunucu yok** (1.1): uygulamaya yeni bir ağ adresi, telemetri, analitik ya da çökme raporu eklenmez.
- **Açık veri yalnız bellekte** (1.4): diske ve günlüğe açık metin yazılmaz.
- **Çekirdek sadece WebCrypto** (bölüm 2): `src/core/` işletim sisteminden bağımsızdır; üçüncü taraf kripto kütüphanesi eklenmez.
- **Platforma özgü iş servisin arkasındadır** (4.1): ortak kod platformun adını bilmez; fark servise tarafsız bir yöntem olarak eklenir, görünüm farkı `platformLook`'a girer. Arayüz yalnız `VaultApp` metotlarını çağırır.
- **Biçimlerin sürümü artırılmaz** (3.6, 3.8): depo, mektup ve zarf isteğe bağlı alanla genişler; önceki sürümün verisi okunmaya devam eder, önceki sürüm bilmediği alanı korur.
- **Kayıt yalnız kullanıcının değişikliğiyle yazılır** (3.6): kaydı yeniden kuran her yol bilmediği alanları korur.
- **Gizli olan yerinde kalır** (3.10, 3.15, 6.4): doğrulama kodu anahtarı ve geçiş anahtarının özel anahtarı eklentiye, sayfaya ve listelere gitmez; listelerde parola yoktur.
- **Kasayı kaybettiren yol açılmaz** (3.2, 3.3, 3.5, 3.13, 3.16).
- **Bildirim, onay ve hata** (5.1, 5.2): bildirim `useNotifier`, onay `ConfirmDialog` ile; `window.alert` ve `window.confirm` yasaktır. Kullanıcıya yalnız onun için yazılmış ileti gösterilir (`UserError`, `messageOf`); sistemin teknik iletisi `asUserError` ile sarılır.
- **Terimler** (5.9): kaydedilen giriş bilgisi **parola**dır; "şifre" yalnız şifreleme için kullanılır.
- **Bağımlılık:** yeni paket istisnadır, gerekçesi PR'da yazılır. Yalnız serbest lisanslı olur (MIT, BSD, ISC, Apache 2.0 gibi); GPL, AGPL ve benzerleri eklenmez; çekirdeğe hiç eklenmez.
- **Adlandırma:** dosyanın mevcut düzenine uyulur.
- **Tek konu:** PR'da ilgisiz biçimlendirme, yeniden adlandırma ya da taşıma olmaz.

### Testler

- Davranışı değiştiren her PR testiyle gelir. Testler `src/__tests__/` altında kaynağın klasörüne göre durur (`core/`, `app/`, `services/`, `desktop/`, `contentScript/`, `ui/`...); çekirdek ve uygulama testleri DOM'suz çalışır (`// @vitest-environment node`).
- Sistem sınıfları taklit edilmez: iş, düz girdiyle çalışan saf bir sınıfa konur; sistemle konuşan kısım ince kalır (9.4).
- Arayüz çizim testi yazılmaz. Arayüz değiştiyse PR'a ekran görüntüsü eklenir: açık ve koyu tema; platforma göre değişiyorsa `?arayuz=macos`, `?arayuz=windows`, `?arayuz=ios` önizlemeleri (9.3, 10.6).
- PR açılmadan önce şu komutlar geçer:

| Ne değişti | Komut |
|---|---|
| Her PR | `npm run test:run` ve `npx tsc` (Node 24.7 ve sonrası) |
| İçerik betiği: alan bulma, doldurma | `npm run test:tarayici` |
| Masaüstü (`desktop/`) | `npm --prefix desktop run typecheck` |
| Android (`android/`) | `cd android && ./gradlew testDebugUnitTest` (JDK 21) |
| Swift (`apple/`, `ios/`) | `cd apple && swift test` |
| Tanıtım sitesi | `npm run site:build` |

### Belgeler

Davranış değiştiyse ilgili alt belge (`dokumanlar/`) aynı PR'da güncellenir: ayrıntı, gerekçe ve denenenler oraya yazılır. Bölüm numaraları (3.9, 7.9...) değiştirilmez; yeni bölüm, konusunun belgesine sıradaki numarayla girer. AGENTS.md'ye yalnız her işte geçerli bir kural ya da belge haritasına yeni satır girer.

### PR

- **Başlık:** değişiklikten sonraki davranışı anlatan bir cümle, geniş zamanda; iki noktadan sonra ayrıntı ya da neden. Örnek: `Eklenti e-posta alıcı kutusunu kullanıcı adı sanmaz: Gmail'in "Kime" kutusunda simge çıkmaz`
- **Açıklama** [şablona](.github/pull_request_template.md) göre yazılır: ne değişti ve neden, nasıl denendi (komutlar, cihazlar, sistem sürümleri), arayüz değiştiyse ekran görüntüleri, kontrol listesi.
- **Yapay zekâ** kullanıldıysa PR'da belirtilir; katkıcı her satırı anlamış ve denemiş olur.
- Birleşen commit'in mesajını proje sahibi projenin biçiminde, Türkçe yazar (başlık, gövdede madde madde ne ve neden, "Denendi:" maddesi); yapay zekâ kullanıldıysa `Co-Authored-By:` satırı girer.

### Yapay zekâ aracına

Bu bölüm, bu depoda değişiklik yapan yapay zekâ aracına yazıldı.

1. İstenen iş "büyük değişiklik"se ve onaylı bir issue yoksa kodu yazmadan önce bunu kullanıcıya söyle, önce issue açılmasını öner.
2. AGENTS.md'deki kuralları ve değişen alanın belgesini uygula. Bir istek bir kuralla çelişiyorsa kuralı kullanıcıya göster; sessizce çiğneme.
3. Depoya giren metni Türkçe yaz (arayüz, kod yorumu, belge); terimlerde "parola"yı kullan, "şifre"yi yalnız şifreleme için. Kökteki açık belgeleri iki dilde, önce İngilizce, aynı içerikle yaz.
4. Davranış değişikliği için test yaz; Testler tablosundaki ilgili komutları çalıştır. Geçmeyen değişiklikle PR açma.
5. Davranış değiştiyse ilgili belgeyi aynı değişiklikte güncelle.
6. PR'ı `dev`'e aç. Açıklamayı şablona göre doldur; çalıştırdığın komutları ve sonuçlarını "Nasıl denendi"ye yaz, yapay zekâyla yazıldığını belirt.

### Lisans

Katkın [FSL-1.1-ALv2](LICENSE.md) ile yayımlanır ve onayladığın [CLA](CLA.md)'ya tabidir. "Codeyzer" ve "Codeyzer Pass" adları, logo ve uygulama simgeleri lisansa dahil değildir: [TRADEMARKS.md](TRADEMARKS.md).
