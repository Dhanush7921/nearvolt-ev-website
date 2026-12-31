package com.nearvolt.ev.ui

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
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** End-to-end flows on the real screens: driver request, host session, mode switch. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], application = NearVoltApp::class, qualifiers = "w393dp-h852dp-xhdpi")
class FlowTest : AppHarness() {
    private val here = Fix(LatLng(17.72, 83.30), 0f, false, "MVP Colony (test position)")
    private fun hosts(fix: Fix = here) = FindState(vehicleType = "car", connector = "TYPE2_AC", profileType = "car", profileConnector = "TYPE2_AC").withFix(fix)
        .copy(result = NearbyResponse(AreaRef("vizag", "Visakhapatnam"), listOf(FakeServer.HOST, FakeServer.BUSY_HOST), checkedAt = FakeServer.T0))

    // ---------- navigation ----------
    @Test fun driverTabsAndRoutesOpen() {
        server.requests = listOf(server.request("r1", "COMPLETED", path = arrayOf("ACCEPTED", "ARRIVED", "CHARGING", "COMPLETED")))
        server.alerts = listOf(AppNotification("n1", "request.accepted", "Request accepted", "Sample Host A accepted your request.", "r1", false, FakeServer.T0))
        launch(main()); waitText("Hello, Test"); shot("driver-home-no-location-light")
        tab("Activity"); waitText("Charging history"); waitText("Sample Host A"); shot("activity-light")
        tab("Alerts"); waitText("Request accepted"); shot("alerts-light")
        tab("Account"); waitText("driver@example.test"); shot("account-light")
        tap("Contact support"); waitText("Unsafe charging"); shot("support-light"); back()
        tab("Map"); waitText("Find charging near you"); shot("map-list-no-location-light")
        tab("Home"); tap("Emergency charging"); waitText("Emergency? Call 112"); shot("emergency-light"); back()
        scrollTo("EV catalogue"); tap("EV catalogue"); waitText("Comet EV", true); back()
        scrollTo("Garage"); tap("Garage"); waitText("My Garage", true); shot("garage-light"); back()
        scrollTo("Set your location"); tap("Set your location"); waitText("Location and areas")
    }

    // ---------- driver ----------
    @Test fun driverRequestsChargingAndFollowsItToCompletion() {
        val find = FindViewModel(); find.state.value = hosts()
        var opened: String? = null
        launch(main()) { v -> NearVoltTheme("light") { if (opened == null) { val o = androidx.compose.runtime.remember { androidx.compose.runtime.mutableStateOf<String?>(null) }
            if (o.value == null) FindScreen(v, null, { opened = it; o.value = it }, {}, find) else RequestScreen(o.value!!, {}, {}, {}) } else RequestScreen(opened!!, {}, {}, {}) } }
        waitText("Sample Host A"); shot("nearby-hosts-light")
        tap("Sample Host A"); waitText("Request emergency charging"); shot("host-details-light")
        rule.onAllNodesWithText("Request emergency charging").onLast().assertIsNotEnabled()          // both confirmations are still required
        rule.onAllNodes(isToggleable()).fetchSemanticsNodes().indices.forEach { i -> rule.onAllNodes(isToggleable())[i].performScrollTo().performClick() }
        rule.onAllNodesWithText("Request emergency charging").onLast().performScrollTo().assertIsEnabled().performClick()
        until("the new request to open") { opened == "r-new" }
        assertTrue("POST requests" in server.calls)
        waitText("Timeline"); shot("request-waiting-light")
        fun step(action: String) { server.transition("r-new", action) }
        step("accept"); reload(); waitText("Navigate with Google Maps"); waitText(server.pin.toList().joinToString("  ")); shot("request-accepted-light")
        tap("I have arrived"); waitText("Waiting for the host to start charging."); assertTrue("POST requests/r-new/transition" in server.calls)
        step("start"); reload(); waitText("Charging complete"); shot("request-charging-light")
        tap("Charging complete"); waitText("Submit"); assertEquals("COMPLETED", server.requests.first().status); shot("request-completed-light")
    }
    /** The screen polls every 15 s; tests move the clock instead of waiting. */
    private fun reload() { rule.mainClock.advanceTimeBy(16_000); rule.waitForIdle() }   // the screen polls every 15 s

