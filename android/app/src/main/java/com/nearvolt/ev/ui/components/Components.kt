package com.nearvolt.ev.ui.components

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.KeyboardArrowRight
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.CloudOff
import androidx.compose.material.icons.outlined.ErrorOutline
import androidx.compose.material.icons.outlined.Inbox
import androidx.compose.material.icons.outlined.Info
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.nearvolt.ev.R
import com.nearvolt.ev.data.api.ApiResult
import com.nearvolt.ev.ui.theme.*

/** Main action: emerald, one per screen where possible. Presses scale down slightly; [loading] keeps the button's width and blocks repeat taps. */
@Composable
fun PrimaryButton(text: String, onClick: () -> Unit, modifier: Modifier = Modifier, enabled: Boolean = true, loading: Boolean = false, danger: Boolean = false, icon: ImageVector? = null) {
    val src = remember { MutableInteractionSource() }
    val c = MaterialTheme.colorScheme
    Button(onClick = hapticClick(onClick), enabled = enabled && !loading, interactionSource = src,
        modifier = modifier.fillMaxWidth().heightIn(min = NvSize.button).pressScale(src),
        shape = NvRadius.control,
        colors = ButtonDefaults.buttonColors(containerColor = if (danger) c.error else c.primary, contentColor = if (danger) c.onError else c.onPrimary,
            disabledContainerColor = if (loading) (if (danger) c.error else c.primary).copy(alpha = 0.75f) else c.surfaceVariant,
            disabledContentColor = if (loading) (if (danger) c.onError else c.onPrimary) else c.onSurfaceVariant)) {
        if (loading) CircularProgressIndicator(Modifier.size(NvSize.iconSm), strokeWidth = 2.dp, color = LocalContentColor.current)
        else {
            if (icon != null) { Icon(icon, null, Modifier.size(NvSize.iconSm)); Spacer(Modifier.width(NvSpace.sm)) }
            Text(text, style = MaterialTheme.typography.labelLarge, textAlign = TextAlign.Center)
        }
    }
}

/** Supporting action: quiet outline on the card colour. */
@Composable
fun SecondaryButton(text: String, onClick: () -> Unit, modifier: Modifier = Modifier, enabled: Boolean = true, icon: ImageVector? = null) {
    val src = remember { MutableInteractionSource() }
    OutlinedButton(onClick = onClick, enabled = enabled, interactionSource = src, modifier = modifier.fillMaxWidth().heightIn(min = NvSize.buttonCompact).pressScale(src),
        shape = NvRadius.control, border = BorderStroke(NvBorder.hairline, if (enabled) MaterialTheme.colorScheme.outline.copy(alpha = 0.55f) else MaterialTheme.colorScheme.outlineVariant),
        colors = ButtonDefaults.outlinedButtonColors(contentColor = MaterialTheme.colorScheme.onSurface)) {
        if (icon != null) { Icon(icon, null, Modifier.size(NvSize.iconSm), tint = if (enabled) MaterialTheme.colorScheme.primary else LocalContentColor.current); Spacer(Modifier.width(NvSpace.sm)) }
        Text(text, style = MaterialTheme.typography.labelLarge, textAlign = TextAlign.Center)
    }
}

@Composable
fun SectionTitle(text: String, modifier: Modifier = Modifier) =
    Text(text, style = MaterialTheme.typography.titleMedium, modifier = modifier.semantics { heading() })

/** Standard card. Same surface as [GlassCard] without an accent, so every card in the app shares one style. */
@Composable
fun NvCard(modifier: Modifier = Modifier, onClick: (() -> Unit)? = null, content: @Composable ColumnScope.() -> Unit) = GlassCard(modifier, onClick, content = content)

enum class Tone { Good, Info, Warn, Bad, Neutral }

/** Background and foreground for a [Tone]; the only place tones are mapped to colours. */
@Composable
@ReadOnlyComposable
fun toneColors(tone: Tone): Pair<Color, Color> { val c = MaterialTheme.colorScheme; val n = NvTheme.colors; return when (tone) {
    Tone.Good -> n.successContainer to n.onSuccessContainer
    Tone.Info -> n.infoContainer to n.onInfoContainer
    Tone.Warn -> n.warningContainer to n.onWarningContainer
    Tone.Bad -> c.errorContainer to c.onErrorContainer
    Tone.Neutral -> c.surfaceVariant to c.onSurfaceVariant
} }

@Composable
fun StatusPill(text: String, tone: Tone) {
    val (bg, fg) = toneColors(tone)
    Row(Modifier.background(bg, NvRadius.pill).padding(horizontal = 10.dp, vertical = 5.dp), verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.size(6.dp).background(fg, CircleShape)); Spacer(Modifier.width(6.dp))
        Text(text, color = fg, style = MaterialTheme.typography.labelMedium)
    }
}

