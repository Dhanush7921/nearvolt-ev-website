package com.nearvolt.ev.ui.components

import androidx.compose.animation.core.*
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowForward
import androidx.compose.material.icons.outlined.Sos
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.unit.dp
import com.nearvolt.ev.R
import com.nearvolt.ev.ui.theme.*

/**
 * Motion system. Every effect here is GPU-cheap (graphicsLayer / single draw pass), runs only while visible,
 * and collapses to a static frame when the user has turned animations off (Settings → Accessibility → Remove animations).
 */
object NvMotion {
    val spring = spring<Float>(dampingRatio = Spring.DampingRatioLowBouncy, stiffness = Spring.StiffnessMediumLow)
}

/** Scales the element down slightly while pressed. Read in the draw phase only, so a press never recomposes the button. */
@Composable
fun Modifier.pressScale(source: MutableInteractionSource, to: Float = 0.97f): Modifier {
    val pressed by source.collectIsPressedAsState()
    val reduced = rememberReducedMotion()
    val s = animateFloatAsState(if (pressed && !reduced) to else 1f, NvMotion.spring, label = "press")
    return graphicsLayer { scaleX = s.value; scaleY = s.value }
}

/** Card entrance: one short fade and rise, staggered by [index], played once per item (not again when it scrolls back into view). */
@Composable
fun Modifier.entrance(index: Int = 0): Modifier {
    val reduced = rememberReducedMotion()
    var done by rememberSaveable { mutableStateOf(false) }
    val p = remember { Animatable(if (done || reduced) 1f else 0f) }
    LaunchedEffect(Unit) { if (p.value < 1f) p.animateTo(1f, tween(NvDuration.slow, delayMillis = index.coerceIn(0, 6) * 35, easing = LinearOutSlowInEasing)); done = true }
    return graphicsLayer { alpha = p.value; translationY = (1f - p.value) * 14.dp.toPx() }
}

/** Spring scale-down on press; pairs with a light haptic on click. */
@Composable
fun rememberPressScale(source: MutableInteractionSource): Float {
    val pressed by source.collectIsPressedAsState()
    val reduced = rememberReducedMotion()
    val s by animateFloatAsState(if (pressed && !reduced) 0.97f else 1f, NvMotion.spring, label = "press")
    return s
}

@Composable
fun hapticClick(onClick: () -> Unit): () -> Unit {
    val h = LocalHapticFeedback.current
    return { h.performHapticFeedback(HapticFeedbackType.TextHandleMove); onClick() }
}

/** "Energy flow" bar. Moves only while [active] work is loading; otherwise a still emerald-to-blue bar. */
@Composable
fun EnergyFlowBar(modifier: Modifier = Modifier, height: androidx.compose.ui.unit.Dp = 6.dp, active: Boolean = true) {
    val moving = active && !rememberReducedMotion()
    val track = MaterialTheme.colorScheme.primary.copy(alpha = 0.16f)
    val phase = if (moving) rememberInfiniteTransition(label = "flow").animateFloat(0f, 1f, infiniteRepeatable(tween(1500, easing = LinearEasing)), label = "p") else null
    Box(modifier.height(height).clip(NvRadius.pill).background(track).drawBehind {
        val w = size.width
        if (phase == null) drawRect(Brand.energyGradient)
        else { val x = -w * 0.4f + phase.value * w * 1.4f; drawRect(Brush.horizontalGradient(listOf(Color.Transparent, Brand.EmeraldCore, Brand.BlueCore, Color.Transparent), startX = x, endX = x + w * 0.4f)) }
    }.clearAndSetSemantics { })
}

/** Shimmering placeholder block. Stops by itself after about 20 passes, so a screen that never loads does not keep the GPU awake. */
@Composable
fun Shimmer(modifier: Modifier) {
    val reduced = rememberReducedMotion()
    val base = NvTheme.colors.skeleton; val hi = NvTheme.colors.skeletonHighlight
    val p = remember { Animatable(0f) }
    LaunchedEffect(reduced) { if (!reduced) p.animateTo(1f, repeatable(20, tween(1200, easing = LinearEasing))) }
    Box(modifier.clip(NvRadius.chip).drawBehind {
        drawRect(base)
        if (p.value > 0f && p.value < 1f) { val x = -size.width + p.value * size.width * 2; drawRect(Brush.horizontalGradient(listOf(base, hi, base), startX = x, endX = x + size.width)) }
    })
}

@Composable
private fun SkeletonCard(content: @Composable ColumnScope.() -> Unit) = GlassCard { Column(verticalArrangement = Arrangement.spacedBy(10.dp), content = content) }

/** Placeholder shaped like the app's list cards. TalkBack hears "Loading" once instead of the individual blocks. */
@Composable
fun SkeletonList(count: Int = 3, modifier: Modifier = Modifier) {
    Column(modifier.fillMaxWidth().clearAndSetSemantics { contentDescription = "Loading" }, verticalArrangement = Arrangement.spacedBy(NvSpace.md)) {
        repeat(count) {
            SkeletonCard {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Shimmer(Modifier.size(NvSize.badge)); Spacer(Modifier.width(NvSpace.md))
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(NvSpace.sm)) { Shimmer(Modifier.fillMaxWidth(0.7f).height(16.dp)); Shimmer(Modifier.fillMaxWidth(0.45f).height(12.dp)) }
                    Spacer(Modifier.width(NvSpace.lg)); Shimmer(Modifier.width(56.dp).height(22.dp))
                }
                Shimmer(Modifier.fillMaxWidth(0.85f).height(12.dp))
            }
        }
    }
}

