package com.nearvolt.ev.ui.screens

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.repeatOnLifecycle
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import com.nearvolt.ev.NearVoltApp
import com.nearvolt.ev.R
import com.nearvolt.ev.data.api.ApiResult
import com.nearvolt.ev.data.api.ChargeRequest
import com.nearvolt.ev.push.PushEvents
import com.nearvolt.ev.ui.components.*
import com.nearvolt.ev.ui.theme.*
import com.nearvolt.ev.util.Labels
import com.nearvolt.ev.util.Links
import com.nearvolt.ev.util.Time
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.filter
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

object RequestText {
    fun status(s: String) = when (s) {
        "REQUESTED" -> "Waiting for host"; "ACCEPTED" -> "Accepted"; "ARRIVED" -> "Arrived"; "CHARGING" -> "Charging"
        "COMPLETED" -> "Completed"; "REJECTED" -> "Declined"; "EXPIRED" -> "Expired"; "CANCELLED" -> "Cancelled"; "DISPUTED" -> "Under review"; else -> s
    }
    fun tone(s: String) = when (s) { "COMPLETED", "ACCEPTED", "CHARGING", "ARRIVED" -> Tone.Good; "REQUESTED" -> Tone.Warn; "REJECTED", "EXPIRED", "CANCELLED", "DISPUTED" -> Tone.Bad; else -> Tone.Neutral }
    val ACTIVE = setOf("REQUESTED", "ACCEPTED", "ARRIVED", "CHARGING")
}

/** The request's life as a fixed path, so the driver and host can see what comes next as well as what happened. */
data class RequestStep(val status: String, val state: State, val at: String?) {
    enum class State { Done, Current, Upcoming, Stopped }
    companion object {
        private val PATH = listOf("REQUESTED", "ACCEPTED", "ARRIVED", "CHARGING", "COMPLETED")
        fun of(r: ChargeRequest): List<RequestStep> {
            fun at(status: String) = r.history.lastOrNull { it.to == status }?.at ?: if (status == "REQUESTED") r.createdAt else null
            val i = PATH.indexOf(r.status)
            if (i >= 0) return PATH.mapIndexed { n, st -> RequestStep(st, when { n < i || r.status == "COMPLETED" -> State.Done; n == i -> State.Current; else -> State.Upcoming }, if (n <= i) at(st) else null) }
            // Declined, expired, cancelled or under review: the steps that really happened, then where it stopped.
            val happened = PATH.filter { st -> st == "REQUESTED" || r.history.any { it.to == st } }
            return happened.map { RequestStep(it, State.Done, at(it)) } + RequestStep(r.status, State.Stopped, at(r.status))
        }
    }
}

data class RequestState(val req: ChargeRequest? = null, val error: ApiResult.Err? = null, val busy: String? = null, val actionError: String? = null)

