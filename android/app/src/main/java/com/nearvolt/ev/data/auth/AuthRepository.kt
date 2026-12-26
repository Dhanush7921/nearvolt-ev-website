package com.nearvolt.ev.data.auth

import android.app.Activity
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.GetCredentialException
import androidx.credentials.exceptions.NoCredentialException
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import com.google.firebase.FirebaseApp
import com.google.firebase.auth.ActionCodeSettings
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.FirebaseAuthUserCollisionException
import com.google.firebase.auth.FirebaseUser
import com.google.firebase.auth.GoogleAuthProvider
import com.google.firebase.messaging.FirebaseMessaging
import com.nearvolt.ev.BuildConfig
import com.nearvolt.ev.NearVoltApp
import com.nearvolt.ev.data.api.ApiClient
import com.nearvolt.ev.data.api.ApiResult
import com.nearvolt.ev.data.api.DeviceBody
import com.nearvolt.ev.data.api.OtpSendBody
import com.nearvolt.ev.data.api.OtpSent
import com.nearvolt.ev.data.api.OtpVerifyBody
import com.nearvolt.ev.data.api.SessionBody
import com.nearvolt.ev.data.api.call
import com.nearvolt.ev.data.prefs.Prefs
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.tasks.await
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.withTimeout
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import android.util.Log

sealed interface AuthOutcome {
    data object Success : AuthOutcome
    data object Cancelled : AuthOutcome
    data class Failed(val message: String) : AuthOutcome
}

/** Firebase Authentication: Google (Credential Manager), passwordless email link, and phone OTP via our backend. */
private const val TAG = "NearVoltAuth"
/** Covers a sleeping server waking up, and still guarantees that the button is released. */
private const val OTP_TIMEOUT_MS = 75_000L

/** [emulator] is for tests only: it supplies a FirebaseAuth connected to the local Auth emulator. */
class AuthRepository(private val prefs: Prefs, private val emulator: FirebaseAuth? = null) {
    val configured: Boolean get() = emulator != null || BuildConfig.FIREBASE_CONFIGURED && FirebaseApp.getApps(NearVoltApp.instance).isNotEmpty()
    private val auth: FirebaseAuth? get() = emulator ?: if (configured) FirebaseAuth.getInstance() else null
    val currentUser: FirebaseUser? get() = auth?.currentUser

    val userFlow: Flow<FirebaseUser?> = callbackFlow {
        val a = auth
        if (a == null) { trySend(null); awaitClose { }; return@callbackFlow }
        val l = FirebaseAuth.AuthStateListener { trySend(it.currentUser) }
        a.addAuthStateListener(l)
        awaitClose { a.removeAuthStateListener(l) }
    }

    /**
     * Google sign-in via Credential Manager -> Firebase credential. Login is complete as soon as Firebase signs in;
     * session logging and push registration run in the background (they must never block or fail the login).
     */
    suspend fun signInWithGoogle(activity: Activity): AuthOutcome {
        val a = auth ?: return AuthOutcome.Failed(AuthErrors.NOT_CONFIGURED)
        val clientId = webClientId(activity) ?: return AuthOutcome.Failed("Google sign-in is not configured in this build (missing web client ID).")
        val idToken = try {
            withTimeout(90_000) { // the account picker is user-driven; bounded so the spinner can never hang forever
                val option = GetSignInWithGoogleOption.Builder(clientId).build()
                val res = CredentialManager.create(activity).getCredential(activity, GetCredentialRequest.Builder().addCredentialOption(option).build())
                val c = res.credential
                if (c !is CustomCredential || c.type != GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL) null
                else GoogleIdTokenCredential.createFrom(c.data).idToken
            }
        } catch (e: GetCredentialException) {
            Log.w(TAG, "Credential Manager failed: ${e.type}: ${e.message}")
            // Google also reports a missing SHA-1 registration as a "cancellation", so the text decides, not the exception type.
            if (e is GetCredentialCancellationException && !AuthErrors.isGoogleSetupFault(e.message)) return AuthOutcome.Cancelled
            return AuthOutcome.Failed(AuthErrors.google(e.type.substringAfterLast('.'), e.message, e is NoCredentialException))
        } catch (e: TimeoutCancellationException) { return AuthOutcome.Failed("Google sign-in timed out. Please try again.") }
            ?: return AuthOutcome.Failed("Unsupported credential type returned by Google.")
        return firebaseSignIn("google") {
            val credential = GoogleAuthProvider.getCredential(idToken, null)
            val existing = a.currentUser
            if (existing != null) existing.linkWithCredential(credential).await() else a.signInWithCredential(credential).await()
        }
    }

