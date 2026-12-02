package com.codeyzer.pass.pano

/**
 * Süre dolunca (ya da kilitte) panonun silinip silinmeyeceği; düz girdiyle (inceleme bulgusu H6). Android 10 ve sonrasında
 * arka plandaki uygulama panoyu okuyamaz: JS'in "değişmediyse sil" denetimi okuyamayınca silmiyordu, parola kalıyordu.
 * - Uygulama öndeyse pano okunur: yazılan hâlâ duruyorsa silinir, kullanıcı arada başka bir şey kopyaladıysa dokunulmaz.
 * - Arkadaysa okunamaz: silinir (kullanıcının arada kopyaladığı da gider; parolanın kalmasından iyidir).
 * - Yazılanın özeti bilinmiyorsa (süreç durup yeniden başladı) silinir.
 * current: öndeyken panodaki metnin özeti (boşsa ya da okunamadıysa null); written: yazılanın özeti.
 */
object ClipboardRule {
    fun shouldClear(foreground: Boolean, current: String?, written: String?): Boolean = when {
        written == null -> true
        foreground -> current == null || current == written
        else -> true
    }

    /** Silme zamanı geldi mi (süreç durmuş, alarm gecikmiş olabilir: geç kalmak da gelmiş sayılır). */
    fun due(now: Long, deadline: Long?): Boolean = deadline != null && now >= deadline
}
