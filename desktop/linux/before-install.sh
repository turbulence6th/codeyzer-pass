#!/bin/sh
# Codeyzer Pass: paketin dosyalarından önce (deb preinst, rpm %pre) Chrome köprüsünün grubu açılır (MASAUSTU_LINUX.md 7.10 ›
# Chrome köprüsü). rpm köprüyü bu grupla kurar (package.json › rpm.fpm › --rpm-attr); grup yoksa root'un grubuyla kurardı.
# Kullanıcı bu gruba eklenmez: grubu yalnız setgid köprü programı taşır. Paket kaldırılınca grup kalır (sahipsiz dosya
# bırakmamak için dağıtımların alışılmış yolu).
getent group codeyzer-pass >/dev/null 2>&1 || groupadd --system codeyzer-pass || true
