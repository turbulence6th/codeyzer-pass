English · [Türkçe](#türkçe)

# Security Policy

## Reporting a vulnerability

If you have found a security vulnerability in Codeyzer Pass, **do not open a public issue or pull request.** Use one of these two ways:

- The **Report a vulnerability** button on this repository's **Security** tab on GitHub. Only the repository's maintainers see this report.
- E-mail: **support@codeyzer.com**, with "Security" in the subject line.

Include in your report: the affected version and platform, steps to reproduce the issue, its impact (what can be read or changed) and a proof of concept if you have one. You can write in Turkish or English.

The same contact details are also published on the website in RFC 9116 format: https://pass.codeyzer.com/.well-known/security.txt

## What happens next

- You will get a reply within 7 days.
- A confirmed vulnerability is fixed. Details are not shared until the fix is released, and the disclosure date is agreed with you.
- If you wish, your name is added to the acknowledgments in the release notes of the fix.
- When researching, use only your own devices and your own vault; do not access other people's data.
- If you research and report in good faith and follow this policy, we will not take legal action against you or ask anyone else to, including under the license's terms. This covers only our own claims; it cannot bind third parties such as Apple, Google or other users.

## Scope

In scope: the desktop, iPhone and Android apps, the Chrome extension, the autofill extensions, pairing and sync, the backup file, the backup opener (`yedek-acici/`) and the website pass.codeyzer.com.

Out of scope: third-party services such as iCloud, Google Drive, GitHub and the app stores.

Known limitations that are not considered vulnerabilities:

- An unlocked, compromised device: the open vault is in that device's memory.
- Malware running under the same user account. For example, it can read the key of the extension bridge (`dokumanlar/CHROME_EKLENTISI.md` 6.8).

Only the latest release is supported.

---

## Türkçe

[English](#security-policy) · Türkçe

**Güvenlik Politikası**

### Açık bildirme

Codeyzer Pass'te bir güvenlik açığı bulduysan **herkese açık issue ya da PR açma.** Şu iki yoldan birini kullan:

- GitHub'da bu deponun **Security** sekmesindeki **Report a vulnerability** düğmesi. Bu bildirimi yalnız deponun yöneticileri görür.
- E-posta: **support@codeyzer.com**, konu satırında "Güvenlik".

Bildirime şunları ekle: etkilenen sürüm ve platform, açığı adım adım yeniden üretme yolu, etkisi (ne okunabiliyor ya da değiştirilebiliyor) ve varsa kavram kanıtı. Türkçe ya da İngilizce yazabilirsin.

Aynı iletişim bilgisi sitede, RFC 9116 biçiminde de yazılı: https://pass.codeyzer.com/.well-known/security.txt

### Sonrası

- Bildirimin 7 gün içinde yanıtlanır.
- Doğrulanan açık düzeltilir. Düzeltme yayımlanana kadar ayrıntı paylaşılmaz, açıklama tarihi seninle birlikte belirlenir.
- İstersen adın düzeltmenin sürüm notlarındaki teşekkür listesine yazılır.
- Araştırırken yalnız kendi cihazlarını ve kendi kasanı kullan; başkalarının verisine erişme.
- İyi niyetle araştırıp bu politikaya uyarak bildirirsen sana karşı lisans koşulları dahil hiçbir hukuki yola başvurmayız, başkasından da istemeyiz. Bu yalnız bizim taleplerimizi kapsar; Apple, Google ya da başka kullanıcılar gibi üçüncü tarafları bağlayamaz.

### Kapsam

Kapsamda olanlar: masaüstü, iPhone ve Android uygulamaları, Chrome eklentisi, otomatik doldurma uzantıları, eşleştirme ve eşitleme, yedek dosyası, yedek açıcı (`yedek-acici/`) ve pass.codeyzer.com sitesi.

Kapsam dışı: iCloud, Google Drive, GitHub ve uygulama mağazaları gibi üçüncü taraf hizmetleri.

Açık sayılmayan, bilinen sınırlar:

- Kilidi açık ve ele geçirilmiş cihaz: açık kasa o cihazın belleğindedir.
- Aynı kullanıcı hesabında çalışan kötü amaçlı program. Örneğin eklenti köprüsünün anahtarını okuyabilir (`dokumanlar/CHROME_EKLENTISI.md` 6.8).

Yalnız yayımlanan son sürüm desteklenir.
