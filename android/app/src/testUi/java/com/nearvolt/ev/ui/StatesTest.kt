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

/** Catalogue, location and areas, and what each screen does on a slow or missing network. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], application = NearVoltApp::class, qualifiers = "w393dp-h852dp-xhdpi")
class StatesTest : AppHarness() {
    // ---------- catalogue ----------
    @Test fun catalogueSearchFiltersVariantsAndGarage() {
        launch(main()); waitText("Hello, Test"); scrollTo("EV catalogue"); tap("EV catalogue"); waitText("models ·", true); shot("catalogue-light")
        rule.onNode(hasSetTextAction()).performTextInput("tiago"); waitText("1 models", true); rule.onNodeWithText("Tiago.ev").assertIsDisplayed()
        tap("Tiago.ev"); waitText("Variant 1 of 4"); shot("vehicle-detail-light")
        rule.onNodeWithContentDescription("Next variant").performClick(); waitText("Variant 2 of 4")
        assertTrue(rule.onAllNodesWithText("Not publicly stated").fetchSemanticsNodes().isNotEmpty())                  // no motor output in the source data
        tap("Save to My Garage"); waitText("Save"); rule.onAllNodesWithText("Save").onLast().performClick(); waitText("Added to My Garage on this device.")
        tap("Ask VOLT"); rule.waitForIdle(); shot("ask-volt-light"); rule.runOnUiThread { VoltController.close() }; rule.waitForIdle(); back()
        waitText("1 models", true); rule.onNodeWithContentDescription("Clear all").performClick()
        listOf("Scooters" to "No scooters listed yet", "Motorcycles" to "No motorcycles listed yet", "Electric cycles" to "No electric cycles listed yet").forEach { (t, e) -> tap(t); waitText(e) }
        shot("catalogue-cycles-empty-light"); tap("Cars"); tap("MG"); scrollTo("ZS EV"); rule.onAllNodesWithText("Tiago.ev").assertCountEquals(0)
    }

    // ---------- location and areas ----------
    @Test fun areaSelectorListsOnlyServerAreas() {
        val area = FindViewModel()
        launch(main()) { v -> NearVoltTheme("light") { AreaScreen(v, {}, {}, area) } }
        waitText("Live"); shot("areas-light"); rule.onAllNodesWithText("Coming soon").assertCountEquals(0)
        tap("Visakhapatnam"); assertTrue(area.state.value.fix!!.browseOnly)
        rule.onNode(hasSetTextAction()).performTextInput("Hyderabad"); waitText("No live area has this name.", true)
        rule.runOnUiThread { area.state.value = area.state.value.withFix(Fix(LatLng(17.38, 78.48), 0f, false, "Hyderabad")).copy(result = NearbyResponse(null), locationIssue = "OUTSIDE") }
        waitText("Coming soon"); shot("area-coming-soon-light")
    }
    @Test fun areaSelectorWithoutConfigSaysSo() {
        launch(main(config = null)) { v -> NearVoltTheme("light") { AreaScreen(v, {}, {}) } }
        waitText("Service areas couldn't be loaded. Check your connection."); rule.onAllNodesWithText("Live").assertCountEquals(0)
    }

    // ---------- network ----------
    @Test fun slowNetworkShowsSkeletonThenContent() {
        server.net = FakeServer.Net.SLOW; server.requests = listOf(server.request("r1", "COMPLETED"))
        launch(main()) { NearVoltTheme("light") { HistoryScreen("customer", {}) } }
        rule.onNodeWithText("Charging history").assertIsDisplayed()                                                   // title and filters are usable at once
        rule.onAllNodesWithText("No charging history yet").assertCountEquals(0); shot("history-skeleton-light")
        waitText("Sample Host A")
    }
    @Test fun noNetworkShowsErrorAndRetryRecovers() {
        server.net = FakeServer.Net.DOWN; server.requests = listOf(server.request("r1", "COMPLETED"))
        launch(main()) { NearVoltTheme("light") { HistoryScreen("customer", {}) } }
        waitText("Try again"); shot("history-offline-light"); server.net = FakeServer.Net.OK; tap("Try again"); waitText("Sample Host A")
    }
    @Test fun offlineHomeStillOffersEmergencyCalling() {
        server.net = FakeServer.Net.DOWN; launch(main()); waitText("You are offline. Emergency calling, your garage and VOLT still work."); shot("driver-home-offline-light")
        tap("Emergency charging"); waitText("Emergency? Call 112")
    }
    @Test fun hostDashboardOfflineRetryRecovers() {
        server.net = FakeServer.Net.DOWN; launch(main()) { v -> NearVoltTheme("light") { HostDashboard(openRequest = {}, openListing = {}, openHistory = {}, app = v) } }
        waitText("Try again"); shot("host-dashboard-error-light"); server.net = FakeServer.Net.OK; tap("Try again"); waitText("You are offline")
    }
}
