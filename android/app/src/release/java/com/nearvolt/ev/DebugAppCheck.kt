package com.nearvolt.ev

import android.content.Context
import com.google.firebase.appcheck.FirebaseAppCheck

/** Release builds never include the debug provider or its token. */
object DebugAppCheck {
    @Suppress("UNUSED_PARAMETER") fun install(appCheck: FirebaseAppCheck) = Unit
    @Suppress("UNUSED_PARAMETER") fun token(ctx: Context): String? = null
}
