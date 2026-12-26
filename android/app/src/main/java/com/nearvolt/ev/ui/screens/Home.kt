package com.nearvolt.ev.ui.screens

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import com.nearvolt.ev.NearVoltApp
import com.nearvolt.ev.R
import com.nearvolt.ev.data.api.ApiResult
import com.nearvolt.ev.data.api.ChargeRequest
import com.nearvolt.ev.data.api.HostSummary
import com.nearvolt.ev.data.prefs.LocalAccountData
import com.nearvolt.ev.ui.AppViewModel
import com.nearvolt.ev.ui.components.*
import com.nearvolt.ev.ui.theme.*
import com.nearvolt.ev.util.Labels
import com.nearvolt.ev.util.Time
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class HomeState(val recent: List<ChargeRequest> = emptyList(), val active: ChargeRequest? = null, val loaded: Boolean = false, val offline: Boolean = false)

class HomeViewModel : ViewModel() {
    private val c = NearVoltApp.instance.container
    val state = MutableStateFlow(HomeState())
    fun load() = viewModelScope.launch {
        when (val r = c.repo.requests("customer")) {
            is ApiResult.Ok -> state.update { it.copy(recent = r.value.items.take(3), active = r.value.items.firstOrNull { x -> x.status in RequestText.ACTIVE }, loaded = true, offline = false) }
            is ApiResult.Err -> state.update { it.copy(loaded = true, offline = r.isOffline) }
        }
    }
}

/** Primary vehicle battery is a manual entry stored with the device-local mirror of the server primary vehicle. */
const val PRIMARY_LOCAL_ID = "server-primary"

