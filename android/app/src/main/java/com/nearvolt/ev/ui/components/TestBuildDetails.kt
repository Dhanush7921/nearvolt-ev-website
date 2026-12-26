package com.nearvolt.ev.ui.components

import android.content.ClipData
import android.content.ClipDescription
import android.content.ClipboardManager
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.os.PersistableBundle
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontFamily
import com.google.firebase.appcheck.FirebaseAppCheck
import com.nearvolt.ev.BuildConfig
import com.nearvolt.ev.DebugAppCheck
import com.nearvolt.ev.R
import com.nearvolt.ev.data.auth.TEST_BUILD
import com.nearvolt.ev.ui.theme.NvSize
import com.nearvolt.ev.ui.theme.NvSpace
import kotlinx.coroutines.tasks.await
import kotlinx.coroutines.withTimeout
import java.security.MessageDigest

/** What a sign-in fault depends on. Holds no key, token or account detail, so it is safe to copy into a report. */
data class BuildFacts(val rows: List<Pair<String, String>>) {
    fun text() = rows.joinToString("\n") { "${it.first}: ${it.second}" }

    companion object {
        fun of(ctx: Context, phone: Boolean?): BuildFacts {
            val fb = BuildConfig.FIREBASE_CONFIGURED
            return BuildFacts(listOf(
                "Package" to BuildConfig.APPLICATION_ID,
                "Version" to "${BuildConfig.VERSION_NAME} (${BuildConfig.VERSION_CODE}), ${BuildConfig.FLAVOR} ${BuildConfig.BUILD_TYPE}",
                "Firebase project" to if (fb) BuildConfig.FIREBASE_PROJECT_ID else "Missing. Add android/app/src/${BuildConfig.FLAVOR}/google-services.json and rebuild",
                "Google web client ID" to if (BuildConfig.GOOGLE_WEB_CLIENT_ID.isBlank()) "Missing" else BuildConfig.GOOGLE_WEB_CLIENT_ID,
                "Server" to BuildConfig.API_BASE_URL.substringAfter("://").trimEnd('/'),
                "Phone sign-in on server" to when (phone) { true -> "On"; false -> "Off"; null -> "Unknown, no answer yet" },
                "SHA-1" to fingerprint(ctx, "SHA-1"),
                "SHA-256" to fingerprint(ctx, "SHA-256"),
            ))
        }

        /** Fingerprint of the key that signed this installed copy, in the form that the Firebase console expects. */
        @Suppress("DEPRECATION")
        fun fingerprint(ctx: Context, algorithm: String): String = runCatching {
            val pm = ctx.packageManager
            val cert = if (Build.VERSION.SDK_INT >= 28) pm.getPackageInfo(ctx.packageName, PackageManager.GET_SIGNING_CERTIFICATES).signingInfo!!.apkContentsSigners.first()
                else pm.getPackageInfo(ctx.packageName, PackageManager.GET_SIGNATURES).signatures!!.first()
            MessageDigest.getInstance(algorithm).digest(cert.toByteArray()).joinToString(":") { "%02X".format(it) }
        }.getOrDefault("Not available")
    }
}

/** "Test build details": shown only in dev and debug builds, on the screens where a sign-in fault can leave a tester stuck. */
@Composable
fun TestBuildDetails(phone: Boolean?, modifier: Modifier = Modifier) {
    if (!TEST_BUILD) return
    var open by remember { mutableStateOf(false) }
    TextButton(onClick = { open = true }, modifier = modifier.heightIn(min = NvSize.touch)) { Text(stringResource(R.string.test_details)) }
    if (!open) return
    val ctx = LocalContext.current
    val facts = remember(phone) { BuildFacts.of(ctx, phone) }
    val asking = stringResource(R.string.test_appcheck_asking)
    var appCheck by remember { mutableStateOf(asking) }
    var token by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(Unit) {
        appCheck = if (!BuildConfig.FIREBASE_CONFIGURED) "Not started, because the Firebase file is missing"
            else try { withTimeout(20_000) { FirebaseAppCheck.getInstance().getAppCheckToken(false).await() }; "Accepted" }
            catch (e: kotlinx.coroutines.TimeoutCancellationException) { "No answer from Firebase in 20 seconds" }
            catch (e: kotlinx.coroutines.CancellationException) { throw e }
            catch (e: Exception) { "Refused. Firebase said: ${e.message ?: e.javaClass.simpleName}" }
        token = DebugAppCheck.token(ctx)
    }
    AlertDialog(modifier = NvDialog.modifier, properties = NvDialog.properties, onDismissRequest = { open = false }, title = { Text(stringResource(R.string.test_details)) },
        confirmButton = { TextButton(onClick = { copy(ctx, facts.text() + "\nApp Check: $appCheck", secret = false) }) { Text(stringResource(R.string.test_copy)) } },
        dismissButton = { TextButton(onClick = { open = false }) { Text(stringResource(R.string.action_done)) } }, text = {
        Column(NvDialog.scroll(), verticalArrangement = Arrangement.spacedBy(NvSpace.md)) {
            (facts.rows + ("App Check" to appCheck)).forEach { (k, v) ->
                Column {
                    Text(k, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    Text(v, style = MaterialTheme.typography.bodyMedium, fontFamily = if (k.startsWith("SHA")) FontFamily.Monospace else null)
                }
            }
            if (token != null) {
                Text(stringResource(R.string.test_token_help), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                SecondaryButton(stringResource(R.string.test_token_copy), { copy(ctx, token!!, secret = true) })
            }
        }
    })
}

private fun copy(ctx: Context, text: String, secret: Boolean) {
    val clip = ClipData.newPlainText("NEARVOLT EV", text)
    // Keeps the debug token out of the clipboard preview.
    if (secret && Build.VERSION.SDK_INT >= 33) clip.description.extras = PersistableBundle().apply { putBoolean(ClipDescription.EXTRA_IS_SENSITIVE, true) }
    ctx.getSystemService(ClipboardManager::class.java).setPrimaryClip(clip)
}
