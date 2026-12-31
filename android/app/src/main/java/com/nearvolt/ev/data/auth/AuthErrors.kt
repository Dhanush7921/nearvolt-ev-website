package com.nearvolt.ev.data.auth

import com.google.firebase.FirebaseNetworkException
import com.google.firebase.FirebaseTooManyRequestsException
import com.google.firebase.auth.FirebaseAuthException
import com.nearvolt.ev.BuildConfig

/** True for the dev flavor and for every debug build. Setup details are shown only here, never in a release from the store. */
val TEST_BUILD: Boolean = BuildConfig.DEBUG || BuildConfig.FLAVOR == "dev"

/** Turns sign-in failures into a clear sentence. Test builds also show Firebase's own code and text, unedited. */
object AuthErrors {
    const val NOT_CONFIGURED = "Sign-in is not configured in this build: its Firebase file (google-services.json) is missing."
    const val TIMED_OUT = "Sign-in timed out. Check your connection and try again."

    fun firebase(method: String, e: Throwable, test: Boolean = TEST_BUILD): String = firebase(method, when (e) {
        is FirebaseAuthException -> e.errorCode
        is FirebaseNetworkException -> "NETWORK"
        is FirebaseTooManyRequestsException -> "TOO_MANY_REQUESTS"
        else -> e.javaClass.simpleName
    }, e.message, test)

    fun firebase(method: String, code: String, raw: String?, test: Boolean): String {
        val t = raw.orEmpty()
        fun has(vararg s: String) = s.any { t.contains(it, true) || code.contains(it, true) }
        val text = when {
            has("app check", "app attestation", "appcheck") -> "Firebase App Check did not accept this copy of the app." + if (test) " Register its App Check debug token (see Test build details)." else " Install NEARVOLT EV from Google Play."
            has("are blocked", "API key not valid", "API_KEY_INVALID", "api-key") -> "Firebase refused this app's API key." + if (test) " The key in google-services.json does not allow this package and signing key." else " Please try again later."
            has("OPERATION_NOT_ALLOWED", "CONFIGURATION_NOT_FOUND") -> "This sign-in method is not switched on for NEARVOLT EV." + if (test) " Turn it on in Firebase console, Authentication, Sign-in method." else ""
            has("TOO_MANY_REQUESTS") -> "Too many attempts. Please wait a few minutes and try again."
            code == "NETWORK" -> "No internet connection. Check your network and try again."
            has("EMAIL_ALREADY_IN_USE") -> "An account with this email already exists. Sign in instead, or use Forgot password."
            has("CREDENTIAL_ALREADY_IN_USE", "PROVIDER_ALREADY_LINKED", "ACCOUNT_EXISTS_WITH_DIFFERENT_CREDENTIAL") -> "This account is already linked to another NEARVOLT account."
            has("WEAK_PASSWORD") -> "Choose a stronger password (at least 8 characters with letters and numbers)."
            has("INVALID_EMAIL") -> "This email address is not valid."
            has("USER_NOT_FOUND") -> "No account was found for this email. Create an account first."
            has("USER_DISABLED") -> "This account has been disabled. Contact support."
            has("WRONG_PASSWORD") -> "The password is incorrect."
            // With email enumeration protection on, Firebase deliberately gives the same answer for a wrong password and an unknown email.
            method == "password" && has("INVALID_CREDENTIAL", "INVALID_LOGIN_CREDENTIALS") -> "Incorrect email or password, or there is no account for this email yet."
            method == "google" && has("INVALID_CREDENTIAL") -> "Firebase did not accept the Google sign-in." + if (test) " The web client ID may belong to a different Firebase project." else " Please try again."
            method == "reset" -> "Could not send the reset email. Check the address and try again."
            method == "verification" -> "Could not send the verification email. Try again."
            else -> "Sign-in failed. Please try again."
        }
        return text + detail("Firebase", code, raw, test)
    }

    /** "[16] Account reauth failed" and "[28444] Developer console is not set up correctly" are how Google reports an unregistered package or SHA-1. */
    fun isGoogleSetupFault(raw: String?) = raw.orEmpty().let { it.contains("[16]") || it.contains("28444") || it.contains("reauth", true) || it.contains("developer console", true) }

    fun google(type: String, raw: String?, noAccount: Boolean, test: Boolean = TEST_BUILD): String = when {
        isGoogleSetupFault(raw) -> "Google does not recognise this copy of the app." +
            if (test) " Register ${BuildConfig.APPLICATION_ID} with this build's SHA-1 in Firebase (see Test build details), then download google-services.json again and rebuild." else " Use email sign-in, or install NEARVOLT EV from Google Play."
        noAccount -> "No Google account is available on this device. Add one in Settings, Accounts, then try again."
        else -> "Google sign-in could not start. Make sure Google Play services is up to date, then try again."
    } + detail("Google", type, raw, test)

    private fun detail(source: String, code: String, raw: String?, test: Boolean) = if (test) "\n\n$source said: $code" + (raw?.takeIf { it.isNotBlank() }?.let { ": $it" } ?: "") else ""
}
