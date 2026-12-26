package com.nearvolt.ev.ui

import android.app.Application
import android.graphics.Bitmap
import android.graphics.Canvas
import androidx.activity.ComponentActivity
import androidx.compose.runtime.Composable
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.AndroidComposeTestRule
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.unit.Density
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.runtime.CompositionLocalProvider
import androidx.test.ext.junit.rules.ActivityScenarioRule
import com.nearvolt.ev.DiscoverySnapshot
import com.nearvolt.ev.NearVoltApp
import com.nearvolt.ev.data.api.*
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.KSerializer
import kotlinx.serialization.serializer
import mockwebserver3.Dispatcher
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import mockwebserver3.RecordedRequest
import mockwebserver3.SocketEffect
import okhttp3.MediaType.Companion.toMediaType
import org.junit.After
import org.junit.Before
import org.junit.Rule
import retrofit2.Retrofit
import retrofit2.converter.kotlinx.serialization.asConverterFactory
import java.io.File
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.TimeUnit

/** In-memory stand-in for the NEARVOLT API, speaking the app's own contract types. All names and figures are test data. */
class FakeServer {
    enum class Net { OK, SLOW, DOWN }
    @Volatile var net = Net.OK
    @Volatile var me = Me("u1", "Test Driver", "customer", email = "driver@example.test", vehicle = Vehicle("car", "Test EV", "TYPE2_AC"),
        consents = Consents("1.0", "1.0", true, true), capabilities = UserModes(driver = true))
    @Volatile var listing = HostListing("u1", "APPROVED", "Sample Host A", "1 Test Street, Test Area, Visakhapatnam", LatLng(17.72, 83.30),
        Equipment("AC", listOf("TYPE2_AC"), listOf("car"), 230.0, 32.0, "single", 7.2), photos = 2, documents = 1)
    @Volatile var requests: List<ChargeRequest> = emptyList()
    @Volatile var alerts: List<AppNotification> = emptyList()
    val calls = CopyOnWriteArrayList<String>()
    val pin = "4821"
    private val server = MockWebServer()

    fun start() { server.dispatcher = object : Dispatcher() { override fun dispatch(request: RecordedRequest) = handle(request) }; server.start(); pointApiAt(server.port) }
    /** Swaps the lazily built Retrofit service for one on this server's port; the app's own HTTP client (headers, retries) stays in use. */
    private fun pointApiAt(port: Int) {
        val service = Retrofit.Builder().baseUrl("http://localhost:$port/").client(ApiClient.http).addConverterFactory(NvJson.asConverterFactory("application/json".toMediaType())).build().create(ApiService::class.java)
        val lazy = ApiClient::class.java.getDeclaredField("service\$delegate").apply { isAccessible = true }.get(null)
        lazy.javaClass.getDeclaredField("_value").apply { isAccessible = true }.set(lazy, service)
        // The repository took its reference when the app started, before this server existed.
        com.nearvolt.ev.data.repo.NearVoltRepository::class.java.getDeclaredField("api").apply { isAccessible = true }.set(NearVoltApp.instance.container.repo, service)
    }
    fun stop() = server.close()

    private inline fun <reified T> ok(v: T): MockResponse {
        val ser: KSerializer<Envelope<T>> = serializer()
        val b = MockResponse.Builder().code(200).addHeader("Content-Type", "application/json").body(NvJson.encodeToString(ser, Envelope(true, v)))
        if (net == Net.SLOW) b.headersDelay(2500, TimeUnit.MILLISECONDS)
        return b.build()
    }
    private fun err(http: Int, code: String, msg: String) = MockResponse.Builder().code(http).addHeader("Content-Type", "application/json").body("""{"ok":false,"error":{"code":"$code","message":"$msg"}}""").build()

    fun request(id: String, status: String, role: String = "customer", vararg path: String) = ChargeRequest(id, status, role, "h1", "Sample Host A", "TYPE2_AC", "car", straightLineKm = 1.4,
        createdAt = T0, history = (listOf("REQUESTED") + path).distinct().mapIndexed { i, s -> HistoryEvent(null, s, "test", "2026-12-26T09:0$i:00Z") }, customerName = "Test Driver", batteryPercent = 12, urgent = true)

    private val next = mapOf("accept" to "ACCEPTED", "reject" to "REJECTED", "arrive" to "ARRIVED", "start" to "CHARGING", "complete" to "COMPLETED", "cancel" to "CANCELLED", "dispute" to "DISPUTED")
    fun transition(id: String, action: String): ChargeRequest {
        val r = requests.first { it.id == id }; val to = next.getValue(action)
        val u = r.copy(status = to, history = r.history + HistoryEvent(r.status, to, "test", "2026-12-26T09:1${r.history.size}:00Z"),
            hostLocation = if (to in setOf("ACCEPTED", "ARRIVED", "CHARGING") && r.role == "customer") HostLocation(17.72, 83.3, "1 Test Street, Test Area, Visakhapatnam", "https://maps.google.com/?q=17.72,83.3") else null,
            pin = if (to in setOf("ACCEPTED", "ARRIVED") && r.role == "customer") pin else null, pinStatus = if (to in setOf("ACCEPTED", "ARRIVED")) "ACTIVE" else null)
        requests = requests.map { if (it.id == id) u else it }; return u
    }

