package com.nearvolt.ev

import com.nearvolt.ev.data.auth.AuthErrors
import org.junit.Assert.*
import org.junit.Test

/** Sign-in failures must be specific, and test builds must carry Firebase's own words. */
class AuthErrorsTest {
    private fun fb(method: String, code: String, raw: String? = null, test: Boolean = false) = AuthErrors.firebase(method, code, raw, test)

    @Test fun wrongPasswordAndUnknownEmailAreExplained() {
        assertTrue(fb("password", "ERROR_WRONG_PASSWORD").contains("password is incorrect"))
        assertTrue(fb("password", "ERROR_USER_NOT_FOUND").contains("No account"))
        // Live project: enumeration protection on, one answer for both.
        fb("password", "ERROR_INVALID_CREDENTIAL").let { assertTrue(it.contains("Incorrect email or password")); assertTrue(it.contains("no account")) }
    }
    @Test fun googleFailureNeverMentionsAPassword() = assertFalse(fb("google", "ERROR_INVALID_CREDENTIAL").contains("password", true))
    @Test fun setupFaultsNameTheSetting() {
        assertTrue(fb("password", "ERROR_OPERATION_NOT_ALLOWED").contains("not switched on"))
        assertTrue(fb("password", "FirebaseException", "An internal error has occurred. [ Requests from this Android client application com.nearvolt.ev.dev are blocked. ]", true).contains("API key"))
        assertTrue(fb("password", "FirebaseException", "Firebase App Check token is invalid.", true).contains("App Check"))
    }
    @Test fun onlyTestBuildsShowTheRawError() {
        val raw = "An internal error has occurred. [ SOMETHING_NEW ]"
        assertTrue(fb("password", "FirebaseException", raw, true).endsWith("Firebase said: FirebaseException: $raw"))
        assertFalse(fb("password", "FirebaseException", raw, false).contains("SOMETHING_NEW"))
    }
    @Test fun googleSetupFaultIsNotTreatedAsACancellation() {
        assertTrue(AuthErrors.isGoogleSetupFault("[16] Account reauth failed.")); assertTrue(AuthErrors.isGoogleSetupFault("[28444] Developer console is not set up correctly."))
        assertFalse(AuthErrors.isGoogleSetupFault("activity is cancelled by the user.")); assertFalse(AuthErrors.isGoogleSetupFault(null))
        AuthErrors.google("X", "[28444] Developer console is not set up correctly.", false, true).let { assertTrue(it.contains(BuildConfig.APPLICATION_ID)); assertTrue(it.contains("28444")) }
        assertFalse(AuthErrors.google("X", "[16] Account reauth failed.", false, false).contains("SHA-1"))
    }
}
