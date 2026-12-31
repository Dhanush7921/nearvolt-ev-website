package com.nearvolt.ev.ui

import android.provider.Settings
import androidx.compose.ui.test.*
import com.nearvolt.ev.NearVoltApp
import com.nearvolt.ev.data.api.*
import com.nearvolt.ev.location.Fix
import com.nearvolt.ev.ui.screens.*
import com.nearvolt.ev.ui.theme.NearVoltTheme
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Startup states, sign-in and full-screen gates. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], application = NearVoltApp::class, qualifiers = "w393dp-h852dp-xhdpi")
class StartupTest : AppHarness() {
    private fun signIn(theme: String = "light", flags: Map<String, Boolean> = emptyMap(), err: String? = null) =
        AppState(loading = false, phase = Phase.SignIn, config = if (err == null) FakeServer.CONFIG.copy(featureFlags = flags) else null, theme = theme, configError = err)

    @Test fun signInFollowsPhoneFeatureFlag() {
        launch(signIn()); waitText("Continue with Google"); rule.onNodeWithText("Continue with email and password").assertExists(); shot("sign-in-light")
        rule.onNodeWithText("Continue with mobile number").assertIsNotEnabled(); rule.onNodeWithText("Phone sign-in is not enabled for this test build").assertExists()
        rule.runOnUiThread { set(signIn(flags = mapOf("phoneLogin" to true))) }; until("phone sign-in to open") { rule.onAllNodesWithText("Phone sign-in is not enabled for this test build").fetchSemanticsNodes().isEmpty() }
        rule.onNodeWithText("Continue with mobile number").assertIsEnabled(); shot("sign-in-phone-enabled-light")
        rule.onNodeWithText("Privacy", true).assertExists(); rule.onNodeWithText("Terms", true).assertExists()
        rule.runOnUiThread { set(signIn("dark")) }; rule.waitForIdle(); shot("sign-in-dark")
        tap("Continue with email and password"); waitText("Sign in with email"); shot("sign-in-email-dark")
    }
    @Test fun signInErrorsAreShown() {
        launch(signIn()); tap("Continue with email and password")
        rule.onAllNodes(hasSetTextAction())[0].performTextInput("driver@example.test"); rule.onAllNodes(hasSetTextAction())[1].performTextInput("wrong-pass1")
        tap("Sign in"); rule.waitUntil(8000) { rule.onAllNodes(hasText("not", true) or hasText("configured", true)).fetchSemanticsNodes().isNotEmpty() }; shot("sign-in-error-light")
    }
    @Test fun signInWorksOffline() { launch(signIn(err = "offline")); waitText("Can't reach NEARVOLT servers", true); rule.onNodeWithText("Continue with Google").assertExists(); shot("sign-in-offline-light") }
    @Test fun testBuildDetailsNameWhatIsMissing() {
        launch(signIn()); tap("Test build details"); waitText("com.nearvolt.ev.dev"); waitText("Missing. Add android/app/src/dev/google-services.json and rebuild"); waitText("SHA-1"); waitText("Off")
        waitText("Not started, because the Firebase file is missing"); shot("test-build-details-light")
        tap("Copy details"); val clip = rule.activity.getSystemService(android.content.ClipboardManager::class.java).primaryClip!!.getItemAt(0).text.toString()
        assertTrue(clip, clip.contains("Package: com.nearvolt.ev.dev") && clip.contains("App Check:")); tap("Done"); gone("Copy details")
    }
    @Test fun missingFirebaseFileIsExplained() { launch(AppState(loading = false, phase = Phase.NotConfigured, theme = "light")); waitText("App not configured"); tap("Test build details"); waitText("SHA-256") }
    @Test fun appCheckRefusalIsShownInFull() {
        launch(AppState(loading = false, phase = Phase.Error, theme = "light", message = "This copy of the app could not be verified (App Check token missing).\n\nAPP_CHECK_REQUIRED. Firebase App Check said: Error returned from API. code: 403 body: App attestation failed."))
        waitText("App attestation failed", true); rule.onNodeWithText("Test build details").performScrollTo().assertExists(); shot("app-check-refused-light")
    }
    @Test fun gates() {
        launch(AppState(loading = false, phase = Phase.UpdateRequired, theme = "light")); waitText("Update required"); shot("update-required-light")
        rule.runOnUiThread { set(AppState(loading = false, phase = Phase.Maintenance, theme = "light")) }; waitText("Under maintenance")
        rule.runOnUiThread { set(AppState(loading = false, phase = Phase.Error, theme = "dark", message = "Can't reach NEARVOLT servers. Check your internet connection and try again.")) }
        waitText("Try again"); shot("network-error-dark")
        rule.runOnUiThread { set(AppState(loading = true, phase = Phase.Loading, openingAccount = true, theme = "light")) }; rule.mainClock.advanceTimeBy(600); shot("startup-skeleton-light")
        rule.runOnUiThread { set(AppState(loading = true, phase = Phase.Loading, theme = "dark")) }; rule.mainClock.advanceTimeBy(900); shot("splash-dark")
        rule.runOnUiThread { set(AppState(loading = false, phase = Phase.Onboarding, theme = "light")) }; waitText("Skip"); shot("onboarding-light")
    }
}