class RequestViewModel : ViewModel() {
    private val repo = NearVoltApp.instance.container.repo
    val state = MutableStateFlow(RequestState())
    fun load(id: String) = viewModelScope.launch {
        when (val r = repo.request(id)) { is ApiResult.Ok -> state.update { it.copy(req = r.value, error = null) }; is ApiResult.Err -> state.update { it.copy(error = r) } }
    }
    fun refreshPin() = viewModelScope.launch {
        val id = state.value.req?.id ?: return@launch
        state.update { it.copy(busy = "pin", actionError = null) }
        when (val r = repo.reissuePin(id)) { is ApiResult.Ok -> state.update { it.copy(req = r.value, busy = null) }; is ApiResult.Err -> state.update { it.copy(busy = null, actionError = r.message) } }
    }
    fun act(action: String, reason: String? = null, pin: String? = null) = viewModelScope.launch {
        val id = state.value.req?.id ?: return@launch
        state.update { it.copy(busy = action, actionError = null) }
        when (val r = repo.transition(id, action, reason, pin)) {
            is ApiResult.Ok -> state.update { it.copy(req = r.value, busy = null) }
            is ApiResult.Err -> { state.update { it.copy(busy = null, actionError = r.message) }; load(id) }
        }
    }
    fun rate(stars: Int, comment: String?) = viewModelScope.launch {
        val id = state.value.req?.id ?: return@launch
        state.update { it.copy(busy = "rate") }
        when (val r = repo.feedback(id, stars, comment)) { is ApiResult.Ok -> { state.update { it.copy(busy = null) }; load(id) }; is ApiResult.Err -> state.update { it.copy(busy = null, actionError = r.message) } }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun RequestScreen(id: String, onBack: () -> Unit, findAlternatives: (String) -> Unit, openSupport: () -> Unit, vm: RequestViewModel = viewModel(key = "req_$id")) {
    val s by vm.state.collectAsStateWithLifecycle()
    val ctx = LocalContext.current
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    // Refresh on resume, on matching push, and every 15 s only while the screen is visible and the request is active.
    LaunchedEffect(id) {
        lifecycle.repeatOnLifecycle(Lifecycle.State.STARTED) {
            launch { PushEvents.events.filter { it == id }.collect { vm.load(id) } }
            while (true) { vm.load(id); delay(15_000); if (vm.state.value.req?.status !in RequestText.ACTIVE && vm.state.value.req != null) break }
        }
    }
    var confirm by remember { mutableStateOf<String?>(null) }
    var pinEntry by remember { mutableStateOf(false) }
    Scaffold(containerColor = MaterialTheme.colorScheme.background, topBar = { NvTopBar(stringResource(R.string.request_title), onBack) }) { pad ->
        val r = s.req
        when {
            r == null && s.error != null -> Box(Modifier.padding(pad)) { ErrorState(s.error!!) { vm.load(id) } }
            r == null -> LoadingState(Modifier.padding(pad))
            else -> Column(Modifier.padding(pad).fillMaxSize().ambient().verticalScroll(rememberScrollState()).padding(NvSpace.screen), verticalArrangement = Arrangement.spacedBy(NvSpace.lg)) {
                val isCustomer = r.role == "customer"
                NvCard(modifier = Modifier.sharedElement("req-${r.id}")) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(if (isCustomer) r.hostName else r.customerName ?: "", style = MaterialTheme.typography.titleLarge, modifier = Modifier.weight(1f))
                        StatusPill(RequestText.status(r.status), RequestText.tone(r.status))
                    }
                    Spacer(Modifier.height(6.dp))
                    Text("${Labels.vehicle(r.vehicleType)} · ${Labels.connector(r.connector)}" + (r.straightLineKm?.let { " · ${Labels.km(it)} straight-line" } ?: ""), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    r.batteryPercent?.let { b -> Spacer(Modifier.height(6.dp)); StatusPill(if (r.urgent) stringResource(R.string.battery_urgent, b) else stringResource(R.string.battery_label, b), if (r.urgent) Tone.Bad else Tone.Neutral) }
                    r.note?.let { Spacer(Modifier.height(6.dp)); Text("“$it”", style = MaterialTheme.typography.bodyMedium) }
                    if (r.status == "REQUESTED") {
                        var left by remember(r.expiresAt) { mutableLongStateOf(Time.secondsUntil(r.expiresAt)) }
                        LaunchedEffect(r.expiresAt) { while (left > 0) { delay(1000); left = Time.secondsUntil(r.expiresAt) }; vm.load(id) }
                        Spacer(Modifier.height(8.dp))
                        Text(stringResource(if (isCustomer) R.string.request_waiting else R.string.request_respond_within, "%d:%02d".format(left / 60, left % 60)), style = MaterialTheme.typography.titleSmall)
                        LinearProgressIndicator(progress = { (left / 300f).coerceIn(0f, 1f) }, modifier = Modifier.fillMaxWidth().padding(top = 6.dp))
                    }
                }
                if (s.error != null) Banner(s.error!!.message, Tone.Warn, action = stringResource(R.string.action_retry), onAction = { vm.load(id) })
                r.hostLocation?.let { loc ->
                    GlassCard(accent = true) {
                        Text(stringResource(R.string.request_address), style = MaterialTheme.typography.titleSmall)
                        Text(loc.address, style = MaterialTheme.typography.bodyLarge)
                        Spacer(Modifier.height(10.dp))
                        PrimaryButton(stringResource(R.string.request_navigate), { Links.navigate(ctx, loc.mapsUrl) }, icon = Icons.Outlined.Navigation)
                    }
                }
                if (isCustomer && r.pinStatus != null) SessionPinCard(r, refreshing = s.busy == "pin") { vm.refreshPin() }
                if (r.status in setOf("ACCEPTED", "ARRIVED", "CHARGING")) EvIllustration(charging = r.status == "CHARGING", height = 120.dp)
                if (r.status == "CHARGING") ChargingProgress(r)
                InlineMessage(s.actionError)
                Actions(r, s.busy, onAct = { a -> when (a) { "cancel", "reject", "dispute" -> confirm = a; "start" -> if (r.pinStatus != null) pinEntry = true else vm.act("start"); else -> vm.act(a) } }, findAlternatives = { findAlternatives(r.hostId) })
                if (r.status == "COMPLETED") CompletionSummary(r)
                if (r.status == "COMPLETED" && !r.feedbackGiven) RateCard(busy = s.busy == "rate") { st, c -> vm.rate(st, c) }
                RequestTimeline(r)
                if (r.status in RequestText.ACTIVE) SafetyCard()
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    SecondaryButton(stringResource(R.string.action_get_help), openSupport, Modifier.weight(1f), icon = Icons.Outlined.SupportAgent)
                    SecondaryButton(stringResource(R.string.emergency_short), { Links.dial(ctx, Links.EMERGENCY) }, Modifier.weight(1f), icon = Icons.Outlined.Call)
                }
            }
        }
    }
    if (pinEntry) {
        var pin by remember { mutableStateOf("") }
        AlertDialog(modifier = NvDialog.modifier, properties = NvDialog.properties, onDismissRequest = { pinEntry = false }, title = { Text(stringResource(R.string.pin_enter_title)) },
            text = { Column(NvDialog.scroll(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(stringResource(R.string.pin_enter_body), style = MaterialTheme.typography.bodyMedium)
                OutlinedTextField(pin, { v -> pin = v.filter(Char::isDigit).take(4) }, singleLine = true, label = { Text(stringResource(R.string.pin_label)) },
                    keyboardOptions = androidx.compose.foundation.text.KeyboardOptions(keyboardType = androidx.compose.ui.text.input.KeyboardType.NumberPassword),
                    textStyle = MaterialTheme.typography.headlineMedium)
                if (s.req?.pinStatus == "LOCKED" || s.req?.pinStatus == "EXPIRED") InlineMessage(stringResource(R.string.pin_ask_refresh))
            } },
            confirmButton = { TextButton(onClick = { vm.act("start", pin = pin); pinEntry = false }, enabled = pin.length == 4) { Text(stringResource(R.string.action_start_charging)) } },
            dismissButton = { TextButton(onClick = { pinEntry = false }) { Text(stringResource(R.string.action_back)) } })
    }
    confirm?.let { a ->
        var reason by remember { mutableStateOf("") }
        AlertDialog(modifier = NvDialog.modifier, properties = NvDialog.properties, onDismissRequest = { confirm = null },
            title = { Text(stringResource(when (a) { "reject" -> R.string.confirm_reject; "dispute" -> R.string.confirm_dispute; else -> R.string.confirm_cancel })) },
            text = { Column(NvDialog.scroll(), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                // V1.3: one-tap reasons (sent as the existing optional `reason` text; no backend change).
                val presets = when (a) { "cancel" -> listOf("Found charging elsewhere", "Host is too far", "Plans changed", "Vehicle issue", "Waited too long")
                    "reject" -> listOf("Charger in use", "Not at home", "Vehicle not compatible", "Safety concern"); else -> emptyList() }
                if (presets.isNotEmpty()) @OptIn(ExperimentalLayoutApi::class) FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    presets.forEach { p -> FilterChip(reason == p, { reason = if (reason == p) "" else p }, label = { Text(p) }) } }
                OutlinedTextField(reason, { reason = it.take(300) }, label = { Text(stringResource(R.string.field_reason_optional)) })
            } },
            confirmButton = { TextButton(onClick = { vm.act(a, reason.ifBlank { null }); confirm = null }) { Text(stringResource(R.string.action_confirm)) } },
            dismissButton = { TextButton(onClick = { confirm = null }) { Text(stringResource(R.string.action_back)) } })
    }
}

