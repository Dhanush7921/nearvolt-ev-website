package com.nearvolt.ev.ui.screens

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import com.nearvolt.ev.NearVoltApp
import com.nearvolt.ev.R
import com.nearvolt.ev.data.api.*
import com.nearvolt.ev.data.prefs.LocalAccountData
import com.nearvolt.ev.data.prefs.LocalRules
import com.nearvolt.ev.location.Fix
import com.nearvolt.ev.location.LocationResult
import com.nearvolt.ev.ui.AppViewModel
import com.nearvolt.ev.ui.components.*
import com.nearvolt.ev.ui.theme.NvSize
import com.nearvolt.ev.ui.theme.NvSpace
import com.nearvolt.ev.util.Labels
import com.nearvolt.ev.util.Links
import com.nearvolt.ev.util.Time
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.Job
import kotlinx.coroutines.isActive
import java.util.UUID

data class FindState(
    val fix: Fix? = null, val locating: Boolean = false, val locationIssue: String? = null, // DENIED | OFF | UNAVAILABLE | MANUAL_FAILED | OUTSIDE
    val loading: Boolean = false, val result: NearbyResponse? = null, val error: ApiResult.Err? = null,
    val vehicleType: String? = null, val connector: String? = null, val radiusKm: Double = 10.0, val exclude: List<String> = emptyList(),
    val active: ChargeRequest? = null, val creating: Boolean = false, val createError: String? = null,
    /** The user's own profile vehicle. Requests always use the user's vehicle, never a value copied from the host. */
    val profileType: String? = null, val profileConnector: String? = null,
) {
    val requestType get() = vehicleType ?: profileType
    val requestConnector get() = connector ?: profileConnector
    /** Browsing an area searches its whole radius; coming back to a real position restores the default radius. */
    fun withFix(f: Fix) = copy(fix = f, locating = false, radiusKm = f.browseRadiusKm ?: if (fix?.browseOnly == true) 10.0 else radiusKm)
}

class FindViewModel : ViewModel() {
    private val c = NearVoltApp.instance.container
    val state = MutableStateFlow(FindState())
    private var createKey: String? = null
    private var searchJob: Job? = null
    private var initialized = false

