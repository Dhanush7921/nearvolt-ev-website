package com.nearvolt.ev.ui.components

import android.app.ActivityManager
import android.content.Context
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import com.nearvolt.ev.ui.theme.*

/**
 * Graphics quality for the NEW decorative layer only (glass highlights, ambient glow, decorative loops).
 * Original assets (logo reveal, splash, map, EV illustration) are never removed by this setting.
 *  - ADAPTIVE (default): ULTRA on capable devices, LITE on low-RAM devices.
 *  - ULTRA: ambient glow + glass highlights + decorative motion.
 *  - LITE: flat translucent surfaces, no ambient glow, no decorative loops.
 * System "Remove animations" always wins over every mode.
 */
enum class Graphics { Adaptive, Ultra, Lite }

data class GraphicsSpec(val glow: Boolean, val decorativeMotion: Boolean, val highlights: Boolean)

val LocalGraphics = staticCompositionLocalOf { GraphicsSpec(glow = true, decorativeMotion = true, highlights = true) }

fun resolveGraphics(mode: String, ctx: Context, reducedMotion: Boolean): GraphicsSpec {
    val am = ctx.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
    val lowEnd = am.isLowRamDevice || am.memoryClass < 192
    val ultra = when (mode) { "ultra" -> true; "lite" -> false; else -> !lowEnd }
    return GraphicsSpec(glow = ultra, decorativeMotion = ultra && !reducedMotion, highlights = ultra)
}

@Composable
fun isDarkSurface() = MaterialTheme.colorScheme.background.luminance() < 0.5f

/**
 * The app's card: a raised navy (or white) panel with a hairline edge and, in dark theme, a faint top highlight that reads as glass.
 * There is no backdrop blur: it is expensive on low-end GPUs and unsupported below API 31. [accent] marks the one card that needs attention.
 */
@Composable
fun GlassCard(modifier: Modifier = Modifier, onClick: (() -> Unit)? = null, accent: Boolean = false, overMap: Boolean = false, content: @Composable ColumnScope.() -> Unit) {
    val g = LocalGraphics.current
    val nv = NvTheme.colors
    val shape = NvRadius.card
    val colors = CardDefaults.cardColors(containerColor = nv.cardFill, contentColor = MaterialTheme.colorScheme.onSurface)
    val edge = BorderStroke(NvBorder.hairline, if (accent) nv.cardEdgeAccent else nv.cardEdge)
    val elevation = CardDefaults.cardElevation(defaultElevation = if (overMap) NvElevation.floating else NvElevation.flat)
    val highlight = nv.glassHighlight
    val inner: @Composable ColumnScope.() -> Unit = {
        Column(Modifier.fillMaxWidth().drawWithCache {
            val sheen = Brush.verticalGradient(listOf(highlight, Color.Transparent), endY = size.height * 0.5f)
            onDrawBehind { if (g.highlights && highlight.alpha > 0f) drawRect(sheen) }
        }.padding(NvSpace.card), content = content)
    }
    if (onClick != null) {
        val src = remember { MutableInteractionSource() }
        Card(onClick = onClick, modifier = modifier.fillMaxWidth().pressScale(src, 0.985f), shape = shape, colors = colors, border = edge, elevation = elevation, interactionSource = src, content = inner)
    } else Card(modifier = modifier.fillMaxWidth(), shape = shape, colors = colors, border = edge, elevation = elevation, content = inner)
}

/** Navy panel with white text, the same in both themes. Holds the most important block of a dashboard. */
@Composable
fun HeroPanel(modifier: Modifier = Modifier, content: @Composable ColumnScope.() -> Unit) {
    val g = LocalGraphics.current
    CompositionLocalProvider(LocalContentColor provides Brand.White) {
        Column(modifier.fillMaxWidth().clip(NvRadius.card).background(Brand.heroGradient).drawWithCache {
            val r = size.width * 0.6f; val c = Offset(size.width, 0f)
            val glow = Brush.radialGradient(listOf(Brand.BlueCore.copy(alpha = 0.28f), Color.Transparent), c, r)
            onDrawBehind { if (g.glow) drawCircle(glow, r, c) }
        }.border(NvBorder.hairline, Color.White.copy(alpha = 0.08f), NvRadius.card).padding(NvSpace.xl), content = content)
    }
}

/** Soft blue light at the top of dark screens (static, drawn once). Light theme stays plain. */
@Composable
fun Modifier.ambient(): Modifier {
    if (!LocalGraphics.current.glow || !NvTheme.colors.dark) return this
    return this.drawWithCache {
        val r = size.width * 0.95f; val c = Offset(size.width * 0.85f, -size.width * 0.2f)
        val glow = Brush.radialGradient(listOf(Brand.BlueCore.copy(alpha = 0.20f), Color.Transparent), c, r)
        onDrawBehind { drawCircle(glow, r, c) }
    }
}

/** Section header with an optional trailing action, consistent spacing across screens. */
@Composable
fun SectionHeader(title: String, action: String? = null, onAction: (() -> Unit)? = null) {
    Row(Modifier.fillMaxWidth().heightIn(min = 40.dp).padding(top = NvSpace.xs), verticalAlignment = androidx.compose.ui.Alignment.CenterVertically) {
        SectionTitle(title, Modifier.weight(1f))
        if (action != null && onAction != null) TextButton(onClick = onAction) { Text(action) }
    }
}
