package com.nearvolt.ev.ui

import android.os.Looper
import com.google.firebase.FirebaseApp
import com.google.firebase.FirebaseOptions
import com.google.firebase.auth.FirebaseAuth
import com.nearvolt.ev.NearVoltApp
import com.nearvolt.ev.data.auth.AuthOutcome
import com.nearvolt.ev.data.auth.AuthRepository
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.CoroutineScope
import org.junit.Assert.*
import org.junit.Assume.assumeTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

/**
 * The app's real AuthRepository and Firebase library against the local Firebase Auth emulator. Skipped unless
 * FIREBASE_AUTH_EMULATOR_HOST is set (`firebase emulators:exec --only auth --project demo-nearvolt`). "demo-" projects can never reach a live one.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], application = NearVoltApp::class)
class EmailAuthEmulatorTest {
    private val host = System.getenv("FIREBASE_AUTH_EMULATOR_HOST").orEmpty()
    private lateinit var fb: FirebaseAuth
    private lateinit var repo: AuthRepository

    @Before fun up() {
        assumeTrue("Auth emulator is not running", host.startsWith("127.0.0.1:") || host.startsWith("localhost:"))
        val app = FirebaseApp.initializeApp(NearVoltApp.instance, FirebaseOptions.Builder().setProjectId("demo-nearvolt").setApplicationId("1:1:android:1").setApiKey("fake-key").build(), "emulator-${System.nanoTime()}")
        fb = FirebaseAuth.getInstance(app).apply { useEmulator("127.0.0.1", host.substringAfter(':').toInt()) }
        repo = AuthRepository(NearVoltApp.instance.container.prefs, fb)
    }
    private fun <T> run(block: suspend () -> T): T {
        val d = CoroutineScope(Dispatchers.Default).async { block() }
        val end = System.currentTimeMillis() + 40_000
        while (!d.isCompleted && System.currentTimeMillis() < end) { shadowOf(Looper.getMainLooper()).idle(); Thread.sleep(20) }
        assertTrue("Sign-in never finished", d.isCompleted)
        return d.getCompleted()
    }
    private fun failure(o: AuthOutcome) = (o as? AuthOutcome.Failed)?.message ?: throw AssertionError("Expected a failure, got $o")
    private val email = "driver${System.nanoTime()}@example.test"

    @Test fun registerThenSignInThenWrongPassword() {
        assertEquals(AuthOutcome.Success, run { repo.registerWithEmail(email, "Charge1234") })
        assertEquals(email, repo.currentUser?.email); assertTrue("A new account must confirm its email", repo.needsEmailVerification)
        fb.signOut(); assertNull(repo.currentUser)
        assertEquals(AuthOutcome.Success, run { repo.signInWithEmail(email, "Charge1234") }); assertEquals(email, repo.currentUser?.email)
        fb.signOut()
        failure(run { repo.signInWithEmail(email, "Wrong1234") }).let { println("WRONG PASSWORD -> $it"); assertTrue(it, it.contains("incorrect", true)); assertTrue(it, it.contains("Firebase said")) }
        assertNull(repo.currentUser)
        failure(run { repo.registerWithEmail(email, "Charge1234") }).let { println("DUPLICATE -> $it"); assertTrue(it, it.contains("already exists")) }
    }
    @Test fun unknownEmailIsVisible() = failure(run { repo.signInWithEmail("nobody$email", "Charge1234") }).let { println("UNKNOWN EMAIL -> $it"); assertTrue(it, it.contains("account", true)) }
    @Test fun unreachableFirebaseEndsWithAMessage() {
        val app = FirebaseApp.initializeApp(NearVoltApp.instance, FirebaseOptions.Builder().setProjectId("demo-nearvolt").setApplicationId("1:1:android:1").setApiKey("fake-key").build(), "dead-${System.nanoTime()}")
        val dead = AuthRepository(NearVoltApp.instance.container.prefs, FirebaseAuth.getInstance(app).apply { useEmulator("127.0.0.1", 9) })
        failure(run { dead.signInWithEmail(email, "Charge1234") }).let { println("NO SERVER -> $it"); assertTrue(it, it.contains("connection", true)) }
    }
}
