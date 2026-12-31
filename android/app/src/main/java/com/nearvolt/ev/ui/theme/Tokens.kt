package com.nearvolt.ev.ui.theme

import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp

/**
 * NEARVOLT EV design tokens. Every screen takes its colours, spacing, radii, borders, elevation and motion timings from here
 * (or from MaterialTheme, which is built from these values in Theme.kt). Do not hard-code them in screens.
 */
object Brand {
    // Foundation: deep navy to near-black.
    val Ink = Color(0xFF07111C); val Navy = Color(0xFF0C1A2A); val NavyRaised = Color(0xFF112336); val NavyHigh = Color(0xFF183049); val NavyLine = Color(0xFF24405C)
    // Primary: emerald. Emerald (700) carries white text at 5.4:1; EmeraldBright is used on navy.
    val Emerald = Color(0xFF047857); val EmeraldCore = Color(0xFF10B981); val EmeraldBright = Color(0xFF34D399); val EmeraldMist = Color(0xFFD6F5E8)
    // Secondary: electric blue, sampled from the logo's ribbon.
    val Blue = Color(0xFF0B63C5); val BlueCore = Color(0xFF157CC7); val BlueBright = Color(0xFF5CB0FA); val BlueMist = Color(0xFFDCECFC)
    // Neutrals.
    val Snow = Color(0xFFF5F8FB); val Cloud = Color(0xFFE9EFF5); val Mist = Color(0xFFB3C2D1); val Slate = Color(0xFF47596C); val White = Color(0xFFF4F8FB)
    val Danger = Color(0xFFB3261E); val DangerDeep = Color(0xFF8A1410)
    /** Hero panels stay navy in both themes, so text on them is always [White] / [Mist]. */
    val heroGradient = Brush.linearGradient(listOf(Color(0xFF12304A), Navy, Ink))
    val energyGradient = Brush.horizontalGradient(listOf(EmeraldCore, BlueCore))
}

object NvSpace { val xxs = 2.dp; val xs = 4.dp; val sm = 8.dp; val md = 12.dp; val lg = 16.dp; val xl = 20.dp; val xxl = 24.dp; val huge = 32.dp
    /** Horizontal screen margin. */
    val screen = 20.dp
    /** Padding inside every card. */
    val card = 16.dp
    /** Room under scrolling content so the VOLT button never covers the last row. */
    val scrollEnd = 96.dp }
object NvRadius { val sm = 10.dp; val md = 14.dp; val lg = 20.dp; val xl = 28.dp
    val chip = RoundedCornerShape(sm); val control = RoundedCornerShape(md); val card = RoundedCornerShape(lg); val sheet = RoundedCornerShape(xl); val pill = RoundedCornerShape(50) }
object NvBorder { val hairline = 1.dp; val selected = 2.dp }
/** Depth comes from tone and hairlines; shadows are kept for floating controls only (cheap on low-end GPUs). */
object NvElevation { val flat = 0.dp; val raised = 1.dp; val floating = 6.dp }
object NvSize { val touch = 48.dp; val button = 54.dp; val buttonCompact = 48.dp; val iconSm = 18.dp; val icon = 24.dp; val badge = 40.dp; val badgeLg = 48.dp; val headerLogo = 28.dp
    /** Content never stretches wider than this on tablets and unfolded phones. */
    val contentMax = 640.dp }
object NvDuration { const val fast = 140; const val normal = 220; const val slow = 360; const val reveal = 620 }

/** Semantic colours Material 3 has no role for. */
@Immutable
data class NvColors(
    val dark: Boolean,
    val success: Color, val successContainer: Color, val onSuccessContainer: Color,
    val warning: Color, val warningContainer: Color, val onWarningContainer: Color,
    val info: Color, val infoContainer: Color, val onInfoContainer: Color,
    val cardFill: Color, val cardEdge: Color, val cardEdgeAccent: Color, val glassHighlight: Color,
    val skeleton: Color, val skeletonHighlight: Color,
)

internal val lightNv = NvColors(false,
    success = Brand.Emerald, successContainer = Brand.EmeraldMist, onSuccessContainer = Color(0xFF064E3B),
    warning = Color(0xFF8A5A00), warningContainer = Color(0xFFFFF0D1), onWarningContainer = Color(0xFF5F3E00),
    info = Brand.Blue, infoContainer = Brand.BlueMist, onInfoContainer = Color(0xFF0A3F7D),
    cardFill = Color.White, cardEdge = Color(0xFFDCE5ED), cardEdgeAccent = Brand.EmeraldCore.copy(alpha = 0.45f), glassHighlight = Color.Transparent,
    skeleton = Color(0xFFE4EBF2), skeletonHighlight = Color(0xFFF7FAFC))

internal val darkNv = NvColors(true,
    success = Brand.EmeraldBright, successContainer = Color(0xFF0B3D33), onSuccessContainer = Color(0xFFA9F0D3),
    warning = Color(0xFFF2C063), warningContainer = Color(0xFF3D2F10), onWarningContainer = Color(0xFFFBDDA0),
    info = Brand.BlueBright, infoContainer = Color(0xFF12375C), onInfoContainer = Color(0xFFC2E0FD),
    cardFill = Brand.NavyRaised, cardEdge = Color.White.copy(alpha = 0.09f), cardEdgeAccent = Brand.EmeraldBright.copy(alpha = 0.42f), glassHighlight = Color.White.copy(alpha = 0.045f),
    skeleton = Color(0xFF1A3047), skeletonHighlight = Color(0xFF27425E))

val LocalNvColors = staticCompositionLocalOf { lightNv }

object NvTheme { val colors: NvColors @Composable @ReadOnlyComposable get() = LocalNvColors.current }
