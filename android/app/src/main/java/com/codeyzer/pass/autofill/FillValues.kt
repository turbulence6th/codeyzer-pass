package com.codeyzer.pass.autofill

/**
 * Seçilen hesabın doldurulacak değerleri (alan → değer; sınansın diye alanın kimliği türden bağımsız): kullanıcı adı
 * kullanıcı adı alanına, parola yalnız parola alanına. Kullanıcı adı olmayan kayıtta (banka PIN'i) kullanıcı adı alanına
 * dokunulmaz: boş değer kullanıcının yazdığı TC numarasını silerdi (23 Aralık 2026 incelemesi). Parolası olmayan kayıtta
 * (yalnız doğrulama kodu ya da geçiş anahtarı) parola alanına da dokunulmaz (24 Aralık 2026 incelemesi). Liste boşsa
 * doldurulacak bir şey yoktur.
 */
object FillValues {
    fun <K> of(usernameField: K?, passwordField: K?, username: String, password: String): List<Pair<K, String>> = listOfNotNull(
        usernameField?.takeIf { username.isNotEmpty() }?.let { it to username },
        passwordField?.takeIf { password.isNotEmpty() }?.let { it to password },
    )
}