    /** Runs a Firebase sign-in step with a hard timeout and maps Firebase errors to actionable messages. */
    private suspend fun firebaseSignIn(method: String, block: suspend () -> Unit): AuthOutcome = try {
        withTimeout(30_000) { block() }
        onSignedIn(method)
        AuthOutcome.Success
    } catch (e: TimeoutCancellationException) { AuthOutcome.Failed(AuthErrors.TIMED_OUT) }
    catch (e: kotlinx.coroutines.CancellationException) { throw e }
    catch (e: Exception) { Log.w(TAG, "Firebase $method sign-in failed", e); AuthOutcome.Failed(AuthErrors.firebase(method, e)) }

    /** Non-blocking post-login work with bounded retries (Render may be waking up). */
    private fun onSignedIn(method: String) {
        NearVoltApp.instance.scope.launch {
            repeat(3) { attempt ->
                if (call { ApiClient.service.session(SessionBody(method)) } is ApiResult.Ok) return@launch
                delay(2_000L shl attempt)
            }
        }
        NearVoltApp.instance.scope.launch { registerDevice() }
    }

    // ---- Email / password (verified) ----
    suspend fun registerWithEmail(email: String, password: String): AuthOutcome {
        val a = auth ?: return AuthOutcome.Failed(AuthErrors.NOT_CONFIGURED)
        return firebaseSignIn("password") {
            val r = a.createUserWithEmailAndPassword(email.trim(), password).await()
            r.user?.sendEmailVerification()?.await()
        }
    }
    suspend fun signInWithEmail(email: String, password: String): AuthOutcome {
        val a = auth ?: return AuthOutcome.Failed(AuthErrors.NOT_CONFIGURED)
        return firebaseSignIn("password") { a.signInWithEmailAndPassword(email.trim(), password).await() }
    }
    suspend fun sendPasswordReset(email: String): AuthOutcome {
        val a = auth ?: return AuthOutcome.Failed(AuthErrors.NOT_CONFIGURED)
        return try { withTimeout(30_000) { a.sendPasswordResetEmail(email.trim()).await() }; AuthOutcome.Success }
        catch (e: TimeoutCancellationException) { AuthOutcome.Failed(AuthErrors.TIMED_OUT) }
        catch (e: Exception) { Log.w(TAG, "Password reset failed", e); AuthOutcome.Failed(AuthErrors.firebase("reset", e)) }
    }
    suspend fun resendVerification(): AuthOutcome = try {
        withTimeout(30_000) { currentUser?.sendEmailVerification()?.await() }; AuthOutcome.Success
    } catch (e: TimeoutCancellationException) { AuthOutcome.Failed(AuthErrors.TIMED_OUT) }
    catch (e: Exception) { Log.w(TAG, "Verification email failed", e); AuthOutcome.Failed(AuthErrors.firebase("verification", e)) }
    /** Reloads the user and forces a fresh ID token so the server sees email_verified=true. */
    suspend fun reloadVerified(): Boolean = try {
        withTimeout(30_000) { currentUser?.reload()?.await(); currentUser?.getIdToken(true)?.await() }
        currentUser?.isEmailVerified == true
    } catch (e: Exception) { false }
    val needsEmailVerification: Boolean get() = currentUser?.let { u -> u.providerData.any { it.providerId == "password" } && !u.isEmailVerified } == true

    /** OAuth web client ID: explicit build property, else default_web_client_id generated from google-services.json. */
    private fun webClientId(ctx: android.content.Context): String? {
        BuildConfig.GOOGLE_WEB_CLIENT_ID.takeIf { it.isNotBlank() }?.let { return it }
        @android.annotation.SuppressLint("DiscouragedApi")
        val id = ctx.resources.getIdentifier("default_web_client_id", "string", ctx.packageName)
        return if (id != 0) ctx.getString(id).takeIf { it.isNotBlank() } else null
    }