    fun init(me: Me?, exclude: String?, loadActiveRequests: Boolean = true) {
        if (!initialized) {
            state.update { it.copy(vehicleType = me?.vehicle?.type, connector = me?.vehicle?.connector, profileType = me?.vehicle?.type, profileConnector = me?.vehicle?.connector) }
            initialized = true
        }
        exclude?.let { e -> state.update { it.copy(exclude = e.split(',').filter(String::isNotBlank)) } }
        if (loadActiveRequests) loadActive()
    }
    fun loadActive() = viewModelScope.launch {
        (c.repo.requests("customer", activeOnly = true) as? ApiResult.Ok)?.let { r -> state.update { it.copy(active = r.value.items.firstOrNull()) } }
    }
    fun locate() = viewModelScope.launch {
        if (state.value.locating) return@launch
        state.update { it.copy(locating = true, locationIssue = null) }
        when (val r = c.location.current()) {
            is LocationResult.Found -> { state.update { it.withFix(r.fix) }; c.discovery.update { it.copy(fix = r.fix, nearby = null, at = 0) }; search() }
            LocationResult.PermissionDenied -> state.update { it.copy(locating = false, locationIssue = "DENIED") }
            LocationResult.ServicesOff -> state.update { it.copy(locating = false, locationIssue = "OFF") }
            LocationResult.Unavailable -> state.update { it.copy(locating = false, locationIssue = "UNAVAILABLE") }
        }
    }
    fun manual(input: String) = viewModelScope.launch {
        if (state.value.locating) return@launch
        state.update { it.copy(locating = true, locationIssue = null) }
        val f = kotlinx.coroutines.withTimeoutOrNull(15_000) { c.location.resolveManual(input) }
        if (f == null) state.update { it.copy(locating = false, locationIssue = "MANUAL_FAILED") } else {
            state.update { it.withFix(f) }; c.discovery.update { it.copy(fix = f, nearby = null, at = 0) }
            c.auth.currentUser?.uid?.let { uid -> c.accountStore.update(uid) { d -> com.nearvolt.ev.data.prefs.LocalRules.addRecent(d, input, System.currentTimeMillis()) } }
            search()
        }
    }
    /** Looks around a live service area from its centre. Such a position is never sent to a host as the driver's location (see [create]). */
    fun browse(area: ServiceArea) {
        if (state.value.locating) return
        val f = Fix(area.center, 0f, true, area.name, browseRadiusKm = area.radiusKm.coerceIn(1.0, 50.0))
        state.update { it.withFix(f).copy(locationIssue = null) }
        c.discovery.update { it.copy(fix = f, nearby = null, at = 0) }
        search()
    }
    fun setFilters(vehicleType: String?, connector: String?) { state.update { it.copy(vehicleType = vehicleType, connector = connector?.ifBlank { null }) }; search() }
    /** Apply server-side filters atomically and perform one search. */
    fun applyMapFilters(vehicleType: String?, connector: String?, radiusKm: Double) {
        state.update { it.copy(vehicleType = vehicleType, connector = connector?.ifBlank { null }, radiusKm = radiusKm.coerceIn(1.0, 50.0)) }
        search()
    }
    fun search(): Job {
        searchJob?.cancel()
        val job = viewModelScope.launch {
            val s = state.value
            val fix = s.fix ?: return@launch
            val uid = c.auth.currentUser?.uid ?: return@launch
            state.update { it.copy(loading = true, error = null, result = null) }
            c.discovery.update { if (it.fix == fix) it.copy(nearby = null, at = 0) else it }
            val r = c.repo.nearby(fix.point, s.radiusKm, s.connector, s.vehicleType, s.exclude)
            if (!isActive || c.auth.currentUser?.uid != uid) return@launch
            when (r) {
                is ApiResult.Ok -> {
                    state.update { it.copy(loading = false, result = r.value, locationIssue = if (r.value.serviceArea == null) "OUTSIDE" else null) }
                    c.discovery.update { if (it.fix == fix) it.copy(nearby = r.value, at = System.currentTimeMillis()) else it }
                }
                is ApiResult.Err -> state.update { it.copy(loading = false, error = r) }
            }
        }
        searchJob = job
        return job
    }
    fun create(host: HostSummary, note: String?, battery: Int?, socketConfirmed: Boolean = false, onCreated: (String) -> Unit) = viewModelScope.launch {
        val s = state.value
        val fix = s.fix ?: return@launch
        if (fix.browseOnly) { state.update { it.copy(createError = "Set your actual location first, so the host knows how far away you are.") }; return@launch }
        val type = s.requestType; val conn = s.requestConnector
        when (val g = com.nearvolt.ev.catalogue.RequestGate.evaluate(type, conn, host.connectors, host.vehicleTypes, host.powerKw, host.phase, host.dedicatedCircuit, host.currentA, null)) {
            is com.nearvolt.ev.catalogue.RequestGate.Blocked -> { state.update { it.copy(createError = "This request can't be authorized (${g.reason.name.lowercase().replace('_', ' ')}).") }; return@launch }
            is com.nearvolt.ev.catalogue.RequestGate.NeedsConfirmation -> if (!socketConfirmed) { state.update { it.copy(createError = "Confirm your portable charger is rated for this socket.") }; return@launch }
            else -> {}
        }
        if (type == null || conn == null) return@launch
        val key = createKey ?: UUID.randomUUID().toString().also { createKey = it }
        state.update { it.copy(creating = true, createError = null) }
        // Wall-socket confirmation is only sent to servers that understand it (strict schemas reject unknown fields).
        val sendSocket = socketConfirmed && conn in com.nearvolt.ev.catalogue.RequestGate.SOCKET_RATING && com.nearvolt.ev.data.api.ServerCapabilities.current.socketGate
        val body = CreateRequestBody(host.hostId, type, conn, fix.point, true, note?.ifBlank { null }, battery, socketConfirmation = if (sendSocket) true else null)
        when (val r = c.repo.createRequest(body, key)) {
            is ApiResult.Ok -> { createKey = null; state.update { it.copy(creating = false, active = r.value) }; onCreated(r.value.id) }
            is ApiResult.Err -> { if (r.code != "OFFLINE") createKey = null; state.update { it.copy(creating = false, createError = r.message) }; if (r.code == "HOST_UNAVAILABLE") search() }
        }
    }
    fun clearCreateError() = state.update { it.copy(createError = null) }
    /** Server accepts 0.5–50 km (nearbyQuery schema); the UI clamps to that range. */
    fun setRadius(km: Double) { state.update { it.copy(radiusKm = km.coerceIn(1.0, 50.0)) }; search() }
    /** Reuse the session's last fix (in-memory only) so Map/Home/Emergency don't re-ask for GPS on every visit. */
    fun adoptCachedFix(allowBrowse: Boolean = true) {
        val snap = c.discovery.value
        if (snap.fix != null && state.value.fix != snap.fix && (allowBrowse || !snap.fix.browseOnly)) {
            state.update { it.withFix(snap.fix).copy(result = null, locating = it.locating) }
            search()
        }
    }
}

