package com.nearvolt.ev

import android.content.Context
import com.google.firebase.FirebaseApp
import com.google.firebase.appcheck.FirebaseAppCheck
import com.google.firebase.appcheck.debug.DebugAppCheckProviderFactory

/** Debug builds use the App Check debug provider (register the debug token in the Firebase console). */
object DebugAppCheck {
    fun install(appCheck: FirebaseAppCheck) = appCheck.installAppCheckProviderFactory(DebugAppCheckProviderFactory.getInstance())

    /**
     * This installation's debug token, which the Firebase library otherwise only prints to Logcat. Read from the library's own
     * private store, so a phone without a cable can be registered. It exists after the first App Check request.
     */
    fun token(ctx: Context): String? = runCatching {
        ctx.getSharedPreferences("com.google.firebase.appcheck.debug.store.${FirebaseApp.getInstance().persistenceKey}", Context.MODE_PRIVATE)
            .getString("com.google.firebase.appcheck.debug.DEBUG_SECRET", null)
    }.getOrNull()
}
