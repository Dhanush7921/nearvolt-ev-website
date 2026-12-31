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

/** Every main screen across phone sizes, themes, large text and reduced motion. */
abstract class Tour : AppHarness() {
    /** Opens every main screen in one configuration. A crash, a missing title or an unreachable primary action fails the test. */
    protected fun tour(tag: String, theme: String, font: Float = 1f) {
        server.requests = listOf(server.request("r1", "CHARGING", path = arrayOf("ACCEPTED", "ARRIVED", "CHARGING")), server.request("r2", "REQUESTED", "host"))
        server.me = server.me.copy(capabilities = UserModes(true, true))
        launch(main(theme), font); waitText("Hello, Test"); waitText("You have an active request"); shot("$tag-home")
        tap("You have an active request"); waitText("Timeline"); shot("$tag-request"); back()
        tab("Account"); waitText("driver@example.test"); shot("$tag-account"); tab("Home")
        scrollTo("EV catalogue"); shot("$tag-home-lower"); tap("EV catalogue"); waitText("EV catalogue"); scrollTo("models ·", true); shot("$tag-catalogue"); scrollTo("Curvv.ev"); tap("Curvv.ev"); waitText("Variant 1 of 2"); shot("$tag-vehicle"); back(); back()
        scrollTo("Set your location"); tap("Set your location"); waitText("Location and areas"); shot("$tag-area"); back()
        scrollTo("Host"); tap("Host"); waitText("Host dashboard"); scrollTo("Test Driver"); shot("$tag-host"); tab("Listing"); waitText("Location"); shot("$tag-listing")
        rule.runOnUiThread { set(AppState(loading = false, phase = Phase.SignIn, config = FakeServer.CONFIG, theme = theme)) }; waitText("Continue with Google"); tap("Continue with Google"); shot("$tag-sign-in")
    }
}

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], application = NearVoltApp::class, qualifiers = "w393dp-h852dp-xhdpi")
class LookTest : Tour() {
    private val hosts = FindState(vehicleType = "car", connector = "TYPE2_AC", profileType = "car", profileConnector = "TYPE2_AC").withFix(Fix(LatLng(17.72, 83.3), 0f, false, "Test position"))
        .copy(result = NearbyResponse(AreaRef("vizag", "Visakhapatnam"), listOf(FakeServer.HOST, FakeServer.BUSY_HOST), checkedAt = FakeServer.T0))

    @Test fun normalPhoneLargeFont() = tour("normal-light-font150", "light", 1.5f)
    @Test fun reducedMotion() {
        Settings.Global.putFloat(RuntimeEnvironment.getApplication().contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 0f)
        tour("reduced-motion", "light")
    }
    @Test fun findDark() {
        val find = FindViewModel(); find.state.value = hosts
        launch(main("dark")) { v -> NearVoltTheme("dark") { androidx.compose.material3.Surface { FindScreen(v, null, {}, {}, find) } } }
        waitText("Sample Host A"); shot("nearby-hosts-dark"); tap("Sample Host A"); waitText("Request emergency charging"); shot("host-details-dark")
    }
}

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], application = NearVoltApp::class, qualifiers = "w393dp-h852dp-xhdpi")
class DarkAndSmallLookTest : Tour() {
    @Test fun normalPhoneDark() = tour("normal-dark", "dark")
    @Test @Config(qualifiers = "w320dp-h568dp-xhdpi") fun smallPhoneLight() = tour("small-light", "light")
    @Test @Config(qualifiers = "w320dp-h568dp-xhdpi") fun smallPhoneDarkLargeFont() = tour("small-dark-font200", "dark", 2f)
}
