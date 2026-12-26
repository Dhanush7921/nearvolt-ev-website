package com.nearvolt.ev.ui.screens

import android.Manifest
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.Settings
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import com.nearvolt.ev.NearVoltApp
import com.nearvolt.ev.R
import com.nearvolt.ev.data.api.NearbyResponse
import com.nearvolt.ev.data.api.ServiceArea
import com.nearvolt.ev.data.prefs.LocalAccountData
import com.nearvolt.ev.location.Fix
import com.nearvolt.ev.ui.AppViewModel
import com.nearvolt.ev.ui.components.*
import com.nearvolt.ev.ui.theme.*

/** An area announced for later. It is display-only: nothing here can be selected, searched or shown as live. */
data class PlannedArea(val id: String, val name: String)

object AreaDirectory {
    /** Areas NEARVOLT EV has publicly announced but not opened. Empty until the owner supplies names; live areas come only from the server's /config. */
    val planned: List<PlannedArea> = emptyList()

    fun matches(name: String, query: String) = query.isBlank() || name.contains(query.trim(), ignoreCase = true)
    fun live(areas: List<ServiceArea>, query: String) = areas.filter { matches(it.name, query) }
    /** A planned area that the server has since opened is live, so it is dropped here. */
    fun planned(areas: List<ServiceArea>, query: String, all: List<PlannedArea> = planned) =
        all.filter { p -> areas.none { it.id == p.id || it.name.equals(p.name, true) } && matches(p.name, query) }
}

/** Runs [FindViewModel.locate], asking for the location permission first if neither precise nor approximate access was given. */
@Composable
fun rememberLocate(vm: FindViewModel): () -> Unit {
    val location = NearVoltApp.instance.container.location
    val ask = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { vm.locate() }
    return { if (location.hasFine() || location.hasCoarse()) vm.locate() else ask.launch(arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION)) }
}

private fun open(ctx: Context, i: Intent) { runCatching { ctx.startActivity(i) } }

/** Explains a location problem and offers the setting that fixes it. */
@Composable
fun LocationIssue(issue: String?) {
    val ctx = LocalContext.current
    val m = Modifier.padding(top = NvSpace.sm)
    when (issue) {
        "DENIED" -> Banner(stringResource(R.string.find_issue_denied), Tone.Warn, m, Icons.Outlined.LocationOff, stringResource(R.string.action_allow)) {
            open(ctx, Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", ctx.packageName, null))) }
        "OFF" -> Banner(stringResource(R.string.find_issue_off), Tone.Warn, m, Icons.Outlined.LocationOff, stringResource(R.string.action_turn_on)) { open(ctx, Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS)) }
        "UNAVAILABLE" -> Banner(stringResource(R.string.find_issue_unavailable), Tone.Warn, m, Icons.Outlined.LocationOff)
        "MANUAL_FAILED" -> Banner(stringResource(R.string.find_issue_manual), Tone.Bad, m)
        "OUTSIDE" -> Banner(stringResource(R.string.find_issue_outside), Tone.Info, m)
    }
}

/** One-line "where am I searching" control used on Home, Find and Map. Opens [AreaScreen]. */
@Composable
fun LocationBar(fix: Fix?, nearby: NearbyResponse?, busy: Boolean, onClick: () -> Unit, modifier: Modifier = Modifier) {
    GlassCard(modifier, onClick = onClick) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            LeadingBadge(if (fix?.browseOnly == true) Icons.Outlined.TravelExplore else Icons.Outlined.LocationOn, if (fix == null) Tone.Neutral else Tone.Info); Spacer(Modifier.width(NvSpace.md))
            Column(Modifier.weight(1f)) {
                Text(fix?.label ?: stringResource(R.string.home_set_location), style = MaterialTheme.typography.titleSmall, maxLines = 2, overflow = TextOverflow.Ellipsis)
                Text(when {
                    fix == null -> stringResource(R.string.area_bar_hint)
                    fix.browseOnly -> stringResource(R.string.area_browsing)
                    nearby != null -> nearby.serviceArea?.let { stringResource(R.string.loc_in_area, it.name) } ?: stringResource(R.string.loc_outside_area)
                    else -> stringResource(if (fix.approximate) R.string.loc_approx else R.string.loc_precise)
                }, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 2)
            }
            if (busy) CircularProgressIndicator(Modifier.size(NvSize.iconSm), strokeWidth = 2.dp)
            else Text(stringResource(if (fix == null) R.string.area_set else R.string.area_change), style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.primary)
        }
    }
}

