package com.techplay.tecplayer

import android.app.Activity
import android.content.ClipData
import android.content.ContentProvider
import android.content.ContentValues
import android.content.Intent
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.database.Cursor
import android.database.MatrixCursor
import android.net.Uri
import android.os.Build
import android.os.ParcelFileDescriptor
import android.provider.OpenableColumns
import android.provider.Settings
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

/** Downloads only the configured server's default APK and verifies it before Android sees it. */
class PlayerUpdater(private val activity: Activity, private val baseUrl: String, private val report: (Int, Boolean) -> Unit) {
    private val executor = Executors.newSingleThreadExecutor()
    private val busy = AtomicBoolean(false)
    @Volatile private var closed = false
    private val apk get() = File(File(activity.cacheDir, "player-update"), "player.apk")
    @Volatile var ready = false
        private set

    private fun publish(status: Int, available: Boolean = false) {
        ready = available
        if (!closed) activity.runOnUiThread { if (!closed) report(status, available) }
    }
    @Suppress("DEPRECATION")
    private fun packageFlags() = if (Build.VERSION.SDK_INT >= 28) PackageManager.GET_SIGNING_CERTIFICATES else PackageManager.GET_SIGNATURES
    @Suppress("DEPRECATION")
    private fun signers(p: PackageInfo): Set<String> =
        (if (Build.VERSION.SDK_INT >= 28) p.signingInfo?.apkContentsSigners else p.signatures)
            ?.map { it.toCharsString() }?.toSet() ?: emptySet()
    @Suppress("DEPRECATION")
    private fun version(p: PackageInfo): Long = if (Build.VERSION.SDK_INT >= 28) p.longVersionCode else p.versionCode.toLong()

    @Suppress("DEPRECATION")
    private fun validate(file: File): Boolean {
        val pm = activity.packageManager
        val installed = pm.getPackageInfo(activity.packageName, packageFlags())
        val archive = pm.getPackageArchiveInfo(file.absolutePath, packageFlags()) ?: throw IllegalArgumentException("Invalid APK")
        require(archive.packageName == activity.packageName && signers(installed).isNotEmpty() && signers(installed) == signers(archive))
        return version(archive) > version(installed)
    }

    fun download() {
        if (!busy.compareAndSet(false, true)) { publish(R.string.control_update_busy); return }
        publish(R.string.control_update_downloading)
        executor.execute {
            val part = File(apk.parentFile, "download.part")
            var connection: HttpURLConnection? = null
            try {
                val url = URL(baseUrl + "/download/tecplay.apk")
                require(url.protocol == "https" || (BuildConfig.DEBUG && url.protocol == "http"))
                apk.parentFile?.mkdirs()
                connection = (url.openConnection() as HttpURLConnection).apply {
                    connectTimeout = 10000
                    readTimeout = 20000
                    instanceFollowRedirects = false
                    useCaches = false
                }
                require(connection.responseCode == 200)
                val limit = 250L * 1024 * 1024
                require(connection.contentLengthLong <= limit)
                connection.inputStream.use { input ->
                    part.outputStream().use { output ->
                        val buffer = ByteArray(64 * 1024)
                        var total = 0L
                        while (true) {
                            val n = input.read(buffer)
                            if (n < 0) break
                            total += n
                            require(total <= limit && !closed)
                            output.write(buffer, 0, n)
                        }
                        require(total > 0 && (connection.contentLengthLong < 0 || total == connection.contentLengthLong))
                    }
                }
                if (!validate(part)) {
                    apk.delete()
                    publish(R.string.control_update_current)
                } else {
                    apk.delete()
                    require(part.renameTo(apk))
                    publish(R.string.control_update_ready, true)
                }
            } catch (_: Exception) {
                apk.delete()
                publish(R.string.control_update_failed)
            } finally {
                part.delete()
                connection?.disconnect()
                busy.set(false)
            }
        }
    }

    fun install() {
        if (!ready || !apk.isFile) return
        try {
            if (!validate(apk)) { publish(R.string.control_update_current); return }
            if (Build.VERSION.SDK_INT >= 26 && !activity.packageManager.canRequestPackageInstalls()) {
                publish(R.string.control_update_permission, true)
                val intent = Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + activity.packageName))
                activity.startActivityForResult(intent, INSTALL_PERMISSION)
                return
            }
            val uri = Uri.parse("content://" + activity.packageName + ".playerupdate/apk")
            val intent = Intent(Intent.ACTION_VIEW).setDataAndType(uri, "application/vnd.android.package-archive")
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            intent.clipData = ClipData.newRawUri("APK", uri)
            activity.startActivity(intent)
            publish(R.string.control_update_installer, true)
        } catch (_: Exception) { publish(R.string.control_update_failed) }
    }
    fun permissionReturned() {
        if (Build.VERSION.SDK_INT < 26 || activity.packageManager.canRequestPackageInstalls()) install()
        else publish(R.string.control_update_permission, ready)
    }
    fun close() { closed = true; executor.shutdownNow() }
    companion object { const val INSTALL_PERMISSION = 7241 }
}

/** Read-only, single-file provider. Android receives a temporary URI grant. */
class PlayerUpdateProvider : ContentProvider() {
    private fun file(uri: Uri): File {
        require(uri.authority == context!!.packageName + ".playerupdate" && uri.path == "/apk")
        return File(File(context!!.cacheDir, "player-update"), "player.apk")
    }
    override fun onCreate() = true
    override fun getType(uri: Uri): String { file(uri); return "application/vnd.android.package-archive" }
    override fun openFile(uri: Uri, mode: String): ParcelFileDescriptor {
        require(mode == "r")
        return ParcelFileDescriptor.open(file(uri), ParcelFileDescriptor.MODE_READ_ONLY)
    }
    override fun query(uri: Uri, projection: Array<out String>?, selection: String?, selectionArgs: Array<out String>?, sortOrder: String?): Cursor {
        val f = file(uri)
        val columns = projection ?: arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE)
        return MatrixCursor(columns).apply {
            addRow(columns.map { when (it) { OpenableColumns.DISPLAY_NAME -> "TecPlayer.apk"; OpenableColumns.SIZE -> f.length(); else -> null } })
        }
    }
    override fun insert(uri: Uri, values: ContentValues?): Uri? = throw UnsupportedOperationException()
    override fun delete(uri: Uri, selection: String?, selectionArgs: Array<out String>?): Int = throw UnsupportedOperationException()
    override fun update(uri: Uri, values: ContentValues?, selection: String?, selectionArgs: Array<out String>?): Int = throw UnsupportedOperationException()
}