    /** Sends a passwordless sign-in link. The link opens the app via App Links on the Firebase Hosting domain. */
    suspend fun sendEmailLink(email: String): AuthOutcome {
        val a = auth ?: return AuthOutcome.Failed(AuthErrors.NOT_CONFIGURED)
        return try {
            val settings = ActionCodeSettings.newBuilder()
                .setUrl("https://${BuildConfig.AUTH_LINK_HOST}/__/auth/links?continue=signin")
                .setHandleCodeInApp(true)
                .setAndroidPackageName(BuildConfig.APPLICATION_ID, true, "26")
                .setLinkDomain(BuildConfig.AUTH_LINK_HOST)
                .build()
            a.sendSignInLinkToEmail(email, settings).await()
            prefs.setPendingEmail(email)
            AuthOutcome.Success
        } catch (e: Exception) { AuthOutcome.Failed("Could not send the link. Check the email address and try again.") }
    }

    fun isEmailLink(link: String): Boolean = auth?.isSignInWithEmailLink(link) == true

    suspend fun completeEmailLink(link: String, typedEmail: String?): AuthOutcome {
        val a = auth ?: return AuthOutcome.Failed(AuthErrors.NOT_CONFIGURED)
        val email = typedEmail ?: prefs.pendingEmail() ?: return AuthOutcome.Failed("EMAIL_NEEDED")
        return try {
            withTimeout(30_000) { val existing = a.currentUser
            if (existing != null) existing.linkWithCredential(com.google.firebase.auth.EmailAuthProvider.getCredentialWithLink(email, link)).await()
            else a.signInWithEmailLink(email, link).await() }
            prefs.setPendingEmail(null)
            onSignedIn("email_link"); AuthOutcome.Success
        } catch (e: FirebaseAuthUserCollisionException) { AuthOutcome.Failed("This email is already linked to another account.") }
        catch (e: Exception) { AuthOutcome.Failed("This sign-in link is invalid or has expired. Request a new one.") }
    }

    suspend fun sendOtp(phone: String): ApiResult<OtpSent> =
        kotlinx.coroutines.withTimeoutOrNull(OTP_TIMEOUT_MS) { call { ApiClient.service.otpSend(OtpSendBody(phone)) } } ?: ApiResult.Err("TIMEOUT", AuthErrors.TIMED_OUT)

    /** Verifies the OTP on our server. Signed out → signs in with the returned custom token. Signed in → links the number. */
    suspend fun verifyOtp(phone: String, otp: String): AuthOutcome {
        val a = auth ?: return AuthOutcome.Failed(AuthErrors.NOT_CONFIGURED)
        return when (val r = kotlinx.coroutines.withTimeoutOrNull(OTP_TIMEOUT_MS) { call { ApiClient.service.otpVerify(OtpVerifyBody(phone, otp)) } } ?: ApiResult.Err("TIMEOUT", AuthErrors.TIMED_OUT)) {
            is ApiResult.Err -> AuthOutcome.Failed(r.message)
            is ApiResult.Ok -> try {
                r.value.customToken?.let { withTimeout(30_000) { a.signInWithCustomToken(it).await() }; onSignedIn("phone") }
                if (r.value.linked) withTimeout(30_000) { a.currentUser?.reload()?.await() }
                AuthOutcome.Success
            } catch (e: TimeoutCancellationException) { AuthOutcome.Failed(AuthErrors.TIMED_OUT) }
            catch (e: Exception) { Log.w(TAG, "Phone sign-in failed", e); AuthOutcome.Failed(AuthErrors.firebase("phone", e)) }
        }
    }

    suspend fun refreshClaims() { runCatching { withTimeout(15_000) { auth?.currentUser?.getIdToken(true)?.await() } } }


    // FCM registration tokens are deprecated in favour of Installation IDs (firebase-messaging 25.1.2+) but remain supported.
    // Migration to register()/onRegistered is tracked in PRODUCTION_STATUS.md.
    @Suppress("DEPRECATION")
    suspend fun registerDevice() {
        if (!configured || currentUser == null) return
        val token = runCatching { withTimeout(20_000) { FirebaseMessaging.getInstance().token.await() } }.getOrNull() ?: return
        repeat(3) { attempt ->
            if (call { ApiClient.service.registerDevice(DeviceBody(token)) } is ApiResult.Ok) { prefs.setDeviceToken(token); return }
            delay(3_000L shl attempt)
        }
    }

    suspend fun signOut() {
        prefs.deviceToken()?.let { t -> runCatching { withTimeout(5_000) { call { ApiClient.service.removeDevice(t) } } } }
        prefs.clearSession()
        auth?.signOut()
    }

    /** Called after server-side deletion succeeded; the Firebase user no longer exists. */
    suspend fun localSignOutAfterDeletion() { prefs.clearSession(); auth?.signOut() }
}