/** The supplied NEARVOLT EV wordmark, in the version made for the current surface. [onDark] overrides the theme (hero panels are always navy). */
@Composable
fun BrandLogo(modifier: Modifier = Modifier, height: androidx.compose.ui.unit.Dp = NvSize.headerLogo, onDark: Boolean = NvTheme.colors.dark) =
    Image(painterResource(if (onDark) R.drawable.logo_header_on_dark else R.drawable.logo_header_on_light), contentDescription = "NEARVOLT EV", modifier = modifier.height(height), contentScale = ContentScale.Fit)

/** Full stacked logo with its tagline. */
@Composable
fun BrandLogoFull(modifier: Modifier = Modifier, onDark: Boolean = NvTheme.colors.dark) =
    Image(painterResource(if (onDark) R.drawable.logo_full_on_dark else R.drawable.logo_full_on_light), contentDescription = "NEARVOLT EV. Emergency EV charging, closer to you.", modifier = modifier, contentScale = ContentScale.Fit)

/** Logo reveal: the mark settles into place while one energy ring draws around it, then everything rests. Never holds the app back. */
@Composable
fun LogoReveal(modifier: Modifier = Modifier, size: androidx.compose.ui.unit.Dp = 96.dp) {
    val reduced = rememberReducedMotion()
    val p = remember { Animatable(if (reduced) 1f else 0f) }
    LaunchedEffect(reduced) { if (!reduced) p.animateTo(1f, tween(NvDuration.reveal, easing = FastOutSlowInEasing)) }
    Box(modifier.size(size * 1.7f), contentAlignment = Alignment.Center) {
        Canvas(Modifier.matchParentSize()) {
            val r = this.size.minDimension / 2 - 2.dp.toPx()
            drawArc(Brush.sweepGradient(listOf(Brand.EmeraldCore, Brand.BlueCore, Brand.EmeraldCore)), -90f, 360f * p.value, false,
                topLeft = Offset(center.x - r, center.y - r), size = androidx.compose.ui.geometry.Size(r * 2, r * 2), alpha = 0.55f, style = Stroke(width = 2.dp.toPx()))
        }
        Image(painterResource(R.drawable.logo_mark), contentDescription = "NEARVOLT EV", modifier = Modifier.height(size).graphicsLayer { val v = 0.86f + 0.14f * p.value; scaleX = v; scaleY = v; alpha = 0.4f + 0.6f * p.value })
    }
}

/** One-tap emergency entry point. Red is used for this action only, and it holds still so it stays easy to read and hit. */
@Composable
fun EmergencyButton(label: String, enabled: Boolean, loading: Boolean, onClick: () -> Unit) {
    val src = remember { MutableInteractionSource() }
    Button(onClick = hapticClick(onClick), enabled = enabled && !loading, interactionSource = src,
        modifier = Modifier.fillMaxWidth().heightIn(min = 64.dp).pressScale(src), shape = NvRadius.control, contentPadding = PaddingValues(horizontal = NvSpace.lg, vertical = NvSpace.md),
        colors = ButtonDefaults.buttonColors(containerColor = Brand.Danger, contentColor = Color.White,
            disabledContainerColor = if (loading) Brand.DangerDeep else MaterialTheme.colorScheme.surfaceVariant, disabledContentColor = if (loading) Color.White else MaterialTheme.colorScheme.onSurfaceVariant)) {
        Box(Modifier.size(36.dp).background(LocalContentColor.current.copy(alpha = 0.16f), CircleShape), contentAlignment = Alignment.Center) {
            if (loading) CircularProgressIndicator(Modifier.size(NvSize.iconSm), strokeWidth = 2.dp, color = Color.White) else Icon(Icons.Outlined.Sos, null)
        }
        Spacer(Modifier.width(NvSpace.md))
        Text(label, Modifier.weight(1f), style = MaterialTheme.typography.titleMedium)
        Icon(Icons.AutoMirrored.Outlined.ArrowForward, null, Modifier.size(20.dp))
    }
}

/** Navy hero used at the top of the driver and host dashboards. */
@Composable
fun HeroHeader(title: String, subtitle: String, live: Boolean? = null, liveLabel: String? = null) {
    HeroPanel {
        if (live != null && liveLabel != null) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.size(9.dp).background(if (live) Brand.EmeraldBright else Brand.Mist, CircleShape))
                Spacer(Modifier.width(NvSpace.sm))
                Text(liveLabel, style = MaterialTheme.typography.labelMedium, color = Brand.Mist)
            }
            Spacer(Modifier.height(10.dp))
        }
        Text(title, style = MaterialTheme.typography.headlineSmall)
        Spacer(Modifier.height(NvSpace.xs))
        Text(subtitle, style = MaterialTheme.typography.bodyMedium, color = Brand.Mist)
    }
}
