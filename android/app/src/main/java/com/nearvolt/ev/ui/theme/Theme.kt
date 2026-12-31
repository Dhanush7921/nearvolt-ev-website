package com.nearvolt.ev.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontVariation
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp
import com.nearvolt.ev.R

@OptIn(androidx.compose.ui.text.ExperimentalTextApi::class)
private fun variable(res: Int, w: Int) = Font(res, FontWeight(w), variationSettings = FontVariation.Settings(FontVariation.weight(w)))

private val Display = FontFamily(variable(R.font.manrope_var, 600), variable(R.font.manrope_var, 700), variable(R.font.manrope_var, 800))
private val Body = FontFamily(variable(R.font.instrument_sans_var, 400), variable(R.font.instrument_sans_var, 500), variable(R.font.instrument_sans_var, 600))

private fun display(w: Int, size: Int, line: Int, track: Double = -0.2) = TextStyle(fontFamily = Display, fontWeight = FontWeight(w), fontSize = size.sp, lineHeight = line.sp, letterSpacing = track.sp)
private fun body(w: Int, size: Int, line: Int, track: Double = 0.0) = TextStyle(fontFamily = Body, fontWeight = FontWeight(w), fontSize = size.sp, lineHeight = line.sp, letterSpacing = track.sp)

/** Manrope (the logo's lettering) for headings and figures, Instrument Sans for reading text. Sizes are sp, so system font scaling applies. */
private val type = Typography(
    displayLarge = display(800, 44, 50, -1.0), displayMedium = display(800, 36, 42, -0.8), displaySmall = display(800, 30, 36, -0.6),
    headlineLarge = display(800, 28, 34, -0.5), headlineMedium = display(800, 25, 31, -0.4), headlineSmall = display(700, 21, 27, -0.3),
    titleLarge = display(700, 18, 24), titleMedium = display(700, 16, 22, -0.1), titleSmall = body(600, 14, 20),
    bodyLarge = body(400, 16, 24), bodyMedium = body(400, 14, 20), bodySmall = body(400, 12, 17),
    labelLarge = body(600, 15, 20), labelMedium = body(600, 12, 16, 0.1), labelSmall = body(500, 11, 15, 0.1),
)

private val light = lightColorScheme(
    primary = Brand.Emerald, onPrimary = Color.White, primaryContainer = Brand.EmeraldMist, onPrimaryContainer = Color(0xFF064E3B),
    secondary = Brand.Blue, onSecondary = Color.White, secondaryContainer = Brand.BlueMist, onSecondaryContainer = Color(0xFF0A3F7D),
    tertiary = Brand.Blue, onTertiary = Color.White, tertiaryContainer = Brand.BlueMist, onTertiaryContainer = Color(0xFF0A3F7D),
    background = Brand.Snow, onBackground = Brand.Ink, surface = Color.White, onSurface = Brand.Ink,
    surfaceVariant = Brand.Cloud, onSurfaceVariant = Brand.Slate, surfaceTint = Color.Transparent,
    surfaceContainerLowest = Color.White, surfaceContainerLow = Color(0xFFFAFCFD), surfaceContainer = Color.White, surfaceContainerHigh = Color(0xFFF2F6FA), surfaceContainerHighest = Brand.Cloud,
    inverseSurface = Brand.Navy, inverseOnSurface = Brand.White, inversePrimary = Brand.EmeraldBright,
    outline = Color(0xFF6E8093), outlineVariant = Color(0xFFD3DEE8),
    error = Brand.Danger, onError = Color.White, errorContainer = Color(0xFFFCE4E2), onErrorContainer = Color(0xFF6B1410),
)
private val dark = darkColorScheme(
    primary = Brand.EmeraldBright, onPrimary = Color(0xFF03231A), primaryContainer = Color(0xFF0B3D33), onPrimaryContainer = Color(0xFFA9F0D3),
    secondary = Brand.BlueBright, onSecondary = Color(0xFF04203B), secondaryContainer = Color(0xFF12375C), onSecondaryContainer = Color(0xFFC2E0FD),
    tertiary = Brand.BlueBright, onTertiary = Color(0xFF04203B), tertiaryContainer = Color(0xFF12375C), onTertiaryContainer = Color(0xFFC2E0FD),
    background = Brand.Ink, onBackground = Brand.White, surface = Brand.Navy, onSurface = Brand.White,
    surfaceVariant = Brand.NavyHigh, onSurfaceVariant = Brand.Mist, surfaceTint = Color.Transparent,
    surfaceContainerLowest = Brand.Ink, surfaceContainerLow = Brand.Navy, surfaceContainer = Brand.NavyRaised, surfaceContainerHigh = Color(0xFF15293E), surfaceContainerHighest = Brand.NavyHigh,
    inverseSurface = Brand.White, inverseOnSurface = Brand.Ink, inversePrimary = Brand.Emerald,
    outline = Color(0xFF7C91A6), outlineVariant = Brand.NavyLine,
    error = Color(0xFFFFB4AB), onError = Color(0xFF601410), errorContainer = Color(0xFF5C1A17), onErrorContainer = Color(0xFFFFDAD6),
)

/** Smooth theme transition: the key roles animate instead of snapping (no tree rebuild, no state loss). */
@Composable
private fun animated(target: androidx.compose.material3.ColorScheme): androidx.compose.material3.ColorScheme {
    val spec = androidx.compose.animation.core.tween<Color>(NvDuration.slow)
    @Composable fun a(c: Color) = androidx.compose.animation.animateColorAsState(c, spec, label = "theme").value
    return target.copy(primary = a(target.primary), onPrimary = a(target.onPrimary), primaryContainer = a(target.primaryContainer),
        onPrimaryContainer = a(target.onPrimaryContainer), background = a(target.background), onBackground = a(target.onBackground),
        surface = a(target.surface), onSurface = a(target.onSurface), surfaceVariant = a(target.surfaceVariant), onSurfaceVariant = a(target.onSurfaceVariant),
        surfaceContainer = a(target.surfaceContainer), surfaceContainerHigh = a(target.surfaceContainerHigh), outlineVariant = a(target.outlineVariant))
}

@Composable
fun NearVoltTheme(mode: String = "system", content: @Composable () -> Unit) {
    val darkMode = when (mode) { "dark" -> true; "light" -> false; else -> isSystemInDarkTheme() }
    CompositionLocalProvider(LocalNvColors provides if (darkMode) darkNv else lightNv) {
        MaterialTheme(colorScheme = animated(if (darkMode) dark else light), typography = type,
            shapes = Shapes(extraSmall = NvRadius.chip, small = NvRadius.chip, medium = NvRadius.control, large = NvRadius.card, extraLarge = NvRadius.sheet), content = content)
    }
}
