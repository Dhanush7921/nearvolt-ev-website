package com.nearvolt.ev.ui

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.EnterTransition
import androidx.compose.animation.ExitTransition
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Build
import androidx.compose.material.icons.outlined.Call
import androidx.compose.material.icons.outlined.CloudOff
import androidx.compose.material.icons.outlined.SystemUpdate
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nearvolt.ev.BuildConfig
import com.nearvolt.ev.R
import com.nearvolt.ev.ui.components.*
import com.nearvolt.ev.ui.screens.ConsentScreen
import com.nearvolt.ev.ui.screens.MainScreen
import com.nearvolt.ev.ui.screens.OnboardingScreen
import com.nearvolt.ev.ui.screens.SetupScreen
import com.nearvolt.ev.ui.screens.SignInScreen
import com.nearvolt.ev.ui.theme.NearVoltTheme
import com.nearvolt.ev.ui.theme.NvDuration
import com.nearvolt.ev.ui.theme.NvSize
import com.nearvolt.ev.ui.theme.NvSpace
import com.nearvolt.ev.util.Links

@Composable
fun NearVoltRoot(vm: AppViewModel) {
    val s by vm.state.collectAsStateWithLifecycle()
    val ctx = androidx.compose.ui.platform.LocalContext.current
    val gMode by vm.container.prefs.graphics.collectAsStateWithLifecycle("adaptive")
    val reduced = com.nearvolt.ev.ui.components.rememberReducedMotion()
    val lowData by vm.container.prefs.lowData.collectAsStateWithLifecycle(false)
    val gSpec = remember(gMode, reduced, lowData) { com.nearvolt.ev.ui.components.resolveGraphics(if (lowData) "lite" else gMode, ctx, reduced) }
    androidx.compose.runtime.CompositionLocalProvider(com.nearvolt.ev.ui.components.LocalGraphics provides gSpec) {
    NearVoltTheme(s.theme) {
        Surface(Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
            AnimatedContent(s.phase, transitionSpec = { if (reduced) EnterTransition.None togetherWith ExitTransition.None else fadeIn(tween(NvDuration.normal)) togetherWith fadeOut(tween(NvDuration.fast)) }, label = "phase") { phase ->
                when (phase) {
                    Phase.Loading -> if (s.openingAccount) com.nearvolt.ev.ui.screens.ShellSkeleton() else com.nearvolt.ev.ui.screens.SplashScreen()
                    Phase.NotConfigured -> Gate(stringResource(R.string.gate_config_title), stringResource(R.string.gate_config_body), null, details = true, onAction = null)
                    Phase.UpdateRequired -> UpdateGate()
                    Phase.Maintenance -> Gate(stringResource(R.string.gate_maintenance_title), s.config?.maintenance?.message?.ifBlank { null } ?: stringResource(R.string.gate_maintenance_body), stringResource(R.string.action_retry), busy = s.refreshing) { vm.refresh() }
                    Phase.Error -> Gate(stringResource(R.string.state_error_title), s.message ?: stringResource(R.string.state_error_body), stringResource(R.string.action_retry), Icons.Outlined.CloudOff, Tone.Warn,
                        busy = s.refreshing, onSignOut = if (vm.container.auth.currentUser != null) ({ vm.signOut(); Unit }) else null, details = true) { vm.refresh() }
                    Phase.Onboarding -> OnboardingScreen(onDone = vm::finishOnboarding)
                    Phase.SignIn -> SignInScreen(vm)
                    Phase.VerifyEmail -> com.nearvolt.ev.ui.screens.VerifyEmailScreen(vm)
                    Phase.Consent -> ConsentScreen(vm)
                    Phase.Setup -> SetupScreen(vm)
                    Phase.Main -> MainScreen(vm)
                }
            }
            s.emailLinkNeedsEmail?.let { link -> EmailConfirmDialog(onConfirm = { vm.completeLink(link, it) }) }
        }
    }
    }
}

/** Full-screen state shown instead of the app: says what happened, offers the way out, and always keeps the emergency number reachable. */
@Composable
internal fun Gate(title: String, body: String, action: String?, icon: ImageVector = Icons.Outlined.Build, tone: Tone = Tone.Info, note: String? = null,
                 busy: Boolean = false, onSignOut: (() -> Unit)? = null, details: Boolean = false, onAction: (() -> Unit)?) {
    val ctx = LocalContext.current
    Column(Modifier.fillMaxSize().ambient().systemBarsPadding().verticalScroll(rememberScrollState()).padding(NvSpace.xxl), horizontalAlignment = Alignment.CenterHorizontally) {
        BrandLogo(Modifier.padding(top = NvSpace.lg))
        Spacer(Modifier.height(NvSpace.huge))
        GlassCard(Modifier.widthIn(max = NvSize.contentMax)) {
            CenterState(icon, title, body, tone = tone)
            if (note != null) Text(note, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth().padding(bottom = NvSpace.lg))
            if (action != null && onAction != null) PrimaryButton(action, onAction, loading = busy)
            if (onSignOut != null) TextButton(onClick = onSignOut, modifier = Modifier.fillMaxWidth().heightIn(min = NvSize.touch)) { Text(stringResource(R.string.action_sign_out)) }
        }
        Spacer(Modifier.height(NvSpace.lg))
        if (details) com.nearvolt.ev.ui.components.TestBuildDetails(phone = null)
        TextButton(onClick = { Links.dial(ctx, Links.EMERGENCY) }, modifier = Modifier.heightIn(min = NvSize.touch), colors = ButtonDefaults.textButtonColors(contentColor = MaterialTheme.colorScheme.error)) {
            Icon(Icons.Outlined.Call, null, Modifier.size(NvSize.iconSm)); Spacer(Modifier.width(NvSpace.sm)); Text(stringResource(R.string.call_112)) }
    }
}

@Composable
internal fun UpdateGate() {
    val ctx = LocalContext.current
    Gate(stringResource(R.string.gate_update_title), stringResource(R.string.gate_update_body), stringResource(R.string.action_update), Icons.Outlined.SystemUpdate, note = stringResource(R.string.gate_update_note)) {
        Links.open(ctx, "https://play.google.com/store/apps/details?id=${BuildConfig.APPLICATION_ID}")
    }
}

@Composable
private fun EmailConfirmDialog(onConfirm: (String) -> Unit) {
    var email by remember { mutableStateOf("") }
    AlertDialog(modifier = NvDialog.modifier, properties = NvDialog.properties, onDismissRequest = {}, title = { Text(stringResource(R.string.email_confirm_title)) },
        text = { Column { Text(stringResource(R.string.email_confirm_body)); Spacer(Modifier.height(8.dp)); OutlinedTextField(email, { email = it.trim() }, singleLine = true, label = { Text(stringResource(R.string.field_email)) }) } },
        confirmButton = { TextButton(onClick = { onConfirm(email) }, enabled = email.contains('@')) { Text(stringResource(R.string.action_continue)) } })
}
