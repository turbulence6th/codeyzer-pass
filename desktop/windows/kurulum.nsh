; Codeyzer Pass'in kurulum paketine eklenenler (package.json › build.nsis.include; MASAUSTU_WINDOWS.md 7.9).
;
; Açık uygulamayı bulmak ve kapatmak. Uygulamanın süreçleri belleklerini aynı kullanıcının diğer programlarına kapatır
; (bellek koruması, desktop/src/windows/memoryGuard.ts): kullanıcıya yalnız bekleme, sınırlı sorgu ve sonlandırma kalır.
; Hazır araçların hepsi süreci bundan fazla hakla açmak istiyor ve sıradan kullanıcıya (SeDebugPrivilege'sız) reddediliyor
; (Aralık 2026, Windows 11): electron-builder'ın varsayılanındaki Windows PowerShell Stop-Process ve Get-CimInstance (yol
; boş gelir), tasklist ve taskkill (kullanıcı süzgeçli de süzgeçsiz de, /F ve /PID ile de "Access denied"), nsProcess'in
; KillProcess'i (601). Yönetici SSH oturumunda SeDebugPrivilege açık olduğu için taskkill orada çalışıyor görünmüştü.
; Görev Yöneticisi kapatabiliyor: yalnız sonlandırma hakkı istiyor. Paket de öyle yapar: süreçleri adıyla listeler
; (Toolhelp; süreç açılmaz), sınırlı sorguyla açılabilenleri sayar (bu kullanıcının süreçleri; başka hesabınki açılmaz),
; kapatırken yalnız sonlandırma hakkı ister. Akış electron-builder'ınki gibi: uygulama açıksa sorar (güncellemede önce
; kendisinin çıkmasını bekler), kapatır, kapanmazsa "elle kapatın, Tekrar" der.
;
; Kurulum 4.0.2'den beri bilgisayar geneline (Program Files) ve yönetici olarak çalışır: yükseltilmiş belirtecin kullanıcısı
; aynı olduğundan bu kullanıcının süreçleri yine açılır ve kapanır. Başka bir Windows hesabında açık kalan Pass de sayılır ve
; kapanır: bellek koruması yükseltilmiş yöneticilere (BA) aynı sınırlı hakları verir (MASAUSTU_WINDOWS.md 7.9, Kurulum).

; Adı _NAME olan ve bu kullanıcının açabildiği süreçleri sayar (_OUT, $1–$7 dışında bir yazmaç); _KILL 1 ise sonlandırır.
; PROCESSENTRY32W 32 bitlik kurulum programında 556 bayt: dokuz 4 baytlık alan ve 260 karakterlik ad.
!macro CZ_PROCESSES _NAME _KILL _OUT
  Push $1
  Push $2
  Push $3
  Push $4
  Push $5
  Push $6
  Push $7
  StrCpy $7 0
  System::Call 'kernel32::CreateToolhelp32Snapshot(i 2, i 0) p.r1'
  System::Alloc 556
  Pop $2
  System::Call '*$2(i 556)'
  System::Call 'kernel32::Process32FirstW(p r1, p r2) i.r3'
  ${DoWhile} $3 <> 0
    System::Call '*$2(i, i, i .r4, i, i, i, i, i, i, &w260 .r5)'
    ${If} $5 == "${_NAME}"
      !if ${_KILL} == 1
        ; PROCESS_TERMINATE
        System::Call 'kernel32::OpenProcess(i 0x0001, i 0, i r4) p.r6'
      !else
        ; PROCESS_QUERY_LIMITED_INFORMATION
        System::Call 'kernel32::OpenProcess(i 0x1000, i 0, i r4) p.r6'
      !endif
      ${If} $6 <> 0
        IntOp $7 $7 + 1
        !if ${_KILL} == 1
          System::Call 'kernel32::TerminateProcess(p r6, i 1)'
        !endif
        System::Call 'kernel32::CloseHandle(p r6)'
      ${EndIf}
    ${EndIf}
    System::Call 'kernel32::Process32NextW(p r1, p r2) i.r3'
  ${Loop}
  System::Free $2
  System::Call 'kernel32::CloseHandle(p r1)'
  StrCpy ${_OUT} $7
  Pop $7
  Pop $6
  Pop $5
  Pop $4
  Pop $3
  Pop $2
  Pop $1
!macroend

!macro customCheckAppRunning
  !insertmacro CZ_PROCESSES "${APP_EXECUTABLE_FILENAME}" 0 $R0
  ${If} $R0 > 0
  ${AndIf} ${isUpdated}
    ; Güncellemede uygulama kendisi çıkar (7.11): biraz beklenir
    Sleep 1000
    !insertmacro CZ_PROCESSES "${APP_EXECUTABLE_FILENAME}" 0 $R0
  ${EndIf}
  ${If} $R0 > 0
    ${IfNot} ${isUpdated}
      MessageBox MB_OKCANCEL|MB_ICONEXCLAMATION "$(appRunning)" /SD IDOK IDOK +2
      Quit
    ${EndIf}
    DetailPrint "$(appClosing)"
    StrCpy $R1 0
    ${Do}
      !insertmacro CZ_PROCESSES "${APP_EXECUTABLE_FILENAME}" 1 $R0
      Sleep 500
      !insertmacro CZ_PROCESSES "${APP_EXECUTABLE_FILENAME}" 0 $R0
      ${If} $R0 = 0
        ${ExitDo}
      ${EndIf}
      IntOp $R1 $R1 + 1
      ${If} $R1 >= 3
        ; Kapatılamadı (ör. yönetici olarak çalışan kopya): kullanıcı elle kapatır
        MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "$(appCannotBeClosed)" /SD IDCANCEL IDRETRY +2
        Quit
        StrCpy $R1 0
      ${EndIf}
    ${Loop}
  ${EndIf}
  ; Yardımcı uygulamayla birlikte kapanır (bekçi ve köprü üst süreci bekler); dosyası yazılırken açık kalmasın. Tarayıcının
  ; başlattığı köprü yardımcısı da kapanır: eklenti bir sonraki istekte yenisini başlatır.
  !insertmacro CZ_PROCESSES "Codeyzer Pass Helper.exe" 1 $R0
!macroend