/** Host list for the chosen place. The map/list switch lives on the Map tab; this list also serves "find another host" with [exclude]. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun FindScreen(app: AppViewModel, exclude: String?, openRequest: (String) -> Unit, openArea: () -> Unit = {}, vm: FindViewModel = viewModel()) {
    val appState by app.state.collectAsStateWithLifecycle()
    val s by vm.state.collectAsStateWithLifecycle()
    val ctx = LocalContext.current
    var selected by remember { mutableStateOf<HostSummary?>(null) }
    LaunchedEffect(exclude) { vm.init(appState.me, exclude); vm.adoptCachedFix() }
    LaunchedEffect(s.fix) { if (selected != null) { selected = null; vm.clearCreateError() } }
    val locate = rememberLocate(vm)

    PullToRefreshBox(isRefreshing = s.loading && s.result != null, onRefresh = { vm.search(); vm.loadActive() }, modifier = Modifier.fillMaxSize()) {
        LazyColumn(Modifier.fillMaxSize().ambient(), contentPadding = PaddingValues(start = NvSpace.screen, end = NvSpace.screen, top = NvSpace.screen, bottom = NvSpace.scrollEnd), verticalArrangement = Arrangement.spacedBy(NvSpace.md)) {
            item(key = "head") {
                Text(stringResource(R.string.find_title), style = MaterialTheme.typography.headlineMedium)
                Text(stringResource(R.string.find_subtitle), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            s.active?.let { a -> item(key = "active") { ActiveRequestCard(a) { openRequest(a.id) } } }
            item(key = "where") {
                LocationBar(s.fix, s.result, s.locating, openArea)
                LocationIssue(s.locationIssue)
            }
            if (s.fix != null) item(key = "filters") { Filters(s, vm) }
            when {
                s.fix == null -> item(key = "start") { GlassCard { CenterState(Icons.Outlined.MyLocation, stringResource(R.string.find_start_title), stringResource(R.string.find_start_body), stringResource(R.string.find_use_location), { if (!s.locating) locate() }, Tone.Info) } }
                s.error != null -> item(key = "error") { GlassCard { ErrorState(s.error!!) { vm.search() } } }
                s.result == null -> item(key = "skeleton") { SkeletonList(3) }
                s.result!!.items.isEmpty() && s.locationIssue != "OUTSIDE" -> item(key = "empty") { GlassCard { EmptyState(stringResource(R.string.find_empty_title), stringResource(R.string.find_empty_body)) } }
                else -> s.result?.let { r ->
                    r.items.firstOrNull { it.bookableNow }?.let { n -> item(key = "sos") { EmergencyButton(stringResource(R.string.emergency_nearest_found), enabled = true, loading = false) { selected = n } } }
                    item(key = "fresh") { Text(stringResource(R.string.find_checked_at, Time.ago(r.checkedAt)) + " · " + stringResource(R.string.find_straight_line_note), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant) }
                    if (r.items.any { it.approxArea != null }) item(key = "map") {
                        HostMap(r.items, s.fix?.takeIf { !it.browseOnly }?.point, selected?.hostId, isDarkSurface(), onSelect = { selected = it })
                    }
                    itemsIndexed(r.items, key = { _, h -> h.hostId }) { i, h -> Box(Modifier.animateItem().entrance(i)) { HostCard(h) { selected = h } } }
                }
            }
            item(key = "112") { SecondaryButton(stringResource(R.string.emergency_call), { Links.dial(ctx, Links.EMERGENCY) }, icon = Icons.Outlined.Call) }
        }
    }
    selected?.let { h -> HostDetailSheet(app, vm, h, openRequest) { selected = null; vm.clearCreateError() } }
}

/** The driver's open request, shown first wherever it matters. */
@Composable
internal fun ActiveRequestCard(a: ChargeRequest, onClick: () -> Unit) {
    GlassCard(onClick = onClick, accent = true, modifier = Modifier.sharedElement("req-${a.id}")) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            LeadingBadge(Icons.Outlined.ElectricBolt, RequestText.tone(a.status), NvSize.badgeLg); Spacer(Modifier.width(NvSpace.md))
            Column(Modifier.weight(1f)) {
                Text(stringResource(R.string.find_active_request), style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                Text(a.hostName, style = MaterialTheme.typography.titleMedium, maxLines = 2, overflow = TextOverflow.Ellipsis)
                Text(RequestText.status(a.status), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.primary)
            }
            Icon(Icons.Outlined.ChevronRight, null)
        }
    }
}

