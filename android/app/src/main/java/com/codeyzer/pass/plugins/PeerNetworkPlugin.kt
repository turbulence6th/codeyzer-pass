package com.codeyzer.pass.plugins

import com.codeyzer.pass.net.PeerNetwork
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

/**
 * PeerNetworkService (Android): iOS'taki PeerNetworkPlugin'in sözleşmesi (src/services/peerNetwork/CapacitorPeerNetworkService.ts).
 * İlan, tarama ve TCP alışverişi PeerNetwork'te; gelen istekler "istek" olayıyla arayüze gider, cevap reply ile döner.
 * Bulunan eşler "bulundu", ilanı geri çekilenler "kayboldu" olayıyla bildirilir. Uygulama arka plana geçince ilan ve
 * dinleme durur (eşler bunu "kayboldu" diye duyar), öne gelince yeniden başlar.
 */
@CapacitorPlugin(name = "PeerNetwork")
class PeerNetworkPlugin : Plugin() {
    private lateinit var network: PeerNetwork

    override fun load() {
        network = PeerNetwork(context)
        network.onRequest = { id, envelope -> notifyListeners("istek", JSObject().put("id", id).put("envelope", envelope)) }
        network.onFound = { browseId, address, txt ->
            val record = JSObject().apply { txt.forEach { (key, value) -> put(key, value) } }
            notifyListeners("bulundu", JSObject().put("browseId", browseId).put("address", address).put("txt", record))
        }
        network.onLost = { browseId, address -> notifyListeners("kayboldu", JSObject().put("browseId", browseId).put("address", address)) }
        network.onAccess = { state -> notifyListeners("yerelAg", JSObject().put("state", state)) }
    }

    override fun handleOnPause() {
        network.suspend()
    }

    override fun handleOnResume() {
        network.resume()
    }

    @PluginMethod
    fun serve(call: PluginCall) {
        val advertisement = advertisement(call) ?: return call.reject("Geçersiz ilan.")
        network.serve(advertisement) { error -> if (error != null) call.reject(error.message ?: "Dinleme başlamadı.") else call.resolve() }
    }

    @PluginMethod
    fun updateAdvertisement(call: PluginCall) {
        val advertisement = advertisement(call) ?: return call.reject("Geçersiz ilan.")
        network.updateAdvertisement(advertisement)
        call.resolve()
    }

    @PluginMethod
    fun stop(call: PluginCall) {
        network.stop { call.resolve() }
    }

    @PluginMethod
    fun browse(call: PluginCall) {
        val id = call.getString("id") ?: return call.reject("Tarama kimliği gerekli.")
        network.browse(id)
        call.resolve()
    }

    @PluginMethod
    fun stopBrowse(call: PluginCall) {
        val id = call.getString("id") ?: return call.reject("Tarama kimliği gerekli.")
        network.stopBrowse(id)
        call.resolve()
    }

    @PluginMethod
    fun exchange(call: PluginCall) {
        val address = call.getString("address")
        val envelope = call.getString("envelope")
        if (address == null || envelope == null) return call.reject("Adres ve zarf gerekli.")
        network.exchange(address, envelope) { result ->
            result.fold(
                { reply -> call.resolve(JSObject().put("reply", reply)) },
                { error -> call.reject(error.message ?: "Karşı cihaza ulaşılamadı.") }
            )
        }
    }

    @PluginMethod
    fun reply(call: PluginCall) {
        val id = call.getString("id")
        val reply = call.getString("reply")
        if (id == null || reply == null) return call.reject("İstek kimliği ve cevap gerekli.")
        network.reply(id, reply)
        call.resolve()
    }

    @PluginMethod
    fun localNetwork(call: PluginCall) {
        call.resolve(JSObject().put("state", network.access))
    }

    /** Android'de uygulamaya ayrı yerel ağ izni sorulmaz: yeniden denenecek bir şey yok. */
    @PluginMethod
    fun recheck(call: PluginCall) {
        call.resolve()
    }

    /** iOS'taki denetimin aynısı: DNS etiketi ve TXT girdisi sınırları. */
    private fun advertisement(call: PluginCall): PeerNetwork.Advertisement? {
        val value = call.getObject("advertisement") ?: return null
        val name = value.optString("instanceName")
        if (!Regex("^[A-Za-z0-9_-]{1,63}$").matches(name)) return null
        val record = value.optJSONObject("txt") ?: return null
        if (record.length() == 0 || record.length() > 32) return null
        val txt = LinkedHashMap<String, String>()
        for (key in record.keys()) {
            val text = record.opt(key) as? String ?: return null
            if (!Regex("^[A-Za-z0-9]{1,9}$").matches(key) || text.toByteArray(Charsets.UTF_8).size > 250) return null
            txt[key] = text
        }
        return PeerNetwork.Advertisement(name, txt)
    }
}
