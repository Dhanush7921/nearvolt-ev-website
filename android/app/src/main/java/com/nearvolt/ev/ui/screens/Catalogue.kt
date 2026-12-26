package com.nearvolt.ev.ui.screens

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.Crossfade
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.CompareArrows
import androidx.compose.material.icons.automirrored.outlined.HelpOutline
import androidx.compose.material.icons.automirrored.outlined.OpenInNew
import androidx.compose.material.icons.automirrored.outlined.Sort
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import com.nearvolt.ev.NearVoltApp
import com.nearvolt.ev.R
import com.nearvolt.ev.catalogue.*
import com.nearvolt.ev.data.api.ApiResult
import com.nearvolt.ev.data.api.TicketBody
import com.nearvolt.ev.data.prefs.GarageVehicle
import com.nearvolt.ev.data.prefs.LocalAccountData
import com.nearvolt.ev.data.prefs.LocalRules
import com.nearvolt.ev.ui.AppViewModel
import com.nearvolt.ev.ui.components.*
import com.nearvolt.ev.ui.theme.*
import com.nearvolt.ev.util.Links
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.util.Locale
import java.util.UUID

/** Session-only compare tray (max 3 configurations). Not persisted. */
object CompareTray {
    val ids = MutableStateFlow<List<String>>(emptyList())
    const val MAX = 3
    fun toggle(id: String): Boolean {
        var ok = true
        ids.update { if (id in it) it - id else if (it.size >= MAX) { ok = false; it } else it + id }
        return ok
    }
}

data class CatalogueUi(val file: CatalogueFile? = null, val error: String? = null, val filter: CatalogueFilter = CatalogueFilter())

class CatalogueViewModel : ViewModel() {
    val state = MutableStateFlow(CatalogueUi(CatalogueRepo.peek()))
    init { load() }
    fun load() { if (state.value.file == null) viewModelScope.launch {
        state.update { it.copy(error = null) }
        runCatching { CatalogueRepo.load(NearVoltApp.instance) }.onSuccess { f -> state.update { it.copy(file = f) } }
            .onFailure { e -> state.update { it.copy(error = "Vehicle catalogue could not be loaded (${e.javaClass.simpleName}).") } }
    } }
    fun filter(f: (CatalogueFilter) -> CatalogueFilter) = state.update { it.copy(filter = f(it.filter)) }
}

private fun fmt(d: Double) = if (d % 1.0 == 0.0) d.toInt().toString() else String.format(Locale.US, "%.1f", d)
private const val NV = "Not publicly stated"

