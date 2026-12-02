package com.codeyzer.pass.pano

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** Panonun silme alarmı (SecureClipboard): süreç dondurulmuş ya da durmuşken süre dolunca. Dışa kapalı. */
class ClipboardClearReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        SecureClipboard.clearIfDue(context)
    }
}
