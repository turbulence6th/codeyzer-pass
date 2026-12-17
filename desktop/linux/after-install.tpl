#!/bin/bash

# Codeyzer Pass: electron-builder'ın after-install.tpl'si (26.18), üç farkla (MASAUSTU_LINUX.md 7.10):
# - chrome-sandbox'ın izni: electron-builder onu yalnız kullanıcı ad alanı çalışmayan sistemde setuid yapar; uygulamanın
#   süreçleri dökülemez olabilsin diye her sistemde setuid root'tur (desktop/linux/dokulemez.c). Ad alanındaki süreci ad
#   alanını kuran kullanıcı her zaman okuyabilir; Chromium'un setuid korumalı alanı ad alanı kurmaz.
# - 1 Aralık 2026'ya kadarki klasörün (/opt/Codeyzer Pass) /usr/bin kaydı silinir: eski sürümün kaldırma betiği güncellemede
#   çalışmaz (after-remove.tpl), kaydı kalınca bağlantı silinen programı gösteriyordu (Fedora'da görüldü).
# - Chrome köprüsünün grubu ve setgid izni (aşağıda).

if type update-alternatives >/dev/null 2>&1; then
    update-alternatives --remove '${executable}' '/opt/Codeyzer Pass/${executable}' >/dev/null 2>&1 || true
    # Remove previous link if it doesn't use update-alternatives
    if [ -L '/usr/bin/${executable}' -a -e '/usr/bin/${executable}' -a "`readlink '/usr/bin/${executable}'`" != '/etc/alternatives/${executable}' ]; then
        rm -f '/usr/bin/${executable}'
    fi
    update-alternatives --install '/usr/bin/${executable}' '${executable}' '/opt/${sanitizedProductName}/${executable}' 100 || ln -sf '/opt/${sanitizedProductName}/${executable}' '/usr/bin/${executable}'
else
    ln -sf '/opt/${sanitizedProductName}/${executable}' '/usr/bin/${executable}'
fi

# Codeyzer Pass: setuid korumalı alan her sistemde (yukarıda)
chmod 4755 '/opt/${sanitizedProductName}/chrome-sandbox' || true

# Codeyzer Pass: Chrome köprüsü root'un ve kendi grubunun setgid programı (desktop/linux/kopru.c, MASAUSTU_LINUX.md 7.10 ›
# Chrome köprüsü): uygulama sokete bağlananın köprü olduğunu bağlantıdaki gruptan anlar. Grup kurulumdan önce açılır
# (before-install.sh); burada yine denetlenir. chgrp setgid işaretini sildiği için izin ondan sonra verilir.
getent group codeyzer-pass >/dev/null 2>&1 || groupadd --system codeyzer-pass || true
chgrp codeyzer-pass '/usr/libexec/codeyzer-pass/kopru' && chmod 2755 '/usr/libexec/codeyzer-pass/kopru' || true

if hash update-mime-database 2>/dev/null; then
    update-mime-database /usr/share/mime || true
fi

if hash update-desktop-database 2>/dev/null; then
    update-desktop-database /usr/share/applications || true
fi

# Install apparmor profile. (Ubuntu 24+)
# First check if the version of AppArmor running on the device supports our profile.
# This is in order to keep backwards compatibility with Ubuntu 22.04 which does not support abi/4.0.
# In that case, we just skip installing the profile since the app runs fine without it on 22.04.
#
# Those apparmor_parser flags are akin to performing a dry run of loading a profile.
# https://wiki.debian.org/AppArmor/HowToUse#Dumping_profiles
#
# Unfortunately, at the moment AppArmor doesn't have a good story for backwards compatibility.
# https://askubuntu.com/questions/1517272/writing-a-backwards-compatible-apparmor-profile
if apparmor_status --enabled > /dev/null 2>&1; then
  APPARMOR_PROFILE_SOURCE='/opt/${sanitizedProductName}/resources/apparmor-profile'
  APPARMOR_PROFILE_TARGET='/etc/apparmor.d/${executable}'
  if apparmor_parser --skip-kernel-load --debug "$APPARMOR_PROFILE_SOURCE" > /dev/null 2>&1; then
    cp -f "$APPARMOR_PROFILE_SOURCE" "$APPARMOR_PROFILE_TARGET"

    # Updating the current AppArmor profile is not possible and probably not meaningful in a chroot'ed environment.
    # Use cases are for example environments where images for clients are maintained.
    # There, AppArmor might correctly be installed, but live updating makes no sense.
    if ! { [ -x '/usr/bin/ischroot' ] && /usr/bin/ischroot; } && hash apparmor_parser 2>/dev/null; then
      # Extra flags taken from dh_apparmor:
      # > By using '-W -T' we ensure that any abstraction updates are also pulled in.
      # https://wiki.debian.org/AppArmor/Contribute/FirstTimeProfileImport
      apparmor_parser --replace --write-cache --skip-read-cache "$APPARMOR_PROFILE_TARGET"
    fi
  else
    echo "Skipping the installation of the AppArmor profile as this version of AppArmor does not seem to support the bundled profile"
  fi
fi