@Composable
fun HomeScreen(app: AppViewModel, openMap: () -> Unit, openFind: () -> Unit, openGarage: () -> Unit, openFavourites: () -> Unit, openSafety: () -> Unit,
               openEmergency: () -> Unit, openAlerts: () -> Unit, openAccount: () -> Unit, openRequest: (String) -> Unit, openActivity: () -> Unit,
               openCatalogue: () -> Unit = {}, openVolt: () -> Unit = {}, openTools: () -> Unit = {}, openArea: () -> Unit = {},
               vm: HomeViewModel = viewModel(), locationVm: FindViewModel = viewModel(key = "home-location")) {
    val s by vm.state.collectAsStateWithLifecycle()
    val appState by app.state.collectAsStateWithLifecycle()
    val me = appState.me ?: return
    val c = NearVoltApp.instance.container
    val local by remember(me.uid) { c.accountStore.data(me.uid) }.collectAsStateWithLifecycle(LocalAccountData())
    val disco by c.discovery.collectAsStateWithLifecycle()
    val locationState by locationVm.state.collectAsStateWithLifecycle()
    var selected by remember { mutableStateOf<HostSummary?>(null) }
    LaunchedEffect(me.uid) { vm.load(); locationVm.init(me, null, loadActiveRequests = false); locationVm.adoptCachedFix() }
    LaunchedEffect(locationState.fix) { selected = null }
    val locate = rememberLocate(locationVm)
    val first = me.name.trim().split(' ').firstOrNull().orEmpty()
    val primaryLocal = local.garage.firstOrNull { it.id == PRIMARY_LOCAL_ID }

    LazyColumn(Modifier.fillMaxSize().ambient(), contentPadding = PaddingValues(top = NvSpace.lg, bottom = NvSpace.scrollEnd), verticalArrangement = Arrangement.spacedBy(NvSpace.lg)) {
        // Rows that scroll sideways run edge to edge, so the screen margin is applied per item.
        val edge = Modifier.padding(horizontal = NvSpace.screen)
        item(key = "top") {
            Row(edge, verticalAlignment = Alignment.CenterVertically) {
                BrandLogo()
                Spacer(Modifier.weight(1f))
                IconButton(onClick = openAlerts) { Icon(Icons.Outlined.Notifications, stringResource(R.string.tab_alerts)) }
                Box(Modifier.size(NvSize.touch).clip(CircleShape).clickable(onClick = openAccount).semantics { contentDescription = "Account"; role = Role.Button }, contentAlignment = Alignment.Center) {
                    Box(Modifier.size(38.dp).clip(CircleShape).background(MaterialTheme.colorScheme.primaryContainer), contentAlignment = Alignment.Center) {
                        CompactText { Text(me.name.split(' ').filter(String::isNotBlank).take(2).joinToString("") { it.take(1).uppercase() }, style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.onPrimaryContainer) } }
                }
            }
        }
        item(key = "mode") { ModeSwitch(app, edge) }
        s.active?.let { a -> item(key = "active") { Box(edge.entrance()) { ActiveRequestCard(a) { openRequest(a.id) } } } }
        item(key = "hero") {
            Column(edge.entrance()) {
                HeroPanel {
                    Row(verticalAlignment = Alignment.Top) {
                        Column(Modifier.weight(1f)) {
                            Text(stringResource(R.string.home_hello, first.ifBlank { "there" }), style = MaterialTheme.typography.bodyLarge, color = Brand.Mist)
                            Text(stringResource(R.string.home_ready), style = MaterialTheme.typography.headlineSmall)
                        }
                        if (s.offline) { Spacer(Modifier.width(NvSpace.sm)); StatusPill(stringResource(R.string.status_offline), Tone.Warn) }
                    }
                    Spacer(Modifier.height(NvSpace.lg))
                    Box(Modifier.voltAvoid("home-sos")) { EmergencyButton(stringResource(R.string.home_emergency), enabled = true, loading = false, onClick = openEmergency) }
                }
            }
        }
        if (s.offline) item(key = "offline") { Banner(stringResource(R.string.home_offline_note), Tone.Warn, edge, Icons.Outlined.CloudOff, stringResource(R.string.action_retry)) { vm.load(); locationVm.search() } }
        item(key = "where") {
            Column(edge) {
                LocationBar(disco.fix, disco.nearby, locationState.locating, openArea)
                LocationIssue(locationState.locationIssue)
            }
        }
        item(key = "nearby") {
            val hosts = locationState.result?.items
            Column {
                Box(edge) { SectionHeader(stringResource(R.string.home_nearby_hosts), if (disco.fix != null) stringResource(R.string.action_view_all) else null, openFind) }
                when {
                    disco.fix == null -> GlassCard(edge) {
                        Text(stringResource(R.string.find_start_body), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        Spacer(Modifier.height(NvSpace.md))
                        PrimaryButton(stringResource(R.string.find_use_location), locate, loading = locationState.locating, icon = Icons.Outlined.MyLocation)
                    }
                    locationState.error != null -> Banner(locationState.error!!.message, Tone.Bad, edge, action = stringResource(R.string.action_retry), onAction = { locationVm.search() })
                    hosts == null -> Row(edge, horizontalArrangement = Arrangement.spacedBy(NvSpace.md)) { repeat(2) { Shimmer(Modifier.weight(1f).height(128.dp)) } }
                    hosts.isEmpty() -> Banner(stringResource(if (locationState.locationIssue == "OUTSIDE") R.string.find_issue_outside else R.string.find_empty_body), Tone.Neutral, edge)
                    else -> LazyRow(contentPadding = PaddingValues(horizontal = NvSpace.screen), horizontalArrangement = Arrangement.spacedBy(NvSpace.md)) {
                        items(hosts.sortedByDescending { it.bookableNow }.take(8), key = { it.hostId }) { h -> HostTile(h) { selected = h } }
                    }
                }
            }
        }
        item(key = "vehicle") { Box(edge) { VehicleCard(me.vehicle, primaryLocal, openGarage) } }
        item(key = "shortcuts") {
            Row(edge.height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(NvSpace.sm)) {
                Shortcut(Icons.Outlined.Map, stringResource(R.string.tab_map), Modifier.weight(1f), openMap)
                Shortcut(Icons.Outlined.DirectionsCar, stringResource(R.string.home_garage_short), Modifier.weight(1f), openGarage)
                Shortcut(Icons.Outlined.FavoriteBorder, stringResource(R.string.home_saved_short), Modifier.weight(1f), openFavourites)
                Shortcut(Icons.Outlined.Handyman, stringResource(R.string.tools_short), Modifier.weight(1f), openTools)
            }
        }
        item(key = "intel") {
            TilePair(edge, { m ->
                GlassCard(onClick = openCatalogue, modifier = m) {
                    LeadingBadge(Icons.Outlined.ElectricCar, Tone.Info); Spacer(Modifier.height(NvSpace.sm))
                    Text(stringResource(R.string.cat_title), style = MaterialTheme.typography.titleSmall)
                    Text(stringResource(R.string.home_cat_body), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }, { m ->
                GlassCard(onClick = openVolt, modifier = m) {
                    LeadingBadge(Icons.Outlined.AutoAwesome, Tone.Good); Spacer(Modifier.height(NvSpace.sm))
                    Text(stringResource(R.string.home_volt_title), style = MaterialTheme.typography.titleSmall)
                    Text(stringResource(R.string.home_volt_body), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            })
        }
        item(key = "recentHead") { Box(edge) { SectionHeader(stringResource(R.string.home_recent), stringResource(R.string.action_view_all), openActivity) } }
        when {
            !s.loaded -> item(key = "sk") { SkeletonList(2, edge) }
            s.recent.isEmpty() -> item(key = "none") { Text(stringResource(if (s.offline) R.string.home_recent_offline else R.string.history_empty_body), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = edge) }
            else -> items(s.recent, key = { "r-" + it.id }) { r -> Box(edge.animateItem()) { RequestRow(r.hostName, r.status, Time.display(r.createdAt)) { openRequest(r.id) } } }
        }
        item(key = "tip") { Box(edge) { GuidanceCard() } }
    }
    selected?.let { h -> HostDetailSheet(app, locationVm, h, openRequest) { selected = null; locationVm.clearCreateError() } }
}

/** Compact host card for the sideways list on Home. */
@Composable
private fun HostTile(h: HostSummary, onClick: () -> Unit) {
    val st = hostStatus(h)
    GlassCard(Modifier.width(212.dp).semantics { contentDescription = "${h.displayName}, ${Labels.km(h.straightLineKm)}, ${st.first}" }, onClick = onClick) {
        StatusPill(st.first, st.second)
        Spacer(Modifier.height(NvSpace.md))
        Text(h.displayName, style = MaterialTheme.typography.titleMedium, maxLines = 2, overflow = TextOverflow.Ellipsis)
        Text("${Labels.km(h.straightLineKm)} · ${Labels.kw(h.powerKw)}", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Text(h.connectors.joinToString { Labels.connector(it) }, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

/** One past or current request, used on Home and in both activity lists. */
@Composable
internal fun RequestRow(name: String, status: String, time: String, modifier: Modifier = Modifier, onClick: () -> Unit) {
    GlassCard(modifier, onClick = onClick) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            LeadingBadge(when (status) { "COMPLETED" -> Icons.Outlined.TaskAlt; in RequestText.ACTIVE -> Icons.Outlined.ElectricBolt; else -> Icons.Outlined.History }, RequestText.tone(status)); Spacer(Modifier.width(NvSpace.md))
            Column(Modifier.weight(1f)) {
                Text(name, style = MaterialTheme.typography.titleSmall, maxLines = 2, overflow = TextOverflow.Ellipsis)
                Text(time, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            Spacer(Modifier.width(NvSpace.sm)); StatusPill(RequestText.status(status), RequestText.tone(status))
        }
    }
}

@Composable
fun VehicleCard(server: com.nearvolt.ev.data.api.Vehicle?, local: com.nearvolt.ev.data.prefs.GarageVehicle?, onClick: () -> Unit) {
    GlassCard(onClick = onClick) {
        Text(stringResource(R.string.home_my_vehicle), style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        if (server == null) {
            Text(stringResource(R.string.garage_empty), style = MaterialTheme.typography.titleMedium)
            Text(stringResource(R.string.garage_empty_body), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            return@GlassCard
        }
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text(listOfNotNull(local?.make?.ifBlank { null }, server.model?.ifBlank { null }).joinToString(" ").ifBlank { Labels.vehicle(server.type) }, style = MaterialTheme.typography.titleLarge)
                Text("${Labels.vehicle(server.type)} · ${Labels.connector(server.connector)}", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            EvIllustration(Modifier.width(120.dp), charging = false, height = 56.dp)
        }
        Spacer(Modifier.height(8.dp))
        BatteryMeter(local?.batteryPercent, local?.batteryUpdatedAt)
    }
}

/** Animated battery bar for a MANUALLY entered percentage (labelled as such; never presented as telemetry). */
@Composable
fun BatteryMeter(pct: Int?, updatedAt: Long?) {
    if (pct == null) { Text(stringResource(R.string.battery_tap_to_set), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.primary); return }
    val reduced = rememberReducedMotion()
    val p by animateFloatAsState(pct / 100f, if (reduced) tween(0) else tween(NvDuration.reveal), label = "battery")
    val low = pct <= 15
    Row(verticalAlignment = Alignment.CenterVertically) {
        Text("$pct%", style = MaterialTheme.typography.displaySmall, color = if (low) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurface)
        Spacer(Modifier.width(12.dp))
        Box(Modifier.weight(1f).height(14.dp).clip(NvRadius.pill).background(MaterialTheme.colorScheme.surfaceVariant)) {
            Box(Modifier.fillMaxHeight().fillMaxWidth(p).clip(NvRadius.pill).background(
                if (low) Brush.horizontalGradient(listOf(MaterialTheme.colorScheme.error, MaterialTheme.colorScheme.error))
                else Brand.energyGradient))
        }
    }
    Text(stringResource(R.string.battery_manual_note, updatedAt?.let { com.nearvolt.ev.util.Time.ago(java.time.Instant.ofEpochMilli(it).toString()) } ?: "—"),
        style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
}

@Composable
private fun Shortcut(icon: ImageVector, label: String, modifier: Modifier, onClick: () -> Unit) {
    GlassCard(onClick = onClick, modifier = modifier) {
        Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
            Icon(icon, null, tint = MaterialTheme.colorScheme.primary)
            Spacer(Modifier.height(6.dp))
            CompactText { Text(label, style = MaterialTheme.typography.labelMedium, maxLines = 1, softWrap = false, overflow = TextOverflow.Visible, textAlign = TextAlign.Center) }
        }
    }
}

@Composable
private fun GuidanceCard() {
    val tips = listOf(R.string.tip_1, R.string.tip_2, R.string.tip_3, R.string.tip_4)
    val tip = remember { tips.random() }
    GlassCard {
        Row(verticalAlignment = Alignment.Top) {
            Icon(Icons.Outlined.Lightbulb, null, tint = MaterialTheme.colorScheme.primary); Spacer(Modifier.width(10.dp))
            Column { Text(stringResource(R.string.tip_title), style = MaterialTheme.typography.titleSmall); Text(stringResource(tip), style = MaterialTheme.typography.bodyMedium) }
        }
    }
}