/** One labelled figure (range, power, distance…). Use inside a Row with weights. */
@Composable
fun MetricTile(label: String, value: String, modifier: Modifier = Modifier, icon: ImageVector? = null, note: String? = null, muted: Boolean = false) {
    Column(modifier.background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = if (NvTheme.colors.dark) 0.55f else 0.6f), NvRadius.control).padding(NvSpace.md).semantics(mergeDescendants = true) {}) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            if (icon != null) { Icon(icon, null, Modifier.size(15.dp), tint = MaterialTheme.colorScheme.primary); Spacer(Modifier.width(6.dp)) }
            Text(label, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        Spacer(Modifier.height(NvSpace.xs))
        Text(value, style = if (muted) MaterialTheme.typography.bodyMedium else MaterialTheme.typography.titleMedium, color = if (muted) MaterialTheme.colorScheme.onSurfaceVariant else MaterialTheme.colorScheme.onSurface)
        if (note != null) Text(note, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

/** Tappable settings/list row with a leading icon and an optional trailing slot (chevron by default). */
@Composable
fun NvRow(icon: ImageVector, title: String, subtitle: String? = null, onClick: (() -> Unit)? = null, tone: Tone = Tone.Good, trailing: (@Composable () -> Unit)? = null) {
    Row(Modifier.fillMaxWidth().clip(NvRadius.control).then(if (onClick != null) Modifier.clickable(role = Role.Button, onClick = onClick) else Modifier).heightIn(min = 56.dp).padding(vertical = NvSpace.sm),
        verticalAlignment = Alignment.CenterVertically) {
        LeadingBadge(icon, tone); Spacer(Modifier.width(NvSpace.md))
        Column(Modifier.weight(1f)) {
            Text(title, style = MaterialTheme.typography.titleSmall)
            if (subtitle != null) Text(subtitle, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        if (trailing != null) { Spacer(Modifier.width(NvSpace.sm)); trailing() }
        else if (onClick != null) Icon(Icons.AutoMirrored.Outlined.KeyboardArrowRight, null, tint = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

/** Card holding [NvRow]s of one group, with an optional heading above it. */
@Composable
fun RowGroup(title: String? = null, content: @Composable ColumnScope.() -> Unit) {
    if (title != null) { SectionTitle(title); Spacer(Modifier.height(NvSpace.sm)) }
    GlassCard(content = content)
}

/** Full-width centred state for empty, error and "not yet" cases. */
@Composable
fun CenterState(icon: ImageVector, title: String, body: String, action: String? = null, onAction: (() -> Unit)? = null, tone: Tone = Tone.Good) {
    Column(Modifier.fillMaxWidth().padding(horizontal = NvSpace.xxl, vertical = NvSpace.huge), horizontalAlignment = Alignment.CenterHorizontally) {
        LeadingBadge(icon, tone, 64.dp)
        Spacer(Modifier.height(NvSpace.lg))
        Text(title, style = MaterialTheme.typography.titleLarge, textAlign = TextAlign.Center, modifier = Modifier.semantics { heading() })
        Spacer(Modifier.height(6.dp))
        Text(body, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, textAlign = TextAlign.Center)
        if (action != null && onAction != null) { Spacer(Modifier.height(NvSpace.xl)); PrimaryButton(action, onAction, Modifier.widthIn(max = 280.dp)) }
    }
}

@Composable
fun ErrorState(err: ApiResult.Err, onRetry: () -> Unit) = CenterState(
    if (err.isOffline) Icons.Outlined.CloudOff else Icons.Outlined.ErrorOutline,
    stringResource(if (err.isOffline) R.string.state_offline_title else R.string.state_error_title), err.message, stringResource(R.string.action_retry), onRetry, if (err.isOffline) Tone.Warn else Tone.Bad)

@Composable
fun EmptyState(title: String, body: String, action: String? = null, onAction: (() -> Unit)? = null) = CenterState(Icons.Outlined.Inbox, title, body, action, onAction, Tone.Neutral)

@Composable
fun LoadingState(modifier: Modifier = Modifier) = SkeletonList(3, modifier.padding(20.dp))

/** Success or error feedback next to the action that caused it. Announced by TalkBack; fades without moving when motion is reduced. */
@Composable
fun InlineMessage(text: String?, isError: Boolean = true) {
    val reduced = rememberReducedMotion()
    AnimatedVisibility(text != null, enter = if (reduced) fadeIn(snap()) else fadeIn(tween(NvDuration.normal)) + expandVertically(tween(NvDuration.normal)),
        exit = if (reduced) fadeOut(snap()) else fadeOut(tween(NvDuration.fast)) + shrinkVertically(tween(NvDuration.normal))) {
        Banner(text.orEmpty(), if (isError) Tone.Bad else Tone.Good, Modifier.padding(vertical = 6.dp))
    }
}

/** Tinted note with an icon and an optional action (offline, preview, waiting for the server…). */
@Composable
fun Banner(text: String, tone: Tone, modifier: Modifier = Modifier, icon: ImageVector? = null, action: String? = null, onAction: (() -> Unit)? = null) {
    val (bg, fg) = toneColors(tone)
    Row(modifier.fillMaxWidth().background(bg, NvRadius.control).padding(start = NvSpace.md, end = if (action != null) NvSpace.xs else NvSpace.md).heightIn(min = 44.dp).semantics { liveRegion = LiveRegionMode.Polite },
        verticalAlignment = Alignment.CenterVertically) {
        Icon(icon ?: when (tone) { Tone.Good -> Icons.Outlined.CheckCircle; Tone.Bad -> Icons.Outlined.ErrorOutline; else -> Icons.Outlined.Info }, null, Modifier.size(20.dp), tint = fg)
        Spacer(Modifier.width(10.dp))
        val below = action != null && (action.length > 12 || androidx.compose.ui.platform.LocalDensity.current.fontScale > 1.35f)     // a long action would squeeze the message
        Column(Modifier.weight(1f)) {
            Text(text, Modifier.padding(vertical = 10.dp), color = fg, style = MaterialTheme.typography.bodyMedium)
            if (below && onAction != null) OutlinedButton(onClick = onAction, Modifier.padding(bottom = NvSpace.sm), shape = NvRadius.control, colors = ButtonDefaults.outlinedButtonColors(contentColor = fg), border = BorderStroke(1.dp, fg.copy(alpha = 0.5f))) { Text(action!!, style = MaterialTheme.typography.labelLarge) }
        }
        if (action != null && !below && onAction != null) TextButton(onClick = onAction, colors = ButtonDefaults.textButtonColors(contentColor = fg)) { Text(action, style = MaterialTheme.typography.labelLarge) }
    }
}

@Composable
fun CheckRow(checked: Boolean, onChange: (Boolean) -> Unit, label: String) {
    Row(Modifier.fillMaxWidth().heightIn(min = 48.dp).toggleable(value = checked, role = Role.Checkbox, onValueChange = onChange), verticalAlignment = Alignment.CenterVertically) {
        Checkbox(checked = checked, onCheckedChange = null)
        Spacer(Modifier.width(8.dp))
        Text(label, style = MaterialTheme.typography.bodyMedium)
    }
}

/** Shared setup for dialogs with a text field: they use the full phone width, so labels and the keyboard fit at large text sizes. */
object NvDialog {
    val properties = androidx.compose.ui.window.DialogProperties(usePlatformDefaultWidth = false)
    val modifier = Modifier.padding(horizontal = NvSpace.lg)
    @Composable fun scroll(base: Modifier = Modifier) = base.verticalScroll(androidx.compose.foundation.rememberScrollState())
}

/** Tab labels, avatars and other fixed-size spots: text still grows with the phone's font size, up to the point where it would be cut off. */
@Composable
fun CompactText(content: @Composable () -> Unit) {
    val d = androidx.compose.ui.platform.LocalDensity.current
    val narrow = with(d) { androidx.compose.ui.platform.LocalWindowInfo.current.containerSize.width.toDp() } < 360.dp
    androidx.compose.runtime.CompositionLocalProvider(androidx.compose.ui.platform.LocalDensity provides androidx.compose.ui.unit.Density(d.density, d.fontScale.coerceAtMost(if (narrow) 1f else 1.2f)), content = content)
}

/** Two items at opposite ends of a line. The second moves to its own line when the text is too large for both. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun WrapEnds(modifier: Modifier = Modifier, content: @Composable FlowRowScope.() -> Unit) =
    FlowRow(modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalArrangement = Arrangement.spacedBy(NvSpace.xs), itemVerticalAlignment = Alignment.CenterVertically, content = content)

/** Two equal tiles side by side, or stacked when large text would break words. */
@Composable
fun TilePair(modifier: Modifier, first: @Composable (Modifier) -> Unit, second: @Composable (Modifier) -> Unit) {
    if (androidx.compose.ui.platform.LocalDensity.current.fontScale > 1.35f) Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(NvSpace.md)) { first(Modifier.fillMaxWidth()); second(Modifier.fillMaxWidth()) }
    else Row(modifier.height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(NvSpace.md)) { first(Modifier.weight(1f).fillMaxHeight()); second(Modifier.weight(1f).fillMaxHeight()) }
}