@Composable
private fun Actions(r: ChargeRequest, busy: String?, onAct: (String) -> Unit, findAlternatives: () -> Unit) {
    val c = r.role == "customer"
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        when (r.status) {
            "REQUESTED" -> if (c) SecondaryButton(stringResource(R.string.action_cancel_request), { onAct("cancel") }, enabled = busy == null)
                else { PrimaryButton(stringResource(R.string.action_accept), { onAct("accept") }, loading = busy == "accept"); SecondaryButton(stringResource(R.string.action_decline), { onAct("reject") }, enabled = busy == null) }
            "ACCEPTED" -> { PrimaryButton(stringResource(if (c) R.string.action_i_arrived else R.string.action_customer_arrived), { onAct("arrive") }, loading = busy == "arrive"); SecondaryButton(stringResource(R.string.action_cancel_request), { onAct("cancel") }, enabled = busy == null) }
            "ARRIVED" -> if (c) Text(stringResource(R.string.request_wait_host_start), style = MaterialTheme.typography.bodyMedium)
                else PrimaryButton(stringResource(R.string.action_start_charging), { onAct("start") }, loading = busy == "start")
            "CHARGING" -> PrimaryButton(stringResource(R.string.action_complete), { onAct("complete") }, loading = busy == "complete")
            "REJECTED", "EXPIRED" -> if (c) PrimaryButton(stringResource(R.string.action_find_another), findAlternatives)
        }
        if (r.status in setOf("ACCEPTED", "ARRIVED", "CHARGING", "COMPLETED")) TextButton(onClick = { onAct("dispute") }, enabled = busy == null) { Text(stringResource(R.string.action_report_problem)) }
    }
}