    private fun handle(q: RecordedRequest): MockResponse {
        val path = q.url.encodedPath.removePrefix("/api/v1/"); val body = q.body?.utf8().orEmpty()
        calls += "${q.method} $path"
        if (net == Net.DOWN) return MockResponse.Builder().onResponseStart(SocketEffect.CloseSocket()).build()
        return when {
            path == "public/config" -> ok(CONFIG)
            path == "me" -> ok(me)
            path == "me/profile" -> ok(me)
            path == "me/capabilities" -> { val c = NvJson.decodeFromString<CapabilityBody>(body).capability; val m = me.capabilities!!
                me = me.copy(capabilities = if (c == "host") m.copy(host = true) else m.copy(driver = true)); ok(CapabilityResult(me.capabilities!!, true)) }
            path == "me/notifications" -> ok(Page(alerts))
            path == "me/notifications/read-all" -> { alerts = alerts.map { it.copy(read = true) }; ok(Ack()) }
            path == "hosts/me" -> ok(listing)
            path == "hosts/me/availability" -> { val a = NvJson.decodeFromString<AvailabilityBody>(body); listing = listing.copy(available = a.available, availableUntil = a.until); ok(Ack(available = a.available)) }
            path == "requests" && q.method == "POST" -> { val b = NvJson.decodeFromString<CreateRequestBody>(body); val r = request("r-new", "REQUESTED").copy(hostId = b.hostId, batteryPercent = b.batteryPercent); requests = listOf(r) + requests; ok(r) }
            path == "requests" -> ok(Page(requests.filter { it.role == if (q.url.queryParameter("as") == "host") "host" else "customer" }
                .filter { q.url.queryParameter("status") != "active" || it.status in setOf("REQUESTED", "ACCEPTED", "ARRIVED", "CHARGING") }))
            path.endsWith("/transition") -> { val t = NvJson.decodeFromString<TransitionBody>(body)
                if (t.action == "start" && t.pin != pin) err(422, "PIN_INVALID", "That PIN is not correct.") else ok(transition(path.split('/')[1], t.action)) }
            path.endsWith("/feedback") -> { val id = path.split('/')[1]; requests = requests.map { if (it.id == id) it.copy(feedbackGiven = true) else it }; ok(Ack(saved = true)) }
            path.startsWith("requests/") -> requests.firstOrNull { it.id == path.substringAfter('/') }?.let { ok(it) } ?: err(404, "NOT_FOUND", "Not found.")
            path == "support/tickets" && q.method == "POST" -> ok(TicketCreated("t1", "normal"))
            path == "support/tickets" -> ok(Page(emptyList<Ticket>()))
            else -> err(404, "NOT_FOUND", "No route $path")
        }
    }
    companion object {
        const val T0 = "2026-12-26T09:00:00Z"
        val CONFIG = PublicConfig(serviceAreas = listOf(ServiceArea("vizag", "Visakhapatnam", LatLng(17.7, 83.3), 25.0)), capabilities = Capabilities(2, sessionPin = true, batteryPercent = true, dualRole = true, socketGate = true))
        val HOST = HostSummary("h1", "Sample Host A", 1.4, listOf("TYPE2_AC"), listOf("car"), 7.2, "AC", "single", bookableNow = true, openNow = true, rating = Rating(4.6, 12), availabilityUpdatedAt = T0)
        val BUSY_HOST = HOST.copy(hostId = "h2", displayName = "Sample Host B", straightLineKm = 3.2, bookableNow = false, rating = null)
    }
}

/** Runs the real app classes (NearVoltApp, AppViewModel, screens, Retrofit client) against [FakeServer]. No request leaves the machine. */
abstract class AppHarness {
    @get:Rule val rule: AndroidComposeTestRule<ActivityScenarioRule<ComponentActivity>, ComponentActivity> = createAndroidComposeRule<ComponentActivity>()
    val server = FakeServer()
    lateinit var vm: AppViewModel

    @Before fun up() {
        check(com.nearvolt.ev.BuildConfig.API_BASE_URL.startsWith("http://localhost")) { "Tests must not be built against a hosted API" }
        server.start()
        val c = NearVoltApp.instance.container
        runBlocking { c.prefs.setUiMode(null); c.prefs.setTheme("system"); c.prefs.setLowData(true); c.accountStore.wipe("u1"); c.accountStore.update("u1") { it.copy(seenIntro13 = true) } }
        c.discovery.value = DiscoverySnapshot()
        com.nearvolt.ev.ui.screens.CompareTray.ids.value = emptyList()
    }
    @After fun down() { runCatching { server.stop() } }

