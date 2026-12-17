package com.techplay.tecplayer

/** Bounded, process-local diagnostics. Never retain stack traces or server responses. */
object PlayerLog {
    private val entries = ArrayDeque<String>()
    private val urls = Regex("""https?://\S+""", RegexOption.IGNORE_CASE)
    private val ids = Regex("""[0-9a-fA-F]{8}-[0-9a-fA-F-]{27,}""")
    private val secrets = Regex("""(?i)(bearer|device|token|password|secret|authorization)[=: ]+\S+""")

    @Synchronized private fun append(level: String, message: String, error: Throwable?) {
        val safe = message.replace(urls, "[URL]").replace(ids, "[ID]").replace(secrets, "[REDACTED]")
            .replace(Regex("""/api/\S+"""), "[API]").take(240)
        val time = java.text.SimpleDateFormat("HH:mm:ss", java.util.Locale.getDefault()).format(java.util.Date())
        entries.addLast("$time $level $safe" + (error?.let { " (${it.javaClass.simpleName})" } ?: ""))
        while (entries.size > 200) entries.removeFirst()
        if (level != "I") runCatching {
            val line = safe + (error?.let { " (${it.javaClass.simpleName})" } ?: "")
            if (level == "E") android.util.Log.e("TecPlayer", line) else android.util.Log.w("TecPlayer", line)
        }
    }
    fun w(tag: String, message: String, error: Throwable? = null) = append("W", message, error)
    fun e(tag: String, message: String, error: Throwable? = null) = append("E", message, error)
    fun info(message: String) = append("I", message, null)
    @Synchronized fun snapshot(): List<String> = entries.toList().asReversed()
    @Synchronized fun clear() { entries.clear() }
}