// ============================== CATALOGUE LIST ==============================
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CatalogueScreen(app: AppViewModel, onBack: () -> Unit, openVehicle: (String) -> Unit, openCompare: () -> Unit, vm: CatalogueViewModel = viewModel()) {
    val s by vm.state.collectAsStateWithLifecycle()
    val uid = app.state.collectAsStateWithLifecycle().value.me?.uid
    val c = NearVoltApp.instance.container
    val local by remember(uid) { uid?.let { c.accountStore.data(it) } ?: kotlinx.coroutines.flow.flowOf(LocalAccountData()) }.collectAsStateWithLifecycle(LocalAccountData())
    val compare by CompareTray.ids.collectAsStateWithLifecycle()
    var tab by rememberSaveable { mutableIntStateOf(0) }   // 0 all, 1 favourites, 2 recent
    val category = s.filter.category ?: VehicleCategory.CAR
    var showClaims by rememberSaveable { mutableStateOf(false) }
    Scaffold(containerColor = MaterialTheme.colorScheme.background, topBar = { NvTopBar(stringResource(R.string.cat_title), onBack) },
        bottomBar = { AnimatedVisibility(compare.isNotEmpty()) {
            Surface(color = MaterialTheme.colorScheme.surface, shadowElevation = NvElevation.floating) {
                Row(Modifier.navigationBarsPadding().fillMaxWidth().padding(horizontal = NvSpace.lg, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text(stringResource(R.string.cat_compare_count, compare.size, CompareTray.MAX), Modifier.weight(1f), style = MaterialTheme.typography.titleSmall)
                    TextButton(onClick = { CompareTray.ids.value = emptyList() }) { Text(stringResource(R.string.action_clear_all)) }
                    Button(onClick = openCompare, enabled = compare.size >= 2) { Text(stringResource(R.string.cat_compare)) }
                }
            }
        } }) { pad ->
        val file = s.file
        if (file == null) {
            Box(Modifier.padding(pad).padding(NvSpace.screen)) { if (s.error != null) CenterState(Icons.Outlined.ErrorOutline, stringResource(R.string.cat_title), s.error!!, stringResource(R.string.action_retry), { vm.load() }) else SkeletonList(5) }
            return@Scaffold
        }
        val inCategory = remember(file, category) { file.vehicles.filter { it.kind == category } }
        val filter = s.filter.copy(category = category)
        val base = when (tab) { 1 -> file.vehicles.filter { it.id in local.favVehicles }; 2 -> local.recentVehicles.mapNotNull { id -> file.vehicles.firstOrNull { it.id == id } }; else -> file.vehicles }
        val list = remember(base, filter, tab) { if (tab == 2) CatalogueSearch.apply(base, filter.copy(sort = CatalogueFilter.Sort.BRAND)).let { r -> base.filter { it in r } } else CatalogueSearch.apply(base, filter) }
        val models = remember(list) { CatalogueModel.group(list) }
        val brands = remember(inCategory) { inCategory.map { it.brand }.distinct().sorted() }
        Column(Modifier.padding(pad).fillMaxSize().ambient()) {
        PrimaryScrollableTabRow(category.ordinal, containerColor = Color.Transparent, edgePadding = NvSpace.md) {
            VehicleCategory.entries.forEach { k ->
                Tab(k == category, { vm.filter { it.copy(category = k, brand = null) } }, text = { Text(stringResource(categoryLabel(k)), maxLines = 1) }, icon = { Icon(categoryIcon(k), null) },
                    unselectedContentColor = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
        LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(start = NvSpace.screen, end = NvSpace.screen, top = NvSpace.lg, bottom = NvSpace.xxl), verticalArrangement = Arrangement.spacedBy(NvSpace.md)) {
            if (inCategory.isEmpty()) {
                item(key = "none-${category.key}") { GlassCard { CenterState(categoryIcon(category), stringResource(R.string.cat_none_title, stringResource(categoryLabel(category)).lowercase()),
                    stringResource(R.string.cat_none_body), tone = Tone.Info) } }
                return@LazyColumn
            }
            item(key = "search") {
                OutlinedTextField(s.filter.query, { q -> vm.filter { it.copy(query = q.take(60)) } }, Modifier.fillMaxWidth(), singleLine = true, shape = NvRadius.control,
                    leadingIcon = { Icon(Icons.Outlined.Search, null) }, placeholder = { Text(stringResource(R.string.cat_search_hint)) },
                    trailingIcon = { if (s.filter.query.isNotEmpty()) IconButton(onClick = { vm.filter { it.copy(query = "") } }) { Icon(Icons.Outlined.Close, stringResource(R.string.action_clear_all)) } },
                    keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search))
            }
            item(key = "brands") {
                LazyRow(horizontalArrangement = Arrangement.spacedBy(NvSpace.sm)) {
                    item(key = "all") { FilterChip(s.filter.brand == null, { vm.filter { it.copy(brand = null) } }, label = { Text(stringResource(R.string.cat_all_brands)) }) }
                    items(brands, key = { it }) { b -> FilterChip(s.filter.brand == b, { vm.filter { f -> f.copy(brand = if (f.brand == b) null else b) } },
                        label = { Text(inCategory.first { it.brand == b }.shortBrand) }) }
                }
            }
            item(key = "tabs") {
                SingleChoiceSegmentedButtonRow(Modifier.fillMaxWidth()) {
                    listOf(stringResource(R.string.cat_all), stringResource(R.string.cat_favourites, local.favVehicles.size), stringResource(R.string.cat_recent)).forEachIndexed { i, l ->
                        SegmentedButton(tab == i, { tab = i }, SegmentedButtonDefaults.itemShape(i, 3)) { Text(l, maxLines = 1, overflow = TextOverflow.Ellipsis) }
                    }
                }
            }
            item(key = "filters") {
                Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(NvSpace.sm), verticalAlignment = Alignment.CenterVertically) {
                    var open by remember { mutableStateOf(false) }
                    Box {
                        AssistChip({ open = true }, label = { Text(stringResource(R.string.cat_sort, stringResource(sortLabel(s.filter.sort)))) }, leadingIcon = { Icon(Icons.AutoMirrored.Outlined.Sort, null, Modifier.size(18.dp)) })
                        DropdownMenu(open, { open = false }) { CatalogueFilter.Sort.entries.forEach { so -> DropdownMenuItem({ Text(stringResource(sortLabel(so))) }, { vm.filter { it.copy(sort = so) }; open = false }) } }
                    }
                    FilterChip(s.filter.currentOnly, { vm.filter { it.copy(currentOnly = !it.currentOnly) } }, label = { Text(stringResource(R.string.cat_f_current)) })
                    FilterChip(s.filter.dcOnly, { vm.filter { it.copy(dcOnly = !it.dcOnly) } }, label = { Text(stringResource(R.string.cat_f_dc)) })
                    FilterChip(s.filter.verifiedAcOnly, { vm.filter { it.copy(verifiedAcOnly = !it.verifiedAcOnly) } }, label = { Text(stringResource(R.string.cat_f_verified_ac)) })
                }
            }
            item(key = "count") { Text(stringResource(R.string.cat_results, models.size, list.size), style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant) }
            if (list.isEmpty()) item(key = "empty") { EmptyState(stringResource(R.string.cat_empty), stringResource(if (tab == 1) R.string.cat_empty_fav else R.string.cat_empty_body)) }
            if (tab == 0) items(models, key = { it.modelId }) { m -> ModelCard(m, m.variants.any { it.id in local.favVehicles }, Modifier.animateItem()) { openVehicle(m.lead.id) } }
            else items(list, key = { it.id }) { v ->
                VehicleRow(v, favourite = v.id in local.favVehicles, inCompare = v.id in compare, modifier = Modifier.animateItem(), onClick = { openVehicle(v.id) },
                    onCompare = { CompareTray.toggle(v.id) })
            }
            item(key = "intro") { Text(stringResource(R.string.cat_intro_body, file.meta.researchCutoff ?: "—"), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant) }
            if (category == VehicleCategory.CAR) item(key = "claimsHead") {
                GlassCard(onClick = { showClaims = !showClaims }) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        LeadingBadge(Icons.AutoMirrored.Outlined.HelpOutline, Tone.Warn, 36.dp); Spacer(Modifier.width(NvSpace.md))
                        Column(Modifier.weight(1f)) {
                            Text(stringResource(R.string.cat_claims_title, file.supplementaryClaims.size), style = MaterialTheme.typography.titleSmall)
                            Text(stringResource(R.string.cat_claims_body), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                        Icon(if (showClaims) Icons.Outlined.ExpandLess else Icons.Outlined.ExpandMore, null)
                    }
                }
            }
            if (showClaims && category == VehicleCategory.CAR) items(file.supplementaryClaims, key = { "claim-" + it.model }) { cl ->
                GlassCard {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(cl.model, style = MaterialTheme.typography.titleSmall, modifier = Modifier.weight(1f)); StatusPill(stringResource(R.string.cat_unverified), Tone.Warn)
                    }
                    listOfNotNull(cl.batteryAsPrinted?.let { "Battery (kWh), as printed: $it" }, cl.acAsPrinted?.let { "AC, as printed: $it" }, cl.dcAsPrinted?.let { "DC, as printed: $it" },
                        cl.timeAsPrinted?.let { "Time, as printed: $it" }).forEach { Text(it, style = MaterialTheme.typography.bodySmall) }
                    Text(cl.source, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
        }
        }
    }
}

private fun categoryLabel(k: VehicleCategory) = when (k) { VehicleCategory.CAR -> R.string.cat_tab_cars; VehicleCategory.SCOOTER -> R.string.cat_tab_scooters
    VehicleCategory.MOTORCYCLE -> R.string.cat_tab_motorcycles; VehicleCategory.CYCLE -> R.string.cat_tab_cycles }
private fun categoryIcon(k: VehicleCategory) = when (k) { VehicleCategory.CAR -> Icons.Outlined.DirectionsCar; VehicleCategory.SCOOTER -> Icons.Outlined.ElectricScooter
    VehicleCategory.MOTORCYCLE -> Icons.Outlined.TwoWheeler; VehicleCategory.CYCLE -> Icons.Outlined.ElectricBike }

/** One model with the span of its variants' published figures. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun ModelCard(m: CatalogueModel, favourite: Boolean, modifier: Modifier, onClick: () -> Unit) {
    val v = m.lead
    GlassCard(onClick = onClick, modifier = modifier) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            VehicleArt(v, Modifier.sharedElement("veh-${v.id}").size(92.dp, 68.dp), compact = true)
            Spacer(Modifier.width(NvSpace.md))
            Column(Modifier.weight(1f)) {
                Text(v.shortBrand, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.primary)
                Text(v.model, style = MaterialTheme.typography.titleMedium, maxLines = 2, overflow = TextOverflow.Ellipsis)
                Text(if (m.variants.size > 1) stringResource(R.string.cat_variants, m.variants.size) else v.variant ?: "", style = MaterialTheme.typography.bodySmall, maxLines = 1, overflow = TextOverflow.Ellipsis, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            if (favourite) Icon(Icons.Outlined.Favorite, stringResource(R.string.fav_title), Modifier.size(NvSize.iconSm), tint = MaterialTheme.colorScheme.primary)
            Icon(Icons.Outlined.ChevronRight, null, tint = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        Spacer(Modifier.height(NvSpace.md))
        FlowRow(horizontalArrangement = Arrangement.spacedBy(NvSpace.lg), verticalArrangement = Arrangement.spacedBy(NvSpace.xs)) {
            Fact(Icons.Outlined.BatteryChargingFull, stringResource(R.string.cat_battery), m.span { it.batteryKwh }?.let { "$it kWh" })
            Fact(Icons.Outlined.Route, stringResource(R.string.cat_range), m.span { it.rangeKm }?.let { "$it km*" })
            val dc = m.variants.mapNotNull { it.dcSupported }
            Fact(Icons.Outlined.Bolt, stringResource(R.string.cat_dc_short), when { dc.isEmpty() -> null; dc.all { it } -> "Yes"; dc.none { it } -> "No"; else -> "Some variants" })
        }
        if (m.variants.none { it.isCurrent }) { Spacer(Modifier.height(NvSpace.sm)); StatusPill(v.status ?: NV, Tone.Neutral) }
    }
}

@Composable
private fun Fact(icon: androidx.compose.ui.graphics.vector.ImageVector, label: String, value: String?) = Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.semantics(mergeDescendants = true) { }) {
    Icon(icon, null, Modifier.size(16.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant); Spacer(Modifier.width(NvSpace.xs))
    Text(if (value != null) "$label $value" else "$label: ${NV.lowercase()}", style = MaterialTheme.typography.labelMedium, color = if (value != null) MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.onSurfaceVariant)
}

private fun sortLabel(s: CatalogueFilter.Sort) = when (s) { CatalogueFilter.Sort.BRAND -> R.string.cat_sort_brand; CatalogueFilter.Sort.RANGE -> R.string.cat_sort_range
    CatalogueFilter.Sort.BATTERY -> R.string.cat_sort_battery; CatalogueFilter.Sort.NEWEST -> R.string.cat_sort_newest }

@Composable
private fun VehicleRow(v: CatalogueVehicle, favourite: Boolean, inCompare: Boolean, modifier: Modifier, onClick: () -> Unit, onCompare: () -> Unit) {
    GlassCard(onClick = onClick, modifier = modifier) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            VehicleArt(v, Modifier.size(64.dp, 48.dp), compact = true)
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(v.shortBrand.uppercase(), style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.primary)
                    if (favourite) { Spacer(Modifier.width(4.dp)); Icon(Icons.Outlined.Favorite, null, Modifier.size(12.dp), tint = MaterialTheme.colorScheme.primary) }
                }
                Text(v.model, style = MaterialTheme.typography.titleMedium, maxLines = 2, overflow = TextOverflow.Ellipsis)
                Text(listOfNotNull(v.variant, v.year?.toString()).joinToString(" · "), style = MaterialTheme.typography.bodySmall, maxLines = 1, overflow = TextOverflow.Ellipsis,
                    color = MaterialTheme.colorScheme.onSurfaceVariant)
                Text(listOf(v.batteryKwh?.let { "${fmt(it)} kWh" } ?: "Battery ${NV.lowercase()}", v.rangeKm?.let { "${fmt(it)} km*" } ?: "Range ${NV.lowercase()}",
                    if (v.dcSupported == true) "DC" else if (v.dcSupported == false) "AC only" else "DC ${NV.lowercase()}").joinToString(" · "), style = MaterialTheme.typography.labelMedium)
            }
            IconButton(onClick = onCompare) {
                Icon(if (inCompare) Icons.Outlined.CheckCircle else Icons.AutoMirrored.Outlined.CompareArrows, stringResource(if (inCompare) R.string.cat_compare_remove else R.string.cat_compare_add),
                    tint = if (inCompare) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
        if (!v.isCurrent) Text(v.status ?: "", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

/** Licensed picture when the catalogue has one, otherwise an original illustration of the vehicle type. The illustration is always labelled. */
@Composable
fun VehicleArt(v: CatalogueVehicle, modifier: Modifier, compact: Boolean = false) {
    val ctx = LocalContext.current
    val picture by produceState<android.graphics.Bitmap?>(null, v.thumbnail) { value = v.thumbnail?.let { VehicleThumbs.load(ctx, it, if (compact) 256 else 1080) } }
    val accent = if (v.modelId.hashCode() and 1 == 0) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.secondary
    val body = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.82f)
    val bg = MaterialTheme.colorScheme.surfaceVariant
    val shape = if (compact) NvRadius.control else NvRadius.card
    Box(modifier.clip(shape).background(Brush.linearGradient(listOf(bg, accent.copy(alpha = 0.22f))))
        .semantics { contentDescription = if (picture != null) "${v.shortBrand} ${v.model}" else "Illustration of ${v.model}; not a photograph" }) {
        val pic = picture
        if (pic != null) { androidx.compose.foundation.Image(pic.asImageBitmap(), null, Modifier.fillMaxSize(), contentScale = androidx.compose.ui.layout.ContentScale.Crop); return@Box }
        Canvas(Modifier.fillMaxSize().padding(if (compact) 8.dp else 18.dp)) {
            // Draw in a fixed 2:1 frame so the vehicle keeps its proportions in any box.
            val w = minOf(size.width, size.height * 2f); val h = w / 2f
            translate((size.width - w) / 2f, (size.height - h) / 2f) { if (v.kind == VehicleCategory.CAR) carArt(v, w, h, body, bg, accent) else twoWheelerArt(v.kind, w, h, body, accent) }
        }
        if (!compact) Text(stringResource(R.string.cat_illustration), Modifier.align(Alignment.BottomStart).padding(10.dp).clip(NvRadius.pill)
            .background(MaterialTheme.colorScheme.surface.copy(alpha = 0.85f)).padding(horizontal = 8.dp, vertical = 2.dp), style = MaterialTheme.typography.labelSmall)
    }
}

private fun DrawScope.wheel(x: Float, y: Float, r: Float, tyre: Color, rim: Color) { drawCircle(tyre, r, Offset(x, y)); drawCircle(rim, r * 0.42f, Offset(x, y)) }

private fun DrawScope.carArt(v: CatalogueVehicle, w: Float, h: Float, body: Color, glass: Color, accent: Color) {
    val suv = listOf("XUV", "Harrier", "XEV", "BE ", "Sierra", "Curvv", "VITARA", "Nexon", "Punch").any { v.model.contains(it, true) }
    val roof = if (suv) 0.14f else 0.26f
    val shell = Path().apply {
        moveTo(w * 0.03f, h * 0.70f); quadraticTo(w * 0.02f, h * 0.50f, w * 0.14f, h * 0.47f); lineTo(w * 0.29f, h * (roof + 0.05f)); quadraticTo(w * 0.32f, h * roof, w * 0.40f, h * roof)
        lineTo(w * 0.66f, h * roof); quadraticTo(w * 0.73f, h * roof, w * 0.77f, h * (roof + 0.07f)); lineTo(w * 0.87f, h * 0.47f); quadraticTo(w * 0.98f, h * 0.50f, w * 0.97f, h * 0.70f)
        quadraticTo(w * 0.97f, h * 0.80f, w * 0.92f, h * 0.80f); lineTo(w * 0.08f, h * 0.80f); quadraticTo(w * 0.03f, h * 0.80f, w * 0.03f, h * 0.70f); close() }
    drawPath(shell, body)
    listOf(floatArrayOf(0.255f, 0.345f, 0.50f, 0.50f), floatArrayOf(0.53f, 0.53f, 0.685f, 0.775f)).forEach { g ->
        drawPath(Path().apply { moveTo(w * g[0], h * 0.46f); lineTo(w * g[1], h * (roof + 0.08f)); lineTo(w * g[2], h * (roof + 0.08f)); lineTo(w * g[3], h * 0.46f); close() }, glass) }
    drawLine(accent, Offset(w * 0.06f, h * 0.60f), Offset(w * 0.94f, h * 0.60f), h * 0.03f, StrokeCap.Round)
    listOf(0.23f, 0.77f).forEach { x -> drawCircle(glass, h * 0.17f, Offset(w * x, h * 0.80f)); wheel(w * x, h * 0.80f, h * 0.14f, Brand.Ink, accent) }
}

private fun DrawScope.twoWheelerArt(k: VehicleCategory, w: Float, h: Float, body: Color, accent: Color) {
    val r = h * if (k == VehicleCategory.SCOOTER) 0.17f else 0.23f
    val y = h * 0.95f - r; val back = w * 0.29f; val front = w * 0.71f
    val line = h * if (k == VehicleCategory.CYCLE) 0.035f else 0.06f
    fun l(x1: Float, y1: Float, x2: Float, y2: Float, c: Color = body, sw: Float = line) = drawLine(c, Offset(w * x1, h * y1), Offset(w * x2, h * y2), sw, StrokeCap.Round)
    if (k == VehicleCategory.CYCLE) listOf(back, front).forEach { drawCircle(body, r, Offset(it, y), style = Stroke(h * 0.03f)) } else listOf(back, front).forEach { wheel(it, y, r, Brand.Ink, accent) }
    when (k) {
        VehicleCategory.CYCLE -> { val yy = y / h; l(0.29f, yy, 0.42f, 0.38f); l(0.42f, 0.38f, 0.64f, 0.36f); l(0.42f, 0.34f, 0.49f, yy); l(0.29f, yy, 0.49f, yy); l(0.49f, yy, 0.64f, 0.36f, accent, h * 0.07f); l(0.62f, 0.20f, 0.71f, yy); l(0.57f, 0.19f, 0.66f, 0.18f); l(0.38f, 0.32f, 0.46f, 0.32f) }
        VehicleCategory.SCOOTER -> { l(0.62f, 0.16f, 0.71f, 0.72f); l(0.57f, 0.17f, 0.66f, 0.13f); l(0.66f, 0.44f, 0.60f, 0.76f, accent, h * 0.09f); l(0.40f, 0.76f, 0.60f, 0.76f, body, h * 0.09f); l(0.28f, 0.60f, 0.42f, 0.66f, body, h * 0.20f); l(0.28f, 0.40f, 0.45f, 0.42f, accent, h * 0.07f) }
        else -> { l(0.60f, 0.22f, 0.71f, 0.70f); l(0.55f, 0.20f, 0.63f, 0.18f); l(0.47f, 0.40f, 0.60f, 0.38f, body, h * 0.18f); l(0.28f, 0.36f, 0.44f, 0.42f, accent, h * 0.07f); l(0.42f, 0.62f, 0.56f, 0.62f, body, h * 0.20f); l(0.29f, 0.70f, 0.44f, 0.58f) }
    }
}

// ============================== VEHICLE DETAIL ==============================
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun VehicleDetailScreen(app: AppViewModel, id: String, onBack: () -> Unit, openCompare: () -> Unit, openMap: () -> Unit, openEmergency: () -> Unit, openGarage: () -> Unit,
                        askVolt: (String, VehicleSeed) -> Unit, vm: CatalogueViewModel = viewModel()) {
    val s by vm.state.collectAsStateWithLifecycle()
    val me = app.state.collectAsStateWithLifecycle().value.me ?: return
    val c = NearVoltApp.instance.container
    val local by remember(me.uid) { c.accountStore.data(me.uid) }.collectAsStateWithLifecycle(LocalAccountData())
    val disco by c.discovery.collectAsStateWithLifecycle()
    val compare by CompareTray.ids.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    val ctx = LocalContext.current
    val snack = remember { SnackbarHostState() }
    var selected by rememberSaveable(id) { mutableStateOf(id) }
    val v = s.file?.vehicles?.firstOrNull { it.id == selected }
    val variants = remember(s.file, v?.modelId) { s.file?.vehicles.orEmpty().filter { it.modelId == v?.modelId } }
    var garageDraft by remember { mutableStateOf<GarageVehicle?>(null) }
    var report by remember { mutableStateOf(false) }
    val msgCompareFull = stringResource(R.string.cat_compare_full, CompareTray.MAX)
    val msgAdded = stringResource(R.string.cat_added_garage)
    val msgSent = stringResource(R.string.report_sent)
    LaunchedEffect(v?.id) { if (v != null) c.accountStore.update(me.uid) { LocalRules.viewedVehicle(it, v.id) } }
    Scaffold(containerColor = MaterialTheme.colorScheme.background, topBar = { NvTopBar(v?.model ?: stringResource(R.string.cat_title), onBack) { if (v != null) {
            val fav = v.id in local.favVehicles
            IconButton(onClick = { scope.launch { c.accountStore.update(me.uid) { LocalRules.toggleFavVehicle(it, v.id) } } }) {
                Icon(if (fav) Icons.Outlined.Favorite else Icons.Outlined.FavoriteBorder, stringResource(if (fav) R.string.fav_remove else R.string.fav_add), tint = MaterialTheme.colorScheme.primary) }
        } } }, snackbarHost = { SnackbarHost(snack) }) { pad ->
        if (v == null) {
            Box(Modifier.padding(pad).padding(NvSpace.screen)) { when {
                s.error != null -> CenterState(Icons.Outlined.ErrorOutline, stringResource(R.string.cat_title), s.error!!, stringResource(R.string.action_retry), { vm.load() })
                s.file == null -> SkeletonList(3)
                else -> CenterState(Icons.Outlined.SearchOff, stringResource(R.string.cat_empty), id) } }
            return@Scaffold
        }
        val reduced = rememberReducedMotion()
        Column(Modifier.padding(pad).fillMaxSize().ambient().verticalScroll(rememberScrollState()).padding(NvSpace.screen), verticalArrangement = Arrangement.spacedBy(NvSpace.md)) {
            Crossfade(v, Modifier.sharedElement("veh-$id"), if (reduced) snap() else tween(NvDuration.normal), label = "vehicle") { VehicleArt(it, Modifier.fillMaxWidth().height(190.dp)) }
            Column {
                Text(v.brand, style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.primary)
                Text(v.model, style = MaterialTheme.typography.headlineMedium)
                v.variant?.let { Text(it, style = MaterialTheme.typography.bodyLarge, color = MaterialTheme.colorScheme.onSurfaceVariant) }
            }
            if (variants.size > 1) VariantSelector(variants, v.id) { selected = it }
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.horizontalScroll(rememberScrollState())) {
                StatusPill(v.status ?: "Status unknown", if (v.isCurrent) Tone.Good else Tone.Neutral)
                v.year?.let { StatusPill(stringResource(R.string.cat_year, it), Tone.Neutral) }
                v.ownership?.let { StatusPill(it, Tone.Neutral) }
            }
            // ---- actions
            PrimaryButton(stringResource(R.string.cat_add_garage), { garageDraft = GarageVehicle(UUID.randomUUID().toString(), v.kind.vehicleType, v.acConnector ?: v.dcConnector ?: (me.vehicle?.connector ?: "TYPE2_AC"),
                make = v.shortBrand, model = v.title.take(40), batteryKwh = v.batteryKwh, catalogueId = v.id) }, icon = Icons.Outlined.Add)
            Row(horizontalArrangement = Arrangement.spacedBy(NvSpace.sm)) {
                SecondaryButton(stringResource(R.string.cat_ask_volt), { askVolt(ctxQuestion(v), VehicleSeed.of(v)) }, Modifier.weight(1f), icon = Icons.Outlined.AutoAwesome)
                SecondaryButton(stringResource(R.string.cat_find_compatible), openMap, Modifier.weight(1f), icon = Icons.Outlined.Map)
            }
            Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(NvSpace.sm)) {
                FilterChip(v.id in compare, { if (!CompareTray.toggle(v.id)) scope.launch { snack.showSnackbar(msgCompareFull) } }, label = { Text(stringResource(if (v.id in compare) R.string.cat_compare_remove else R.string.cat_compare_add)) },
                    leadingIcon = { Icon(Icons.AutoMirrored.Outlined.CompareArrows, null, Modifier.size(18.dp)) })
                if (compare.size >= 2) AssistChip(openCompare, label = { Text(stringResource(R.string.cat_compare)) })
                AssistChip(openEmergency, label = { Text(stringResource(R.string.home_emergency)) }, leadingIcon = { Icon(Icons.Outlined.Sos, null, Modifier.size(18.dp)) })
            }
            // ---- specs
            SectionHeader(stringResource(R.string.cat_specs))
            listOf(
                Triple(stringResource(R.string.cat_battery), v.batteryKwh?.let { "${fmt(it)} kWh" }, v.batteryEvidence) to Icons.Outlined.BatteryChargingFull,
                Triple(stringResource(R.string.cat_range), v.rangeKm?.let { "${fmt(it)} km" }, v.rangeStandard?.let { "claimed · $it" }) to Icons.Outlined.Route,
                Triple(stringResource(R.string.cat_motor), v.motorKw?.let { "${fmt(it)} kW" }, null) to Icons.Outlined.Speed,
                Triple(stringResource(R.string.cat_ac_max), v.acMaxKw?.let { "${fmt(it)} kW" }, "on-board charger limit") to Icons.Outlined.Power,
                Triple(stringResource(R.string.cat_dc_max), if (v.dcSupported == false) "No DC" else v.dcMaxKw?.let { "${fmt(it)} kW" }, "peak, not sustained".takeIf { v.dcSupported != false }) to Icons.Outlined.Bolt,
                Triple(stringResource(R.string.cat_dc_10_80), if (v.dcSupported == false) "No DC" else v.dc10to80min?.let { "${it.toInt()} min" }, null) to Icons.Outlined.Timer,
            ).chunked(2).forEach { pair ->
                Row(Modifier.height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(NvSpace.md)) {
                    pair.forEach { (t, icon) -> MetricTile(t.first, t.second ?: NV, Modifier.weight(1f).fillMaxHeight(), icon, t.third?.takeIf { t.second != null }, muted = t.second == null) }
                }
            }
            GlassCard {
                Spec(stringResource(R.string.cat_ac), when (v.acSupported) { true -> v.acConnectorLabel ?: "Supported"; false -> "Not supported"; null -> null }, null)
                Spec(stringResource(R.string.cat_dc), when (v.dcSupported) { true -> v.dcConnectorLabel ?: "Supported"; false -> "Not supported"; null -> null }, null)
                Spec(stringResource(R.string.cat_charging_evidence), v.chargingEvidence, null)
            }
            // ---- charging times: claims vs estimate, never mixed
            SectionHeader(stringResource(R.string.cat_charge_times))
            GlassCard {
                Text(stringResource(R.string.cat_claims_head), style = MaterialTheme.typography.titleSmall)
                val claims = ChargeTime.claims(v)
                if (claims.isEmpty()) Text(stringResource(R.string.cat_no_claims), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                claims.forEach { cl -> Spec("${cl.label} · ${cl.window}", cl.value, null) }
                Text(stringResource(R.string.cat_dc_no_extrapolate), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            VehicleEstimator(v, local.garage.firstOrNull { it.catalogueId == v.id }?.batteryPercent)
            // ---- compatibility against the hosts of this session's last search (no new request; approximate areas only)
            SectionHeader(stringResource(R.string.cat_compat))
            GlassCard {
                val hosts = disco.nearby?.items.orEmpty()
                if (hosts.isEmpty()) Text(stringResource(R.string.cat_compat_none), style = MaterialTheme.typography.bodyMedium)
                else {
                    val res = hosts.map { CompatibilityEngine.screen(v, it.connectors, it.powerKw, it.chargerType) }
                    val m = res.count { it.level == CompatibilityEngine.Level.SCREENED_MATCH }; val u = res.count { it.level == CompatibilityEngine.Level.UNVERIFIED }
                    val x = res.count { it.level == CompatibilityEngine.Level.INCOMPATIBLE }
                    Text(stringResource(R.string.cat_compat_summary, hosts.size, m, u, x), style = MaterialTheme.typography.bodyMedium)
                }
                Text(stringResource(R.string.cat_compat_note), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                TextButton(onClick = openMap) { Text(stringResource(R.string.cat_request_via_map)) }
            }
            // ---- sources
            SectionHeader(stringResource(R.string.cat_sources))
            GlassCard {
                v.sourceUrl?.let { u -> TextButton(onClick = { Links.open(ctx, u) }) { Icon(Icons.AutoMirrored.Outlined.OpenInNew, null, Modifier.size(16.dp)); Spacer(Modifier.width(6.dp)); Text(host(u), maxLines = 1, overflow = TextOverflow.Ellipsis) } }
                v.secondarySourceUrl?.let { u -> TextButton(onClick = { Links.open(ctx, u) }) { Icon(Icons.AutoMirrored.Outlined.OpenInNew, null, Modifier.size(16.dp)); Spacer(Modifier.width(6.dp)); Text(host(u), maxLines = 1, overflow = TextOverflow.Ellipsis) } }
                Text(stringResource(R.string.cat_checked, v.checkedAt ?: "—"), style = MaterialTheme.typography.bodySmall)
                v.notes?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant) }
                TextButton(onClick = { report = true }) { Icon(Icons.Outlined.Flag, null, Modifier.size(16.dp)); Spacer(Modifier.width(6.dp)); Text(stringResource(R.string.cat_report)) }
            }
            Spacer(Modifier.height(24.dp))
        }
    }
    garageDraft?.let { d ->
        VehicleDialog(d, isPrimary = false, catalogueNote = if (v?.verifiedConnectors.isNullOrEmpty()) stringResource(R.string.cat_garage_connector_unverified) else stringResource(R.string.cat_garage_connector_verified),
            onDismiss = { garageDraft = null }) { saved ->
            garageDraft = null
            scope.launch { c.accountStore.update(me.uid) { LocalRules.upsertVehicle(it, saved) }; snack.showSnackbar(msgAdded) }
        }
    }
    if (report && v != null) ReportDialog(title = stringResource(R.string.cat_report), hint = stringResource(R.string.cat_report_hint), category = "other",
        prefix = "[Vehicle data] ${v.id} ${v.brand} ${v.title}: ", onDismiss = { report = false }) { scope.launch { snack.showSnackbar(msgSent) } }
}

/** Chips for every variant plus previous and next, so the choice also works with one thumb. */
@Composable
private fun VariantSelector(variants: List<CatalogueVehicle>, selected: String, onSelect: (String) -> Unit) {
    val i = variants.indexOfFirst { it.id == selected }
    val row = androidx.compose.foundation.lazy.rememberLazyListState(maxOf(i, 0))
    LaunchedEffect(i) { if (i >= 0) row.animateScrollToItem(i) }
    Column(verticalArrangement = Arrangement.spacedBy(NvSpace.xs)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(stringResource(R.string.cat_variant_of, i + 1, variants.size), Modifier.weight(1f), style = MaterialTheme.typography.titleSmall)
            IconButton(onClick = { onSelect(variants[i - 1].id) }, enabled = i > 0) { Icon(Icons.Outlined.ChevronLeft, stringResource(R.string.cat_variant_prev)) }
            IconButton(onClick = { onSelect(variants[i + 1].id) }, enabled = i < variants.lastIndex) { Icon(Icons.Outlined.ChevronRight, stringResource(R.string.cat_variant_next)) }
        }
        LazyRow(state = row, horizontalArrangement = Arrangement.spacedBy(NvSpace.sm)) {
            items(variants, key = { it.id }) { x -> FilterChip(x.id == selected, { onSelect(x.id) }, label = { Text(x.variant ?: x.model) }) }
        }
    }
}

private fun host(u: String) = runCatching { java.net.URI(u).host?.removePrefix("www.") }.getOrNull() ?: u
private fun ctxQuestion(v: CatalogueVehicle) = if (v.batteryKwh != null) "How long to charge ${fmt(v.batteryKwh)} kWh from 20% to 80%" else "Is ${v.model} compatible with my charger?"

/** Vehicle context handed to VOLT AI. Only catalogue facts (null when unverified). */
data class VehicleSeed(val label: String, val capacity: Double?, val connector: String?) {
    companion object { fun of(v: CatalogueVehicle) = VehicleSeed("${v.shortBrand} ${v.model}", v.batteryKwh, v.acConnectorLabel?.takeIf { v.acConnector != null }?.lowercase()) }
}

@Composable
private fun Spec(label: String, value: String?, note: String?) {
    Row(Modifier.fillMaxWidth().padding(vertical = 3.dp), verticalAlignment = Alignment.Top) {
        Text(label, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.weight(0.45f))
        Column(Modifier.weight(0.55f), horizontalAlignment = Alignment.End) {
            Text(value ?: NV, style = MaterialTheme.typography.bodyMedium, fontWeight = if (value != null) FontWeight.SemiBold else FontWeight.Normal,
                color = if (value != null) MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.onSurfaceVariant)
            if (value != null && note != null) Text(note, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

@Composable
private fun VehicleEstimator(v: CatalogueVehicle, savedPct: Int?) {
    var cur by remember(savedPct) { mutableFloatStateOf((savedPct ?: 20).toFloat()) }
    var target by remember { mutableFloatStateOf(80f) }
    var charger by rememberSaveable { mutableFloatStateOf(3.3f) }
    GlassCard(accent = true) {
        Text(stringResource(R.string.cat_estimate_head), style = MaterialTheme.typography.titleSmall)
        if (v.batteryKwh == null) { Text(stringResource(R.string.cat_estimate_no_battery), style = MaterialTheme.typography.bodySmall); return@GlassCard }
        Text(stringResource(R.string.cat_charger_power), style = MaterialTheme.typography.labelMedium)
        Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            listOf(2.2f, 3.3f, 7.2f, 11f).forEach { p -> FilterChip(charger == p, { charger = p }, label = { Text("${fmt(p.toDouble())} kW AC") }) }
        }
        Text(stringResource(R.string.est_current, cur.toInt()), style = MaterialTheme.typography.bodyMedium)
        Slider(cur, { cur = it; if (target <= it) target = (it + 1).coerceAtMost(100f) }, valueRange = 0f..99f)
        Text(stringResource(R.string.est_target, target.toInt()), style = MaterialTheme.typography.bodyMedium)
        Slider(target, { target = it.coerceAtLeast(cur + 1) }, valueRange = 1f..100f)
        val e = ChargeTime.acEstimate(v, cur.toDouble(), target.toDouble(), charger.toDouble())
        if (e != null) {
            Text("≈ ${ChargeTime.hours(e.hours)}", style = MaterialTheme.typography.headlineSmall, color = MaterialTheme.colorScheme.primary)
            Text(stringResource(R.string.cat_estimate_detail, String.format(Locale.US, "%.1f", e.energyKwh), cur.toInt(), target.toInt(), e.powerBasis), style = MaterialTheme.typography.bodySmall)
            Text(e.assumptions, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        } else Text(stringResource(R.string.est_invalid), style = MaterialTheme.typography.bodySmall)
    }
}

// ============================== COMPARE ==============================
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CompareScreen(onBack: () -> Unit, openVehicle: (String) -> Unit, vm: CatalogueViewModel = viewModel()) {
    val s by vm.state.collectAsStateWithLifecycle()
    val ids by CompareTray.ids.collectAsStateWithLifecycle()
    val list = ids.mapNotNull { id -> s.file?.vehicles?.firstOrNull { it.id == id } }
    Scaffold(containerColor = MaterialTheme.colorScheme.background, topBar = { NvTopBar(stringResource(R.string.cat_compare), onBack) }) { pad ->
        if (list.size < 2) { Box(Modifier.padding(pad)) { EmptyState(stringResource(R.string.cat_compare_empty), stringResource(R.string.cat_compare_empty_body), stringResource(R.string.action_back), onBack) }; return@Scaffold }
        val rows: List<Pair<Int, (CatalogueVehicle) -> String?>> = listOf(
            R.string.cat_battery to { v -> v.batteryKwh?.let { "${fmt(it)} kWh" } }, R.string.cat_range to { v -> v.rangeKm?.let { "${fmt(it)} km${v.rangeStandard?.let { s -> " ($s)" } ?: ""}" } },
            R.string.cat_motor to { v -> v.motorKw?.let { "${fmt(it)} kW" } }, R.string.cat_ac to { v -> when (v.acSupported) { true -> v.acConnectorLabel ?: "Yes"; false -> "No"; null -> null } }, R.string.cat_ac_max to { v -> v.acMaxKw?.let { "${fmt(it)} kW" } },
            R.string.cat_dc to { v -> when (v.dcSupported) { true -> v.dcConnectorLabel ?: "Yes"; false -> "No"; null -> null } }, R.string.cat_dc_max to { v -> v.dcMaxKw?.let { "${fmt(it)} kW" } },
            R.string.cat_ac_0_100 to { v -> v.ac0to100h?.let { ChargeTime.hours(it) } }, R.string.cat_dc_10_80 to { v -> v.dc10to80min?.let { "${it.toInt()} min" } },
            R.string.cat_year_label to { v -> v.year?.toString() }, R.string.cat_status to { v -> v.status })
        Column(Modifier.padding(pad).fillMaxSize().ambient().verticalScroll(rememberScrollState()).padding(NvSpace.lg), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                list.forEach { v -> GlassCard(onClick = { openVehicle(v.id) }, modifier = Modifier.weight(1f)) {
                    VehicleArt(v, Modifier.fillMaxWidth().height(56.dp), compact = true)
                    Text(v.shortBrand, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.primary)
                    Text(v.model, style = MaterialTheme.typography.titleSmall, maxLines = 2, overflow = TextOverflow.Ellipsis)
                    Text(v.variant ?: "", style = MaterialTheme.typography.labelSmall, maxLines = 2, overflow = TextOverflow.Ellipsis)
                    TextButton(onClick = { CompareTray.toggle(v.id) }, contentPadding = PaddingValues(0.dp)) { Text(stringResource(R.string.action_remove)) }
                } }
            }
            rows.forEach { (label, get) ->
                GlassCard {
                    Text(stringResource(label), style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        list.forEach { v -> val x = get(v)
                            Text(x ?: NV, Modifier.weight(1f), style = MaterialTheme.typography.bodyMedium, fontWeight = if (x != null) FontWeight.SemiBold else FontWeight.Normal,
                                color = if (x != null) MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.onSurfaceVariant) }
                    }
                }
            }
            Text(stringResource(R.string.cat_compare_note), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

// ============================== shared: report / feedback via existing support tickets ==============================
/** Sends through the existing /support/tickets API (existing categories; no backend change). Nothing is "sent" unless the server accepts it. */
@Composable
fun ReportDialog(title: String, hint: String, category: String, prefix: String, onDismiss: () -> Unit, onSent: () -> Unit) {
    val repo = NearVoltApp.instance.container.repo
    val scope = rememberCoroutineScope()
    var text by remember { mutableStateOf("") }; var busy by remember { mutableStateOf(false) }; var err by remember { mutableStateOf<String?>(null) }
    AlertDialog(modifier = NvDialog.modifier, properties = NvDialog.properties, onDismissRequest = { if (!busy) onDismiss() }, title = { Text(title) }, text = {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedTextField(text, { text = it.take(1500) }, Modifier.fillMaxWidth().heightIn(min = 120.dp), label = { Text(hint) })
            Text(stringResource(R.string.report_privacy), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            InlineMessage(err)
        }
    }, confirmButton = {
        TextButton(enabled = !busy && text.trim().length >= 5, onClick = { busy = true; scope.launch {
            when (val r = repo.createTicket(TicketBody(category, (prefix + text.trim()).take(2000)))) { is ApiResult.Ok -> { onDismiss(); onSent() }; is ApiResult.Err -> err = r.message }
            busy = false } }) { if (busy) CircularProgressIndicator(Modifier.size(18.dp), strokeWidth = 2.dp) else Text(stringResource(R.string.action_submit)) }
    }, dismissButton = { TextButton(enabled = !busy, onClick = onDismiss) { Text(stringResource(R.string.action_cancel)) } })
}