    /** Firebase is absent here, so the signed-in state that Firebase would lead to is set directly. */
    fun set(s: AppState) { @Suppress("UNCHECKED_CAST") (AppViewModel::class.java.getDeclaredField("_state").apply { isAccessible = true }.get(vm) as MutableStateFlow<AppState>).value = s }
    fun main(theme: String = "light", config: PublicConfig? = FakeServer.CONFIG) = AppState(loading = false, phase = Phase.Main, config = config, me = server.me, theme = theme)

    fun launch(state: AppState, fontScale: Float = 1f, content: @Composable (AppViewModel) -> Unit = { NearVoltRoot(it) }) {
        rule.runOnUiThread { vm = AppViewModel() }
        rule.waitUntil(5000) { org.robolectric.Shadows.shadowOf(android.os.Looper.getMainLooper()).idle(); vm.state.value.phase == Phase.NotConfigured }
        runBlocking { NearVoltApp.instance.container.prefs.setTheme(state.theme) }     // the app re-reads the saved theme
        rule.runOnUiThread { set(state) }
        ServerCapabilities.current = state.config?.capabilities ?: Capabilities()
        rule.setContent { val d = LocalDensity.current; CompositionLocalProvider(LocalDensity provides Density(d.density, fontScale)) { content(vm) } }
    }

    fun waitText(t: String, substring: Boolean = false, ms: Long = 8000) = until("\"$t\" to appear", ms) { rule.onAllNodesWithText(t, substring).fetchSemanticsNodes().isNotEmpty() }
    /** Waits, and on failure says what was on screen and which calls reached the server. */
    fun until(what: String, ms: Long = 8000, done: () -> Boolean) = try { rule.waitUntil(what, ms) { org.robolectric.Shadows.shadowOf(android.os.Looper.getMainLooper()).idleFor(250, TimeUnit.MILLISECONDS); done() } } catch (e: androidx.compose.ui.test.ComposeTimeoutException) {
        val seen = rule.onAllNodes(androidx.compose.ui.test.SemanticsMatcher.keyIsDefined(androidx.compose.ui.semantics.SemanticsProperties.Text)).fetchSemanticsNodes().map { it.config[androidx.compose.ui.semantics.SemanticsProperties.Text].joinToString("") }
        throw AssertionError("Waited $ms ms for $what. On screen: $seen. Calls: ${server.calls.takeLast(12)}. Mode: ${vm.state.value.uiMode}/${vm.state.value.hostMode}", e)
    }
    /** Bottom bar tab: the last node with this label, since screens may use the same word in a filter. */
    fun tab(t: String) { waitText(t); rule.onAllNodesWithText(t).onLast().performClick(); rule.waitForIdle() }
    fun gone(t: String) = until("\"$t\" to go") { rule.onAllNodesWithText(t).fetchSemanticsNodes().isEmpty() }
    fun tap(t: String) { waitText(t); val n = rule.onAllNodesWithText(t).onFirst(); runCatching { n.performScrollTo() }; n.performClick(); rule.waitForIdle() }
    /** Lists build rows as they scroll, so this also waits for rows that arrive with the network reply. */
    fun scrollTo(t: String, substring: Boolean = false) = until("\"$t\" to be reachable by scrolling") { runCatching { scrollOnce(t, substring) }.isSuccess }
    private fun scrollOnce(t: String, substring: Boolean) { rule.onAllNodes(hasScrollToNodeAction() and !hasAnyAncestor(hasScrollToNodeAction())).onFirst().performScrollToNode(hasText(t, substring)); rule.waitForIdle() }
    fun back() { rule.runOnUiThread { rule.activity.onBackPressedDispatcher.onBackPressed() }; rule.waitForIdle() }

    fun shot(name: String) {
        rule.waitForIdle()
        val root = rule.onAllNodes(isRoot()).fetchSemanticsNodes().size
        val views = mutableListOf(rule.activity.window.decorView)
        if (root > 1) views += org.robolectric.shadows.ShadowDialog.getLatestDialog()?.window?.decorView ?: views.first()
        rule.runOnUiThread {
            val v = views.first(); val b = Bitmap.createBitmap(v.width, v.height, Bitmap.Config.ARGB_8888); val c = Canvas(b)
            views.distinct().forEachIndexed { i, x -> if (i > 0) c.drawColor(0x66000000); val s = c.save(); if (i > 0 && x.width < v.width) c.translate((v.width - x.width) / 2f, (v.height - x.height) / 2f); x.draw(c); c.restoreToCount(s) }
            File("build/phase1-shots").apply { mkdirs() }.resolve("$name.png").outputStream().use { b.compress(Bitmap.CompressFormat.PNG, 100, it) }
        }
    }
}