@Composable
private fun RateCard(busy: Boolean, onRate: (Int, String?) -> Unit) {
    var stars by remember { mutableIntStateOf(0) }
    var comment by remember { mutableStateOf("") }
    NvCard {
        Text(stringResource(R.string.rate_title), style = MaterialTheme.typography.titleMedium)
        Row { (1..5).forEach { i -> IconButton(onClick = { stars = i }, modifier = Modifier.semantics { contentDescription = "$i star" }) { Icon(if (i <= stars) Icons.Outlined.Star else Icons.Outlined.StarOutline, null, tint = MaterialTheme.colorScheme.primary) } } }
        OutlinedTextField(comment, { comment = it.take(500) }, Modifier.fillMaxWidth(), label = { Text(stringResource(R.string.field_comment_optional)) })
        Spacer(Modifier.height(8.dp))
        PrimaryButton(stringResource(R.string.action_submit), { onRate(stars, comment.ifBlank { null }) }, enabled = stars > 0, loading = busy)
    }
}

/** Status timeline: done, current and upcoming steps. When a step completes, its line fills once. */
@Composable
internal fun RequestTimeline(r: ChargeRequest) {
    val steps = remember(r.status, r.history) { RequestStep.of(r) }
    val reduced = rememberReducedMotion()
    val c = MaterialTheme.colorScheme
    GlassCard {
        SectionTitle(stringResource(R.string.request_timeline))
        Spacer(Modifier.height(NvSpace.md))
        steps.forEachIndexed { i, st ->
            val reached = st.state != RequestStep.State.Upcoming
            val stopped = st.state == RequestStep.State.Stopped
            val color = when { stopped -> c.error; reached -> c.primary; else -> c.outlineVariant }
            val nextReached = steps.getOrNull(i + 1)?.let { it.state != RequestStep.State.Upcoming } == true
            val fill by animateFloatAsState(if (nextReached) 1f else 0f, if (reduced) snap() else tween(NvDuration.reveal), label = "step")
            val word = when (st.state) { RequestStep.State.Done -> "done"; RequestStep.State.Current -> "in progress"; RequestStep.State.Upcoming -> "not yet"; RequestStep.State.Stopped -> "ended here" }
            Row(Modifier.height(IntrinsicSize.Min).semantics(mergeDescendants = true) { stateDescription = word }) {
                Column(Modifier.width(26.dp).fillMaxHeight(), horizontalAlignment = Alignment.CenterHorizontally) {
                    Box(Modifier.size(24.dp).background(if (reached) color.copy(alpha = 0.16f) else androidx.compose.ui.graphics.Color.Transparent, CircleShape).border(1.5.dp, color, CircleShape), contentAlignment = Alignment.Center) {
                        when { stopped -> Icon(Icons.Outlined.Close, null, Modifier.size(15.dp), tint = color); st.state == RequestStep.State.Done -> Icon(Icons.Outlined.Check, null, Modifier.size(15.dp), tint = color)
                            st.state == RequestStep.State.Current -> Box(Modifier.size(9.dp).background(color, CircleShape)) }
                    }
                    if (i < steps.lastIndex) Box(Modifier.width(2.dp).weight(1f).heightIn(min = 22.dp).drawBehind { drawRect(c.outlineVariant); drawRect(c.primary, size = size.copy(height = size.height * fill)) })
                }
                Spacer(Modifier.width(NvSpace.md))
                Row(Modifier.weight(1f).padding(top = 2.dp, bottom = NvSpace.md)) {
                    Text(RequestText.status(st.status), style = if (st.state == RequestStep.State.Current) MaterialTheme.typography.titleSmall else MaterialTheme.typography.bodyMedium,
                        color = if (reached) c.onSurface else c.onSurfaceVariant, modifier = Modifier.weight(1f))
                    if (st.at != null) Text(Time.display(st.at), style = MaterialTheme.typography.bodySmall, color = c.onSurfaceVariant)
                }
            }
        }
    }
}