/** Host details and the request form, shared by Home, Find, Map and Emergency so every entry point follows the same checks. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun HostDetailSheet(app: AppViewModel, vm: FindViewModel, h: HostSummary, openRequest: (String) -> Unit, onDismiss: () -> Unit) {
    val appState by app.state.collectAsStateWithLifecycle()
    val s by vm.state.collectAsStateWithLifecycle()
    val c = NearVoltApp.instance.container
    val uid = appState.me?.uid
    val local by remember(uid) { if (uid != null) c.accountStore.data(uid) else flowOf(LocalAccountData()) }.collectAsStateWithLifecycle(LocalAccountData())
    val scope = rememberCoroutineScope()
    val locate = rememberLocate(vm)
    ModalBottomSheet(onDismissRequest = onDismiss, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true), containerColor = MaterialTheme.colorScheme.surface) {
        val batteryOk = appState.config?.capabilities?.batteryPercent == true
        HostDetail(h, s, batteryOk, favourite = local.favourites.any { it.hostId == h.hostId },
            onFavourite = uid?.let { u -> { scope.launch { c.accountStore.update(u) { d -> LocalRules.toggleFavourite(d, h.hostId, h.displayName, System.currentTimeMillis()) } } } },
            onLocate = locate, onRequest = { note, battery, sc -> vm.create(h, note, if (batteryOk) battery else null, sc) { id -> onDismiss(); openRequest(id) } })
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun Filters(s: FindState, vm: FindViewModel) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            FilterChip(selected = s.vehicleType == null, onClick = { vm.setFilters(null, s.connector) }, label = { Text(stringResource(R.string.filter_any_vehicle)) })
            VehicleTypes.ALL.forEach { t -> FilterChip(selected = s.vehicleType == t, onClick = { vm.setFilters(t, s.connector) }, label = { Text(Labels.vehicle(t)) }) }
        }
        ConnectorPicker(s.connector, { vm.setFilters(s.vehicleType, it) }, allowAny = true)
    }
}

@Composable
internal fun hostStatus(h: HostSummary): Pair<String, Tone> = when { h.bookableNow -> stringResource(R.string.host_status_available) to Tone.Good; !h.openNow -> stringResource(R.string.host_status_closed) to Tone.Neutral; else -> stringResource(R.string.host_status_unavailable) to Tone.Warn }

@Composable
internal fun HostCard(h: HostSummary, modifier: Modifier = Modifier, onClick: () -> Unit) {
    val status = hostStatus(h)
    NvCard(onClick = onClick, modifier = modifier.semantics { contentDescription = "${h.displayName}, ${Labels.km(h.straightLineKm)}, ${status.first}" }) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            LeadingBadge(Icons.Outlined.EvStation, if (h.bookableNow) Tone.Good else Tone.Neutral, NvSize.badgeLg); Spacer(Modifier.width(NvSpace.md))
            Column(Modifier.weight(1f)) {
                Text(h.displayName, style = MaterialTheme.typography.titleMedium, maxLines = 2, overflow = TextOverflow.Ellipsis)
                Text(listOfNotNull(Labels.km(h.straightLineKm), Labels.kw(h.powerKw), h.rating?.let { "★ ${it.average} (${it.count})" }).joinToString(" · "), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            Icon(Icons.Outlined.ChevronRight, null, tint = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        Spacer(Modifier.height(NvSpace.md))
        Row(verticalAlignment = Alignment.CenterVertically) {
            Icon(Icons.Outlined.Power, null, Modifier.size(16.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant); Spacer(Modifier.width(6.dp))
            Text(h.connectors.joinToString { Labels.connector(it) }, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.weight(1f), maxLines = 2, overflow = TextOverflow.Ellipsis)
            Spacer(Modifier.width(NvSpace.sm)); StatusPill(status.first, status.second)
        }
    }
}

@Composable
internal fun HostDetail(h: HostSummary, s: FindState, batterySupported: Boolean, favourite: Boolean = false, onFavourite: (() -> Unit)? = null, onLocate: () -> Unit = {}, onRequest: (String?, Int?, Boolean) -> Unit) {
    var confirmed by remember { mutableStateOf(false) }
    var battery by remember { mutableFloatStateOf(20f) }
    var batteryConfirmed by remember { mutableStateOf(false) }
    var note by remember { mutableStateOf("") }
    // V1.3: an unknown vehicle connector/type is never treated as compatible (previously it fell back to the host's first connector).
    val connector = s.requestConnector.orEmpty()
    // Catalogue screening of the primary vehicle (if the user linked it to a catalogue configuration). INCOMPATIBLE blocks; anything else is advisory.
    val c = com.nearvolt.ev.NearVoltApp.instance.container
    val uid = c.auth.currentUser?.uid
    val local by remember(uid) { if (uid != null) c.accountStore.data(uid) else kotlinx.coroutines.flow.flowOf(com.nearvolt.ev.data.prefs.LocalAccountData()) }
        .collectAsStateWithLifecycle(com.nearvolt.ev.data.prefs.LocalAccountData())
    val catId = local.garage.firstOrNull { it.id == PRIMARY_LOCAL_ID }?.catalogueId
    var catalogue by remember { mutableStateOf(com.nearvolt.ev.catalogue.CatalogueRepo.peek()) }
    LaunchedEffect(catId) { if (catId != null && catalogue == null) catalogue = runCatching { com.nearvolt.ev.catalogue.CatalogueRepo.load(com.nearvolt.ev.NearVoltApp.instance) }.getOrNull() }
    val screening = catalogue?.vehicles?.firstOrNull { it.id == catId }?.let { com.nearvolt.ev.catalogue.CompatibilityEngine.screen(it, h.connectors, h.powerKw, h.chargerType) to it }
    val gate = com.nearvolt.ev.catalogue.RequestGate.evaluate(s.requestType, s.requestConnector, h.connectors, h.vehicleTypes, h.powerKw, h.phase, h.dedicatedCircuit, h.currentA, screening?.first)
    var socketConfirmed by remember(h.hostId) { mutableStateOf(false) }
    Column(Modifier.verticalScroll(rememberScrollState()).padding(horizontal = 24.dp).padding(bottom = 32.dp).navigationBarsPadding().imePadding(), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            LeadingBadge(Icons.Outlined.EvStation, if (h.bookableNow) Tone.Good else Tone.Neutral, 48.dp); Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Text(h.displayName, style = MaterialTheme.typography.headlineSmall)
                Spacer(Modifier.height(4.dp)); hostStatus(h).let { StatusPill(it.first, it.second) }
            }
            if (onFavourite != null) IconButton(onClick = onFavourite) {
                Icon(if (favourite) Icons.Outlined.Favorite else Icons.Outlined.FavoriteBorder, stringResource(if (favourite) R.string.fav_remove else R.string.fav_add), tint = MaterialTheme.colorScheme.primary)
            }
        }
        h.availabilityUpdatedAt?.let { Text(stringResource(R.string.data_updated, Time.ago(it)), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant) }
        Row(Modifier.height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(NvSpace.sm)) {
            MetricTile(stringResource(R.string.detail_distance_label), Labels.km(h.straightLineKm), Modifier.weight(1f).fillMaxHeight(), Icons.Outlined.NearMe, stringResource(R.string.detail_straight_line))
            MetricTile(stringResource(R.string.detail_power), Labels.kw(h.powerKw), Modifier.weight(1f).fillMaxHeight(), Icons.Outlined.ElectricBolt, "${if (h.phase == "three") "3-phase" else "1-phase"} · ${h.chargerType}")
        }
        h.rating?.let { DetailRow(stringResource(R.string.detail_rating), "★ ${it.average} (${it.count})") }
        DetailRow(stringResource(R.string.detail_connectors), h.connectors.joinToString { Labels.connector(it) })
        DetailRow(stringResource(R.string.detail_vehicles), h.vehicleTypes.joinToString { Labels.vehicle(it) })
        Text(stringResource(R.string.detail_privacy_note), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        screening?.let { (r, v) ->
            GlassCard {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(stringResource(R.string.screen_title, v.model), style = MaterialTheme.typography.titleSmall, modifier = Modifier.weight(1f))
                    StatusPill(stringResource(when (r.level) { com.nearvolt.ev.catalogue.CompatibilityEngine.Level.SCREENED_MATCH -> R.string.screen_match
                        com.nearvolt.ev.catalogue.CompatibilityEngine.Level.UNVERIFIED -> R.string.screen_unverified; else -> R.string.screen_incompatible }),
                        when (r.level) { com.nearvolt.ev.catalogue.CompatibilityEngine.Level.SCREENED_MATCH -> Tone.Good; com.nearvolt.ev.catalogue.CompatibilityEngine.Level.UNVERIFIED -> Tone.Warn; else -> Tone.Bad })
                }
                r.reasons.forEach { Text("• $it", style = MaterialTheme.typography.bodySmall) }
            }
        }
        if (!h.bookableNow) InlineMessage(stringResource(R.string.detail_not_bookable))
        else if (s.fix?.browseOnly == true) {
            // Browsing an area: the driver's real position is needed before anything is sent to a host.
            Banner(stringResource(R.string.area_need_real), Tone.Info, icon = Icons.Outlined.MyLocation)
            LocationIssue(s.locationIssue)
            PrimaryButton(stringResource(R.string.find_use_location), onLocate, loading = s.locating)
        }
        else if (gate is com.nearvolt.ev.catalogue.RequestGate.Blocked) InlineMessage(stringResource(gateText(gate.reason)))
        else {
            if (gate is com.nearvolt.ev.catalogue.RequestGate.NeedsConfirmation) {
                InlineMessage(stringResource(R.string.gate_socket_info), isError = false)
                CheckRow(socketConfirmed, { socketConfirmed = it }, stringResource(R.string.gate_socket_confirm))
            }
            OutlinedTextField(note, { note = it.take(300) }, Modifier.fillMaxWidth(), label = { Text(stringResource(R.string.field_note_optional)) }, maxLines = 3)
            if (batterySupported) {
                Text(stringResource(R.string.battery_question, battery.toInt()), style = MaterialTheme.typography.titleSmall)
                Slider(battery, { battery = it; batteryConfirmed = false }, valueRange = 0f..100f, steps = 19,
                    modifier = Modifier.semantics { contentDescription = "Remaining battery ${battery.toInt()} percent" })
                CheckRow(batteryConfirmed, { batteryConfirmed = it }, stringResource(R.string.battery_confirm, battery.toInt()))
            }
            CheckRow(confirmed, { confirmed = it }, stringResource(R.string.detail_confirm_compat, Labels.connector(connector), Labels.kw(h.powerKw)))
            InlineMessage(s.createError)
            PrimaryButton(stringResource(R.string.detail_request), { onRequest(note, battery.toInt(), socketConfirmed) }, enabled = confirmed && (batteryConfirmed || !batterySupported) && (gate !is com.nearvolt.ev.catalogue.RequestGate.NeedsConfirmation || socketConfirmed), loading = s.creating)
        }
    }
}

@Composable
fun DetailRow(label: String, value: String) {
    Row(Modifier.fillMaxWidth()) {
        Text(label, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.width(110.dp))
        Text(value, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.weight(1f))
    }
}

internal fun gateText(r: com.nearvolt.ev.catalogue.RequestGate.Reason?) = when (r) {
    com.nearvolt.ev.catalogue.RequestGate.Reason.PROFILE_UNKNOWN -> R.string.detail_profile_needed
    com.nearvolt.ev.catalogue.RequestGate.Reason.CONNECTOR_OR_TYPE_MISMATCH -> R.string.detail_incompatible
    com.nearvolt.ev.catalogue.RequestGate.Reason.HOST_SPEC_UNKNOWN -> R.string.gate_host_spec
    com.nearvolt.ev.catalogue.RequestGate.Reason.VEHICLE_INCOMPATIBLE -> R.string.screen_blocks
    com.nearvolt.ev.catalogue.RequestGate.Reason.VEHICLE_INLET_UNVERIFIED -> R.string.gate_inlet
    com.nearvolt.ev.catalogue.RequestGate.Reason.SOCKET_CIRCUIT_UNCONFIRMED -> R.string.gate_socket_circuit
    com.nearvolt.ev.catalogue.RequestGate.Reason.SOCKET_OVER_RATING -> R.string.gate_socket_over
    else -> R.string.gate_socket_info
}
