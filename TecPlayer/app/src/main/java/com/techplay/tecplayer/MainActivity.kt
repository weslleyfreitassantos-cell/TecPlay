package com.techplay.tecplayer

import android.app.Activity
import android.content.res.ColorStateList
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.view.Gravity
import android.view.WindowManager
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.TextView
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.UUID
import java.util.concurrent.Executors

class MainActivity : Activity() {
    private val exec = Executors.newSingleThreadExecutor()
    private val mainHandler = Handler(Looper.getMainLooper())
    private val prefs by lazy { getSharedPreferences("tecplayer", 0) }
    private lateinit var root: LinearLayout
    private lateinit var statusView: TextView
    private var heartbeatStarted = false
    private var registrationInFlight = false
    private var startupVisible = true
    private val uuid get() = prefs.getString("device_uuid", null) ?: UUID.randomUUID().toString().also { prefs.edit().putString("device_uuid", it).apply() }

    override fun onCreate(bundle: Bundle?) {
        super.onCreate(bundle)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        showStartup("Iniciando...")
        register()
    }

    override fun onDestroy() {
        exec.shutdownNow()
        super.onDestroy()
    }

    private fun dp(value: Int) = (value * resources.displayMetrics.density).toInt()
    private fun appColor(resourceId: Int, fallback: String): Int = try {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) getColor(resourceId) else @Suppress("DEPRECATION") resources.getColor(resourceId)
    } catch (_: Exception) { Color.parseColor(fallback) }
    private fun baseLayout(background: Int) = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; gravity = Gravity.CENTER; setPadding(dp(48), dp(28), dp(48), dp(28)); setBackgroundColor(background) }
    private fun label(text: String, size: Float, color: Int) = TextView(this).apply { this.text = text; setTextColor(color); textSize = size; gravity = Gravity.CENTER }
    private fun logoResource(): Int { val splash = resources.getIdentifier("splash", "drawable", packageName); val logo = resources.getIdentifier("logo", "drawable", packageName); return splash.takeIf { it != 0 } ?: logo }

    private fun showStartup(message: String) {
        startupVisible = true
        val background = appColor(R.color.background_color, "#101114")
        val accent = appColor(R.color.primary_color, "#E31B23")
        root = baseLayout(background)
        val imageResource = logoResource()
        if (imageResource != 0) root.addView(ImageView(this).apply { setImageResource(imageResource); adjustViewBounds = true; scaleType = ImageView.ScaleType.CENTER_INSIDE }, LinearLayout.LayoutParams(dp(310), dp(210)).apply { bottomMargin = dp(12) })
        root.addView(label(getString(R.string.app_name), 22f, Color.WHITE), LinearLayout.LayoutParams(-1, -2).apply { bottomMargin = dp(22) })
        root.addView(ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal).apply { isIndeterminate = true; progressTintList = ColorStateList.valueOf(accent); indeterminateTintList = ColorStateList.valueOf(accent) }, LinearLayout.LayoutParams(dp(360), dp(5)).apply { bottomMargin = dp(12) })
        root.addView(label(message, 14f, Color.LTGRAY))
        setContentView(root)
    }

    private fun showStatus(text: String) {
        if (startupVisible || !::statusView.isInitialized) { startupVisible = false; root = baseLayout(appColor(R.color.background_color, "#101114")); statusView = label(text, 24f, Color.WHITE); root.addView(statusView, LinearLayout.LayoutParams(-1, -2)); setContentView(root) } else statusView.text = text
    }

    private fun telemetry() = JSONObject().put("appVersion", "0.1.0").put("appVersionCode", 1).put("app_version", "0.1.0").put("app_version_code", 1).put("sdkInt", Build.VERSION.SDK_INT).put("sdk_int", Build.VERSION.SDK_INT).put("buildFingerprint", Build.FINGERPRINT).put("build_fingerprint", Build.FINGERPRINT)
    private fun register() { if (registrationInFlight) return; registrationInFlight = true; request("POST", "/api/player/register", telemetry().put("deviceUuid", uuid).put("manufacturer", Build.MANUFACTURER).put("model", Build.MODEL).put("androidVersion", Build.VERSION.RELEASE)) { registrationInFlight = false; poll(it) } }
    private fun poll(initial: JSONObject) { val state = initial.optJSONObject("state") ?: JSONObject(); Log.d("TecPlayer", "register state status=${state.optString("status")} hasActivation=${activationCode(state) != null}"); render(state); mainHandler.postDelayed({ request("GET", "/api/player/activation/$uuid", null) { poll(it) } }, 5000) }
    private fun heartbeat() { request("POST", "/api/player/heartbeat", telemetry().put("deviceUuid", uuid).put("manufacturer", Build.MANUFACTURER).put("model", Build.MODEL).put("androidVersion", Build.VERSION.RELEASE)) { val state = it.optJSONObject("state") ?: it; render(state); if (state.optString("status") == "AUTHORIZED") mainHandler.postDelayed({ heartbeat() }, 10000) else heartbeatStarted = false } }
    private fun activationCode(state: JSONObject): String? = listOf("activationCode", "activation_code", "code").firstNotNullOfOrNull { key -> state.optString(key, null)?.takeIf { it.matches(Regex("\\d{6}")) } }

    private fun render(state: JSONObject) {
        val status = state.optString("status"); val code = activationCode(state); val shownCode = if (status == "PENDING") code else null
        if (status == "PENDING" && code != null) prefs.edit().putString("activation_code", code).apply() else if (status == "PENDING") prefs.edit().remove("activation_code").apply()
        if (status == "PENDING" && code == null) mainHandler.postDelayed({ register() }, 1000)
        val text = when (status) {
            "PENDING" -> "ESTE DISPOSITIVO AINDA NÃO ESTÁ ATIVADO\n\nCódigo de ativação\n\n${shownCode?.chunked(3)?.joinToString(" ") ?: "GERANDO..."}"
            "AUTHORIZED" -> { if (!heartbeatStarted) { heartbeatStarted = true; heartbeat() }; "TECH PLAY\n\nPLAYER ATIVO\n\nTerminal: ${state.optJSONObject("terminal")?.optString("name", "—")}\nStatus: ONLINE\n\nTecPlayer 0.1.0\n\nAguardando conteúdo...\n\n${state.optString("manufacturer")} ${state.optString("model")}" }
            "CUSTOMER_SUSPENDED", "LICENSE_SUSPENDED", "LICENSE_EXPIRED" -> "PLAYER TEMPORARIAMENTE INDISPONÍVEL"
            "REVOKED" -> "DISPOSITIVO NÃO AUTORIZADO\n\nAtive novamente ou contate o administrador"
            else -> "CONECTANDO AO TECPLAY"
        }
        runOnUiThread { showStatus(text) }
    }

    private fun request(method: String, path: String, body: JSONObject?, done: (JSONObject) -> Unit) {
        exec.execute { try { val connection = URL(BuildConfig.API_BASE_URL + path).openConnection() as HttpURLConnection; connection.requestMethod = method; connection.setRequestProperty("Content-Type", "application/json"); connection.connectTimeout = 8000; connection.readTimeout = 8000; if (body != null) { connection.doOutput = true; connection.outputStream.use { it.write(body.toString().toByteArray()) } }; done(JSONObject(connection.inputStream.bufferedReader().readText())) } catch (exception: Exception) { Log.e("TecPlayer", "HTTP failure $method $path: ${exception.javaClass.simpleName}"); runOnUiThread { showStatus("SEM CONEXÃO COM O SERVIDOR\n\n${exception.message}") } } }
    }
}
