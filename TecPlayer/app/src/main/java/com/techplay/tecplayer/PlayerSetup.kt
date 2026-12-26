package com.techplay.tecplayer

import android.app.Activity
import android.app.ActivityManager
import android.app.AlertDialog
import android.app.role.RoleManager
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.Manifest
import android.content.pm.PackageManager
import android.os.Handler
import android.os.Looper

/** Guided setup uses Android's own consent screens. No permission is granted silently. */
class PlayerSetup(private val activity: MainActivity) {
    private var dialog: AlertDialog? = null
    private val handler = Handler(Looper.getMainLooper())
    private val autoDismiss = Runnable { close() }
    private fun isHome(): Boolean {
        val intent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)
        return activity.packageManager.resolveActivity(intent, PackageManager.MATCH_DEFAULT_ONLY)
            ?.activityInfo?.packageName == activity.packageName
    }
    private fun hasLocation() = activity.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
    private fun isPinned() = activity.getSystemService(ActivityManager::class.java).lockTaskModeState != ActivityManager.LOCK_TASK_MODE_NONE
    private fun guardEnabled(): Boolean {
        val manager = activity.getSystemService(android.view.accessibility.AccessibilityManager::class.java)
        return manager.getEnabledAccessibilityServiceList(android.accessibilityservice.AccessibilityServiceInfo.FEEDBACK_ALL_MASK)
            .any { it.resolveInfo.serviceInfo.packageName == activity.packageName &&
                it.resolveInfo.serviceInfo.name == PlayerAccessibilityGuard::class.java.name }
    }
    fun show() {
        if (activity.isFinishing || dialog?.isShowing == true) return
        val rows = arrayOf(
            "Aplicativo inicial  ·  " + if (isHome()) "Definido" else "Configurar",
            "Localização precisa  ·  " + if (hasLocation()) "Permitida" else "Permitir",
            "Fixação de tela  ·  " + if (isPinned()) "Ativa" else "Ativar",
            "Acessibilidade  ·  " + if (guardEnabled()) "Ativa" else "Opcional",
            "Sobreposição para inicialização  ·  " + if (Settings.canDrawOverlays(activity)) "Permitida" else "Opcional"
        )
        dialog = AlertDialog.Builder(activity)
            .setTitle("Configurar player")
            .setItems(rows) { _, index ->
                when (index) {
                    0 -> chooseHome()
                    1 -> activity.requestSetupLocation()
                    2 -> AlertDialog.Builder(activity)
                        .setTitle("Fixação de tela")
                        .setMessage("O Android pedirá confirmação. A fixação pode ser encerrada pelos controles do sistema. Para bloquear a saída de forma administrada, configure o aparelho como dispositivo gerenciado.")
                        .setNegativeButton(android.R.string.cancel, null)
                        .setPositiveButton("Continuar") { _, _ -> activity.requestScreenPinning() }
                        .show()
                    3 -> open(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))
                    4 -> open(Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:" + activity.packageName)))
                }
            }
            .setNegativeButton("Concluir", null)
            .create()
        dialog?.setOnDismissListener {
            handler.removeCallbacks(autoDismiss)
            dialog = null
        }
        dialog?.show()
        handler.removeCallbacks(autoDismiss)
        handler.postDelayed(autoDismiss, 60_000L)
    }
    private fun chooseHome() {
        if (Build.VERSION.SDK_INT >= 29) {
            val roles = activity.getSystemService(RoleManager::class.java)
            if (roles.isRoleAvailable(RoleManager.ROLE_HOME) && !roles.isRoleHeld(RoleManager.ROLE_HOME)) {
                open(roles.createRequestRoleIntent(RoleManager.ROLE_HOME))
                return
            }
        }
        open(Intent(Settings.ACTION_HOME_SETTINGS))
    }
    private fun open(intent: Intent) {
        activity.openSetupSettings(intent)
    }
    fun close() {
        handler.removeCallbacks(autoDismiss)
        dialog?.dismiss()
        dialog = null
    }
}