@Composable
private fun SafetyCard() = NvCard {
    Row { Icon(Icons.Outlined.HealthAndSafety, null, tint = MaterialTheme.colorScheme.primary); Spacer(Modifier.width(8.dp)); Text(stringResource(R.string.safety_title), style = MaterialTheme.typography.titleSmall) }
    Spacer(Modifier.height(6.dp))
    Text(stringResource(R.string.safety_body), style = MaterialTheme.typography.bodyMedium)
}

class HistoryViewModel : ViewModel() {
    private val repo = NearVoltApp.instance.container.repo
    val items = MutableStateFlow<List<ChargeRequest>>(emptyList())
    val error = MutableStateFlow<ApiResult.Err?>(null)
    val loading = MutableStateFlow(false)
    /** False until the first answer arrives, so the empty state never flashes before the first load. */
    val loadedOnce = MutableStateFlow(false)
    private var cursor: String? = null; private var end = false
    fun load(asRole: String, reset: Boolean = false) = viewModelScope.launch {
        if (loading.value || (end && !reset)) return@launch
        if (reset) { cursor = null; end = false }
        loading.value = true
        when (val r = repo.requests(asRole, cursor = cursor)) {
            is ApiResult.Ok -> { items.value = (if (reset) emptyList() else items.value) + r.value.items; cursor = r.value.nextCursor; end = cursor == null; error.value = null }
            is ApiResult.Err -> error.value = r
        }
        loadedOnce.value = true; loading.value = false
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun HistoryScreen(asRole: String, open: (String) -> Unit, onBack: (() -> Unit)? = null, vm: HistoryViewModel = viewModel(key = "hist_$asRole")) {
    val items by vm.items.collectAsStateWithLifecycle(); val err by vm.error.collectAsStateWithLifecycle(); val loading by vm.loading.collectAsStateWithLifecycle()
    val loadedOnce by vm.loadedOnce.collectAsStateWithLifecycle()
    LaunchedEffect(asRole) { vm.load(asRole, reset = true) }
    var filter by rememberSaveable { mutableStateOf("all") }
    val shown = when (filter) { "active" -> items.filter { it.status in RequestText.ACTIVE }; "completed" -> items.filter { it.status == "COMPLETED" }
        "cancelled" -> items.filter { it.status in setOf("CANCELLED", "REJECTED", "EXPIRED") }; else -> items }
    Column(Modifier.fillMaxSize().ambient()) {
        if (onBack != null) NvTopBar(stringResource(R.string.history_title), onBack)
        PullToRefreshBox(isRefreshing = loading && items.isNotEmpty(), onRefresh = { vm.load(asRole, true) }, modifier = Modifier.fillMaxSize()) {
        LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(start = NvSpace.screen, end = NvSpace.screen, top = NvSpace.screen, bottom = NvSpace.scrollEnd), verticalArrangement = Arrangement.spacedBy(NvSpace.md)) {
            if (onBack == null) item(key = "title") { Text(stringResource(R.string.history_title), style = MaterialTheme.typography.headlineMedium) }
            item(key = "filters") {
                androidx.compose.foundation.lazy.LazyRow(horizontalArrangement = Arrangement.spacedBy(NvSpace.sm)) {
                    items(listOf("all" to R.string.filter_all, "active" to R.string.filter_active, "completed" to R.string.filter_completed, "cancelled" to R.string.filter_cancelled), key = { it.first }) { (k, l) ->
                        FilterChip(filter == k, { filter = k }, label = { Text(stringResource(l)) }) }
                }
            }
            if (err != null && items.isNotEmpty()) item(key = "stale") { Banner(err!!.message, Tone.Warn, action = stringResource(R.string.action_retry), onAction = { vm.load(asRole, true) }) }
            if (items.isNotEmpty() && shown.isEmpty()) item(key = "nomatch") { Text(stringResource(R.string.filter_none), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant) }
            when {
                err != null && items.isEmpty() -> item(key = "error") { ErrorState(err!!) { vm.load(asRole, true) } }
                (loading || !loadedOnce) && items.isEmpty() -> item(key = "loading") { SkeletonList(4) }
                items.isEmpty() -> item(key = "empty") { EmptyState(stringResource(R.string.history_empty_title), stringResource(R.string.history_empty_body)) }
                else -> {
                    items(shown, key = { it.id }) { r ->
                        RequestRow(if (asRole == "customer") r.hostName else r.customerName ?: "", r.status, Time.display(r.createdAt), Modifier.animateItem().sharedElement("req-${r.id}")) { open(r.id) }
                    }
                    if (err == null) item(key = "more") { LaunchedEffect(items.size) { vm.load(asRole) } }
                }
            }
        }
        }
    }
}

@Composable
private fun SessionPinCard(r: ChargeRequest, refreshing: Boolean, onRefresh: () -> Unit) {
    NvCard {
        Text(stringResource(R.string.pin_title), style = MaterialTheme.typography.titleSmall)
        Spacer(Modifier.height(6.dp))
        when (r.pinStatus) {
            "ACTIVE" -> {
                Text(r.pin.orEmpty().toCharArray().joinToString("  "), style = MaterialTheme.typography.displaySmall, color = MaterialTheme.colorScheme.primary,
                    modifier = Modifier.semantics { contentDescription = "PIN " + r.pin.orEmpty().toCharArray().joinToString(" ") })
                Text(stringResource(R.string.pin_share_body), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            "LOCKED" -> InlineMessage(stringResource(R.string.pin_locked))
            else -> InlineMessage(stringResource(R.string.pin_expired))
        }
        TextButton(onClick = onRefresh, enabled = !refreshing) { Text(stringResource(R.string.pin_refresh)) }
    }
}

/** Elapsed-time view while charging. NEARVOLT EV has no metering hardware, so no energy (kWh) figure is shown. */
@Composable
private fun ChargingProgress(r: ChargeRequest) {
    val startedAt = r.history.lastOrNull { it.to == "CHARGING" }?.at
    // Fix (V1.1 bug): secondsUntil() clamps past times to 0, so the timer always showed 0:00:00.
    var elapsed by remember(startedAt) { mutableLongStateOf(Time.secondsSince(startedAt)) }
    LaunchedEffect(startedAt) { while (true) { elapsed = Time.secondsSince(startedAt); delay(1000) } }
    NvCard {
        WrapEnds {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Outlined.ElectricBolt, null, tint = MaterialTheme.colorScheme.primary)
                Spacer(Modifier.width(8.dp))
                Text(stringResource(R.string.charging_in_progress), style = MaterialTheme.typography.titleMedium)
            }
            if (elapsed >= 0) Text("%d:%02d:%02d".format(elapsed / 3600, elapsed / 60 % 60, elapsed % 60), style = MaterialTheme.typography.titleMedium)
        }
        Spacer(Modifier.height(10.dp))
        EnergyFlowBar(Modifier.fillMaxWidth(), active = false)
        Spacer(Modifier.height(NvSpace.sm))
        Text(stringResource(R.string.charging_no_metering), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

/** Session completion: success animation + summary built only from server timeline data (no energy, bill or payment figures). */
@Composable
private fun CompletionSummary(r: ChargeRequest) {
    val reduced = rememberReducedMotion()
    val scale = remember { androidx.compose.animation.core.Animatable(if (reduced) 1f else 0.4f) }
    LaunchedEffect(r.id) { if (!reduced) scale.animateTo(1f, androidx.compose.animation.core.spring(dampingRatio = 0.5f, stiffness = 300f)) }
    val start = r.history.lastOrNull { it.to == "CHARGING" }?.at; val end = r.history.lastOrNull { it.to == "COMPLETED" }?.at
    val secs = if (start != null && end != null) runCatching { java.time.Duration.between(java.time.Instant.parse(start), java.time.Instant.parse(end)).seconds }.getOrNull() else null
    NvCard {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(52.dp).graphicsLayer { scaleX = scale.value; scaleY = scale.value }.background(MaterialTheme.colorScheme.primaryContainer, androidx.compose.foundation.shape.CircleShape),
                contentAlignment = Alignment.Center) { Icon(Icons.Outlined.TaskAlt, null, tint = MaterialTheme.colorScheme.onPrimaryContainer, modifier = Modifier.size(30.dp)) }
            Spacer(Modifier.width(14.dp))
            Column {
                Text(stringResource(R.string.summary_title), style = MaterialTheme.typography.titleMedium)
                secs?.let { Text(stringResource(R.string.summary_duration, "%d:%02d:%02d".format(it / 3600, it / 60 % 60, it % 60)), style = MaterialTheme.typography.bodyMedium) }
                Text("${Labels.vehicle(r.vehicleType)} · ${Labels.connector(r.connector)}", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
        Text(stringResource(R.string.summary_note), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}
