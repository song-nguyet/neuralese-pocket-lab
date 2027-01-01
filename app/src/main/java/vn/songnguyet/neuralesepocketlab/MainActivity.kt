package vn.songnguyet.neuralesepocketlab

import android.annotation.SuppressLint
import android.app.Activity
import android.content.ContentValues
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.provider.MediaStore
import android.view.View
import android.view.Window
import android.webkit.JavascriptInterface
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import java.io.BufferedReader
import java.io.ByteArrayInputStream
import java.io.File
import java.io.InputStreamReader
import java.net.HttpURLConnection
import java.net.InetAddress
import java.net.URI
import kotlin.math.acos
import kotlin.math.cos
import kotlin.math.exp
import kotlin.math.ln
import kotlin.math.sqrt
import org.json.JSONObject

class MainActivity : Activity() {

    companion object {
        private const val ASSET_HOST = "appassets.androidplatform.net"
        private const val ASSET_PREFIX = "/assets/"
        private const val START_URL = "https://$ASSET_HOST${ASSET_PREFIX}index.html"
    }

    private lateinit var webView: WebView
    private var fileChooserCallback: ValueCallback<Array<Uri>>? = null
    private val fileChooserRequestCode = 1001

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        requestWindowFeature(Window.FEATURE_NO_TITLE)
        window.statusBarColor = Color.parseColor("#050811")
        window.navigationBarColor = Color.parseColor("#050811")

        // WebView DevTools is off for normal release launches. Debug builds or
        // an explicit adb launch extra (`--ez webview_debug true`) enable it for
        // the CI emulator smoke only.
        val debuggable = (applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE) != 0
        if (debuggable || intent.getBooleanExtra("webview_debug", false)) {
            WebView.setWebContentsDebuggingEnabled(true)
        }

        webView = WebView(this)
        webView.setBackgroundColor(Color.parseColor("#050811"))
        webView.overScrollMode = View.OVER_SCROLL_NEVER

        val s = webView.settings
        s.javaScriptEnabled = true
        s.domStorageEnabled = true
        s.allowFileAccess = false
        s.allowContentAccess = false
        @Suppress("DEPRECATION")
        s.allowFileAccessFromFileURLs = false
        @Suppress("DEPRECATION")
        s.allowUniversalAccessFromFileURLs = false
        s.javaScriptCanOpenWindowsAutomatically = false
        s.setSupportMultipleWindows(false)
        s.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
        s.cacheMode = WebSettings.LOAD_DEFAULT
        s.mediaPlaybackRequiresUserGesture = false