/**
 * Location and area chooser. Live areas come only from the server's configuration. Any other place the user types is checked with the server,
 * and is shown as "Coming soon" when the server says it is outside every live area.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AreaScreen(app: AppViewModel, onBack: () -> Unit, openResults: () -> Unit, vm: FindViewModel = viewModel(key = "area")) {
    val st by app.state.collectAsStateWithLifecycle()
    val s by vm.state.collectAsStateWithLifecycle()
    val c = NearVoltApp.instance.container
    val uid = st.me?.uid
    val local by remember(uid) { if (uid != null) c.accountStore.data(uid) else kotlinx.coroutines.flow.flowOf(LocalAccountData()) }.collectAsStateWithLifecycle(LocalAccountData())
    val focus = LocalFocusManager.current
    var query by rememberSaveable { mutableStateOf("") }
    LaunchedEffect(Unit) { vm.init(st.me, null, loadActiveRequests = false); vm.adoptCachedFix() }
    val locate = rememberLocate(vm)
    val areas = st.config?.serviceAreas.orEmpty()
    val live = AreaDirectory.live(areas, query)
    val planned = AreaDirectory.planned(areas, query)
    val submit: (String) -> Unit = { t -> if (t.trim().length >= 3) { focus.clearFocus(); vm.manual(t.trim()) } }

    Scaffold(containerColor = MaterialTheme.colorScheme.background, topBar = { NvTopBar(stringResource(R.string.area_title), onBack) }) { pad ->
        LazyColumn(Modifier.padding(pad).fillMaxSize().ambient().imePadding(), contentPadding = PaddingValues(NvSpace.screen), verticalArrangement = Arrangement.spacedBy(NvSpace.md)) {
            item(key = "search") {
                OutlinedTextField(query, { query = it.take(200) }, Modifier.fillMaxWidth(), singleLine = true, shape = NvRadius.control, placeholder = { Text(stringResource(R.string.area_search_hint), maxLines = 1, overflow = TextOverflow.Ellipsis) },
                    leadingIcon = { Icon(Icons.Outlined.Search, null) }, trailingIcon = { if (query.isNotEmpty()) IconButton(onClick = { query = "" }) { Icon(Icons.Outlined.Close, stringResource(R.string.action_clear)) } },
                    keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search), keyboardActions = KeyboardActions(onSearch = { submit(query) }))
            }
            if (query.trim().length >= 3) item(key = "check") {
                GlassCard(onClick = { submit(query) }, accent = true) { NvRow(Icons.Outlined.TravelExplore, stringResource(R.string.area_check, query.trim()), stringResource(R.string.area_check_body), tone = Tone.Info,
                    trailing = { if (s.locating) CircularProgressIndicator(Modifier.size(NvSize.iconSm), strokeWidth = 2.dp) else Icon(Icons.Outlined.ChevronRight, null) }) }
            } else item(key = "gps") {
                GlassCard(onClick = { if (!s.locating) locate() }) { NvRow(Icons.Outlined.MyLocation, stringResource(R.string.area_use_current), stringResource(R.string.loc_session_note),
                    trailing = { if (s.locating) CircularProgressIndicator(Modifier.size(NvSize.iconSm), strokeWidth = 2.dp) else Icon(Icons.Outlined.ChevronRight, null) }) }
            }
            if (s.locationIssue != null && s.locationIssue != "OUTSIDE") item(key = "issue") { LocationIssue(s.locationIssue) }
            s.fix?.let { f -> item(key = "selected") { SelectedPlace(f, s, openResults) { vm.search() } } }

            item(key = "liveHead") { SectionHeader(stringResource(R.string.area_live)) }
            when {
                st.config == null && st.refreshing -> item(key = "liveLoading") { SkeletonList(1) }
                areas.isEmpty() -> item(key = "liveNone") { Banner(stringResource(R.string.area_unknown), Tone.Neutral, action = stringResource(R.string.action_retry), onAction = { app.refresh() }) }
                live.isEmpty() -> item(key = "liveNoMatch") { Text(stringResource(R.string.area_no_match), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant) }
                else -> items(live, key = { "live-" + it.id }) { a ->
                    GlassCard(onClick = { focus.clearFocus(); vm.browse(a) }, accent = s.fix?.browseOnly == true && s.fix?.label == a.name, modifier = Modifier.animateItem()) {
                        NvRow(Icons.Outlined.LocationCity, a.name, stringResource(R.string.area_card_body, "${a.radiusKm.toInt()} km"), trailing = { StatusPill(stringResource(R.string.area_pill_live), Tone.Good) })
                    }
                }
            }
            if (planned.isNotEmpty()) {
                item(key = "plannedHead") { SectionHeader(stringResource(R.string.area_soon)) }
                items(planned, key = { "soon-" + it.id }) { p -> GlassCard { NvRow(Icons.Outlined.Schedule, p.name, stringResource(R.string.area_soon_body), tone = Tone.Neutral, trailing = { StatusPill(stringResource(R.string.area_soon), Tone.Info) }) } }
            }
            val recents = local.recents.filter { AreaDirectory.matches(it.text, query) }
            if (recents.isNotEmpty()) {
                item(key = "recentHead") { SectionHeader(stringResource(R.string.recent_title)) }
                items(recents, key = { "recent-" + it.text }) { r -> NvRow(Icons.Outlined.History, r.text, onClick = { query = r.text; submit(r.text) }, tone = Tone.Neutral) }
            }
            item(key = "note") { Text(stringResource(R.string.area_expansion), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant) }
        }
    }
}

/** Result for the chosen place: in a live area (with host count), coming soon, still checking, or failed with a retry. */
@Composable
private fun SelectedPlace(f: Fix, s: FindState, openResults: () -> Unit, retry: () -> Unit) {
    val r = s.result; val outside = r != null && r.serviceArea == null
    GlassCard(accent = r?.serviceArea != null) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text(stringResource(R.string.area_you), style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                Text(f.label, style = MaterialTheme.typography.titleMedium)
            }
            Spacer(Modifier.width(NvSpace.sm))
            when { r?.serviceArea != null -> StatusPill(stringResource(R.string.area_pill_live), Tone.Good); outside -> StatusPill(stringResource(R.string.area_soon), Tone.Info) }
        }
        Spacer(Modifier.height(NvSpace.sm))
        when {
            s.loading -> { Text(stringResource(R.string.area_checking_now), style = MaterialTheme.typography.bodyMedium); Spacer(Modifier.height(NvSpace.sm)); EnergyFlowBar(Modifier.fillMaxWidth(), 4.dp) }
            s.error != null -> Banner(s.error.message, Tone.Bad, action = stringResource(R.string.action_retry), onAction = retry)
            outside -> Text(stringResource(R.string.area_outside), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            r != null -> {
                Text(stringResource(R.string.area_inside, r.serviceArea!!.name), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                if (f.browseOnly) Text(stringResource(R.string.area_browse_note), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                Spacer(Modifier.height(NvSpace.md))
                PrimaryButton(stringResource(R.string.area_show_hosts, r.items.size), openResults)
            }
        }
        if (f.approximate && !f.browseOnly) Text(stringResource(R.string.loc_approx_note), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(top = NvSpace.sm))
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun NvTopBar(title: String, onBack: (() -> Unit)?, actions: @Composable RowScope.() -> Unit = {}) = TopAppBar(
    title = { Text(title, style = MaterialTheme.typography.titleLarge, maxLines = 1, overflow = TextOverflow.Ellipsis) }, actions = actions,
    navigationIcon = { if (onBack != null) IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Outlined.ArrowBack, stringResource(R.string.action_back)) } },
    colors = TopAppBarDefaults.topAppBarColors(containerColor = MaterialTheme.colorScheme.background, scrolledContainerColor = MaterialTheme.colorScheme.surface))