    @Test fun browsingAnAreaNeverSendsARequest() {
        val find = FindViewModel(); find.state.value = hosts(Fix(LatLng(17.7, 83.3), 0f, true, "Visakhapatnam", browseRadiusKm = 25.0))
        launch(main()) { v -> NearVoltTheme("light") { FindScreen(v, null, { fail("must not open a request") }, {}, find) } }
        tap("Sample Host A"); waitText("You are browsing an area.", true); shot("host-details-browsing-light")
        rule.onAllNodesWithText("Request emergency charging").assertCountEquals(0)
        rule.runOnUiThread { find.create(FakeServer.HOST, null, 20) { } }; rule.waitForIdle()
        assertFalse("POST requests" in server.calls)
    }

    @Test fun busyHostCannotBeRequested() {
        val find = FindViewModel(); find.state.value = hosts()
        launch(main()) { v -> NearVoltTheme("light") { FindScreen(v, null, {}, {}, find) } }
        scrollTo("Sample Host B"); tap("Sample Host B"); waitText("This host is not taking requests right now.")
        rule.onAllNodesWithText("Request emergency charging").assertCountEquals(0)
    }

    @Test fun locationPermissionDeniedIsExplainedAndAreaStaysReachable() {
        val find = FindViewModel(); var area = 0
        launch(main()) { v -> NearVoltTheme("light") { FindScreen(v, null, {}, { area++ }, find) } }
        rule.runOnUiThread { find.locate() }                      // the real LocationHelper, without the permission
        waitText("Location permission is off. Enter your location manually instead."); shot("location-denied-light")
        tap("Set your location"); assertEquals(1, area)
    }

    // ---------- host ----------
    @Test fun hostGoesOnlineAndRunsASession() {
        server.me = server.me.copy(role = "host", capabilities = UserModes(host = true)); server.requests = listOf(server.request("r2", "REQUESTED", "host"))
        launch(main()); waitText("You are offline"); shot("host-dashboard-offline-light")
        rule.onNodeWithContentDescription("Accept charging requests").performClick(); waitText("You are online and can receive requests"); assertTrue(server.listing.available); shot("host-dashboard-online-light")
        scrollTo("Test Driver"); tap("Test Driver"); tap("Accept request"); waitText("Customer has arrived"); tap("Customer has arrived")
        tap("Start charging"); waitText("Enter session PIN"); shot("host-pin-light")
        rule.onNode(hasSetTextAction()).performTextInput("0000"); rule.onAllNodesWithText("Start charging").onLast().performClick(); waitText("That PIN is not correct.")
        assertEquals("ARRIVED", server.requests.first().status)
        tap("Start charging"); rule.onNode(hasSetTextAction()).performTextInput(server.pin); rule.onAllNodesWithText("Start charging").onLast().performClick()
        waitText("Charging complete"); assertEquals("CHARGING", server.requests.first().status); shot("host-session-light")
        tap("Charging complete"); until("the server state to change") { server.requests.first().status == "COMPLETED" }
        back(); tab("Listing"); waitText("Your charging listing", true, 8000); shot("host-listing-light")
        tab("Activity"); waitText("Charging history"); tab("Account"); waitText("driver@example.test")
    }

    @Test fun declinedAndCancelledRequestsShowWhereTheyStopped() {
        server.requests = listOf(server.request("r3", "REJECTED", path = arrayOf("REJECTED")))
        launch(main()) { NearVoltTheme("light") { RequestScreen("r3", {}, {}, {}) } }
        waitText("Find another host"); shot("request-declined-light")
        rule.onAllNodesWithText("Charging").assertCountEquals(0)      // steps that never happened are not listed
    }

    // ---------- mode switch ----------
    @Test fun modeSwitchEnablesHostOnTheSameAccount() {
        launch(main()); waitText("Hello, Test"); rule.onNodeWithText("Host").assertIsDisplayed()
        tap("Host"); waitText("Become a host"); shot("mode-switch-dialog-light"); tap("Turn on")
        waitText("Host dashboard"); assertTrue("POST me/capabilities" in server.calls); assertTrue(server.me.canHost)
        tap("Driver"); waitText("Hello, Test"); tap("Host"); waitText("Host dashboard")
    }
    @Test fun modeSwitchFollowsServerSupport() {
        val old = FakeServer.CONFIG.copy(capabilities = Capabilities())
        launch(main(config = old)); waitText("Hello, Test"); rule.onAllNodesWithText("Host").assertCountEquals(0)       // old server, one role: nothing to switch to
        server.me = server.me.copy(capabilities = UserModes(true, true)); rule.runOnUiThread { set(main(config = old)) }
        rule.waitForIdle(); rule.onNodeWithText("Host").assertIsDisplayed()                                            // both roles: always visible
    }
}