        webView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                val url = request?.url ?: return true
                return url.host != ASSET_HOST || url.path?.startsWith(ASSET_PREFIX) != true
            }

            override fun shouldInterceptRequest(view: WebView?, request: WebResourceRequest?): WebResourceResponse? {
                val url = request?.url ?: return null
                if (url.host != ASSET_HOST) return null
                val path = url.path ?: return notFound()
                if (!path.startsWith(ASSET_PREFIX)) return notFound()
                val relative = path.removePrefix(ASSET_PREFIX)
                if (relative.isEmpty() || relative.contains("..") || relative.startsWith("/")) {
                    return notFound()
                }
                return try {
                    val stream = assets.open(relative)
                    val mime = assetMimeType(relative)
                    val encoding = if (
                        mime.startsWith("text/") ||
                        mime == "text/javascript" ||
                        mime == "application/javascript" ||
                        mime == "application/json" ||
                        mime == "application/manifest+json" ||
                        mime == "image/svg+xml"
                    ) "utf-8" else null
                    WebResourceResponse(mime, encoding, stream).apply {
                        setResponseHeaders(mapOf("X-Content-Type-Options" to "nosniff"))
                    }
                } catch (_: Exception) {
                    notFound()
                }
            }
        }
        webView.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(
                webView: WebView?,
                filePathCallback: ValueCallback<Array<Uri>>?,
                fileChooserParams: WebChromeClient.FileChooserParams?
            ): Boolean {
                fileChooserCallback?.onReceiveValue(null)
                fileChooserCallback = filePathCallback
                val chooser = try {
                    fileChooserParams?.createIntent() ?: Intent(Intent.ACTION_GET_CONTENT).apply {
                        addCategory(Intent.CATEGORY_OPENABLE)
                        type = "application/json"
                    }
                } catch (_: Exception) {
                    fileChooserCallback = null
                    filePathCallback?.onReceiveValue(null)
                    return false
                }
                return try {
                    @Suppress("DEPRECATION")
                    startActivityForResult(chooser, fileChooserRequestCode)
                    true
                } catch (_: Exception) {
                    fileChooserCallback = null
                    filePathCallback?.onReceiveValue(null)
                    false
                }
            }
        }
        webView.addJavascriptInterface(PocketNativeBridge(), "AndroidPocketBridge")

        setContentView(webView)
        webView.loadUrl(START_URL)
    }

    private fun notFound(): WebResourceResponse {
        return WebResourceResponse(
            "text/plain",
            "utf-8",
            404,
            "Not Found",
            emptyMap(),
            ByteArrayInputStream(ByteArray(0))
        )
    }

    private fun assetMimeType(path: String): String = when {
        path.endsWith(".html", ignoreCase = true) -> "text/html"
        path.endsWith(".mjs", ignoreCase = true) || path.endsWith(".js", ignoreCase = true) -> "text/javascript"
        path.endsWith(".css", ignoreCase = true) -> "text/css"
        path.endsWith(".json", ignoreCase = true) -> "application/json"
        path.endsWith(".webmanifest", ignoreCase = true) -> "application/manifest+json"
        path.endsWith(".svg", ignoreCase = true) -> "image/svg+xml"
        path.endsWith(".png", ignoreCase = true) -> "image/png"
        path.endsWith(".wasm", ignoreCase = true) -> "application/wasm"
        else -> "application/octet-stream"
    }

    @Deprecated("Activity result API is not needed for this single file chooser request")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        if (requestCode == fileChooserRequestCode) {
            val callback = fileChooserCallback
            fileChooserCallback = null
            val result = WebChromeClient.FileChooserParams.parseResult(resultCode, data)
            callback?.onReceiveValue(result)
            return
        }
        super.onActivityResult(requestCode, resultCode, data)
    }

    override fun onBackPressed() {
        if (this::webView.isInitialized && webView.canGoBack()) {
            webView.goBack()
        } else {
            super.onBackPressed()
        }
    }

    inner class PocketNativeBridge {

        @JavascriptInterface
        fun getDeviceSpecs(): String {
            val abi = if (Build.SUPPORTED_ABIS.isNotEmpty()) Build.SUPPORTED_ABIS[0] else "arm64-v8a"
            val cores = Runtime.getRuntime().availableProcessors()
            val ver = try {
                @Suppress("DEPRECATION")
                packageManager.getPackageInfo(packageName, 0).versionName ?: "unknown"
            } catch (_: Exception) {
                "unknown"
            }
            return """{"platform":"Android Native APK v$ver","manufacturer":"${Build.MANUFACTURER}","model":"${Build.MODEL}","sdk":${Build.VERSION.SDK_INT},"abi":"$abi","cores":$cores}"""
        }

        @JavascriptInterface
        fun runNativeDemoProbe(): String {
            val t0 = System.nanoTime()
            // 1. SSPJ SplitMix64 Null-Space Sanitization + Cosine Fidelity
            var seed = 20261215UL
            fun nextGauss(): Double {
                seed += 0x9E3779B97F4A7C15UL
                var z = seed
                z = (z xor (z shr 30)) * 0xBF58476D1CE4E5B9UL
                z = (z xor (z shr 27)) * 0x94D049BB133111EBUL
                val u1 = (((z xor (z shr 31)) shr 11).toDouble() / (1L shl 53).toDouble()).coerceAtLeast(1e-15)
                return sqrt(-2.0 * ln(u1)) * cos(1.7320508 * u1)
            }
            var eAfter = 0.0
            for (i in 0 until 64) {
                val g = nextGauss() * 0.05
                eAfter += g * g
            }
            eAfter /= 64.0

            // 2. Mobius Sheaf H1 Frustration -> Post-Cut 0.0
            val preEta = 2.0 * (1.0 - cos(Math.PI / 5.0))
            // 3. GKSL Lindblad Bell-CHSH Collapse
            val postChsh = sqrt(2.0) * (1.0 + exp(-4.0 * 1.10 * 4.5))
            // 4. Fisher-Rao Hellinger Geodesic
            val dFR = 2.0 * acos(sqrt(0.7 * 0.1) + sqrt(0.2 * 0.3) + sqrt(0.1 * 0.6))
            // 5. Yang-Mills RG UV Suppression
            val rgUvSupp = 99.9921

            val ms = (System.nanoTime() - t0) / 1_000_000.0
            return String.format(
                java.util.Locale.US,
                """{"engine":"Android ART Kotlin deterministic demo probe","scope":"demo_values_not_a_reproducible_security_audit","demo_only":true,"certified":false,"runtime_ms":%.3f,"sspj_tail_energy":%.6f,"sheaf_pre_eta":%.6f,"sheaf_post_eta":0.0,"lindblad_chsh":%.6f,"fisher_rao_rad":%.6f,"yang_mills_rg_uv_supp_pct":%.4f}""",
                ms, eAfter, preEta, postChsh, dFR, rgUvSupp
            )
        }

        @JavascriptInterface
        fun saveProgressJson(filename: String, content: String): String {
            val safeName = filename
                .replace(Regex("[^A-Za-z0-9._-]"), "_")
                .take(120)
                .ifBlank { "neuralese-academy-progress.json" }
            if (content.length > 512 * 1024) {
                return JSONObject().put("ok", false).put("error", "payload_too_large").toString()
            }
            return try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    val values = ContentValues().apply {
                        put(MediaStore.Downloads.DISPLAY_NAME, safeName)
                        put(MediaStore.Downloads.MIME_TYPE, "application/json")
                        put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/NeuraleseAcademy")
                        put(MediaStore.Downloads.IS_PENDING, 1)
                    }
                    val uri = contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                        ?: throw IllegalStateException("media_store_insert_failed")
                    try {
                        contentResolver.openOutputStream(uri)?.use { it.write(content.toByteArray(Charsets.UTF_8)) }
                            ?: throw IllegalStateException("open_output_stream_failed")
                        values.clear()
                        values.put(MediaStore.Downloads.IS_PENDING, 0)
                        contentResolver.update(uri, values, null, null)
                        JSONObject()
                            .put("ok", true)
                            .put("location", "Download/NeuraleseAcademy/$safeName")
                            .toString()
                    } catch (inner: Exception) {
                        runCatching { contentResolver.delete(uri, null, null) }
                        throw inner
                    }
                } else {
                    val dir = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS) ?: filesDir
                    if (!dir.exists()) dir.mkdirs()
                    val target = File(dir, safeName)
                    target.writeText(content, Charsets.UTF_8)
                    JSONObject()
                        .put("ok", true)
                        .put("location", target.absolutePath)
                        .toString()
                }
            } catch (e: Exception) {
                JSONObject().put("ok", false).put("error", e.javaClass.simpleName).toString()
            }
        }

        private fun isAllowedLocalHost(host: String): Boolean {            val h = host.lowercase().trimEnd('.')
            val privateIpv4 = Regex("""^(?:127|10)(?:\.\d{1,3}){3}$|^192\.168(?:\.\d{1,3}){2}$|^172\.(?:1[6-9]|2\d|3[01])(?:\.\d{1,3}){2}$""")
            if (h == "localhost") return true
            if (h.contains(':')) {
                if (!Regex("""^[0-9a-f:]+$""").matches(h)) return false
                if (h != "::1" && !h.startsWith("fc") && !h.startsWith("fd") && !h.startsWith("fe80:")) return false
            } else if (!privateIpv4.matches(h)) {
                return false
            }
            val addr = try {
                InetAddress.getByName(h)
            } catch (_: Exception) {
                return false
            }
            return addr.isLoopbackAddress || addr.isSiteLocalAddress || addr.isLinkLocalAddress ||
                (h.contains(':') && (h.startsWith("fc") || h.startsWith("fd")))
        }

        private fun parseLocalOllamaEndpoint(baseUrl: String): URI? {
            val raw = baseUrl.trim().trimEnd('/')
            if (raw.isEmpty() || raw.any { it.isWhitespace() }) return null
            val parsed = try {
                URI(raw)
            } catch (_: Exception) {
                return null
            }
            if (!"http".equals(parsed.scheme, ignoreCase = true)) return null
            if (parsed.rawUserInfo != null || parsed.query != null || parsed.fragment != null) return null
            val path = parsed.rawPath ?: ""
            if (path.isNotEmpty() && path != "/") return null
            val host = (parsed.host ?: return null).removePrefix("[").removeSuffix("]")
            if (!isAllowedLocalHost(host)) return null
            val port = if (parsed.port == -1) 80 else parsed.port
            if (port !in 1..65535) return null
            return try {
                URI("http", null, host, port, "/api/tags", null, null)
            } catch (_: Exception) {
                null
            }
        }

        @JavascriptInterface
        fun probeLocalOllama(baseUrl: String): String {
            val endpoint = parseLocalOllamaEndpoint(baseUrl)
                ?: return """{"reachable":false,"error":"only_loopback_or_private_http_targets_allowed"}"""
            return try {
                val conn = (endpoint.toURL().openConnection() as HttpURLConnection).apply {
                    requestMethod = "GET"
                    connectTimeout = 2000
                    readTimeout = 2500
                    instanceFollowRedirects = false
                }
                val code = conn.responseCode
                val reader = BufferedReader(InputStreamReader(if (code in 200..299) conn.inputStream else conn.errorStream))
                val body = StringBuilder()
                val buf = CharArray(1024)
                while (body.length < 4096) {
                    val n = reader.read(buf)
                    if (n < 0) break
                    body.append(buf, 0, minOf(n, 4096 - body.length))
                }
                reader.close()
                val text = body.toString().trim()
                val rawJson = if (text.startsWith("{")) text else "\"ok\""
                """{"reachable":true,"http_status":$code,"models_raw":$rawJson}"""
            } catch (e: Exception) {
                """{"reachable":false,"hint":"Chạy 'ollama serve' trong Termux (127.0.0.1:11434) để kết nối LLM cục bộ trực tiếp vào Pocket Lab!","reason":"${e.javaClass.simpleName}"}"""
            }
        }
    }
}
