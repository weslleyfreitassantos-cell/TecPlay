plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
}

import java.io.File
import java.util.Properties

val signingProperties = Properties().apply {
    System.getenv("TECPLAY_SIGNING_PROPERTIES")?.let { path ->
        File(path).takeIf { it.isFile }?.inputStream()?.use { stream -> load(stream) }
    }
}

val wlApplicationId = providers.gradleProperty("wlApplicationId").orElse("com.techplay.tecplayer").get()
val wlDisplayName = providers.gradleProperty("wlDisplayName").orElse("Tec Play").get()
val wlVersionName = providers.gradleProperty("wlVersionName").orElse("0.1.0").get()
val wlVersionCode = providers.gradleProperty("wlVersionCode").orElse("1").get().toInt()
val wlPrimaryColor = providers.gradleProperty("wlPrimaryColor").orElse("#E31B23").get()
val wlBackgroundColor = providers.gradleProperty("wlBackgroundColor").orElse("#101114").get()
fun buildConfigLiteral(value: String): String = value
    .replace("\\", "\\\\")
    .replace("\"", "\\\"")
    .replace("\r", "\\r")
    .replace("\n", "\\n")
val playerBaseUrl = providers.gradleProperty("SHOW_FUNCTIONS_BASE_URL")
    // Physical devices connected through `adb reverse` reach the local
    // server through loopback. Override this property for emulator or remote
    // deployments when needed.
    .orElse("http://127.0.0.1:3100/api/player/show")
    .get()
    .replace("\\", "\\\\")
    .replace("\"", "\\\"")

android {
    namespace = "dev.show.player"
    compileSdk = 36

    defaultConfig {
        applicationId = wlApplicationId
        minSdk = 26
        targetSdk = 35
        versionCode = wlVersionCode
        versionName = wlVersionName
        resValue("string", "app_name", wlDisplayName)
        resValue("color", "primary_color", wlPrimaryColor)
        resValue("color", "background_color", wlBackgroundColor)
        buildConfigField("String", "WL_DISPLAY_NAME", "\"${buildConfigLiteral(wlDisplayName)}\"")
        buildConfigField("String", "WL_PRIMARY_COLOR", "\"${buildConfigLiteral(wlPrimaryColor)}\"")
        buildConfigField("String", "WL_BACKGROUND_COLOR", "\"${buildConfigLiteral(wlBackgroundColor)}\"")
        buildConfigField("String", "SHOW_FUNCTIONS_BASE_URL", "\"$playerBaseUrl\"")
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions { jvmTarget = "17" }

    signingConfigs {
        create("release") {
            val path = signingProperties.getProperty("storeFile") ?: System.getenv("TECPLAY_STORE_FILE")
            if (path != null) storeFile = File(path)
            storePassword = signingProperties.getProperty("storePassword") ?: System.getenv("TECPLAY_STORE_PASSWORD")
            keyAlias = signingProperties.getProperty("keyAlias") ?: System.getenv("TECPLAY_KEY_ALIAS")
            keyPassword = signingProperties.getProperty("keyPassword") ?: System.getenv("TECPLAY_KEY_PASSWORD")
        }
    }

    buildTypes {
        getByName("release") { signingConfig = signingConfigs.getByName("release") }
    }
}

dependencies {
    val composeBom = platform("androidx.compose:compose-bom:2026.06.00")
    implementation(composeBom)
    androidTestImplementation(composeBom)

    implementation("androidx.activity:activity-compose:1.13.0")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.ui:ui-tooling-preview")
    debugImplementation("androidx.compose.ui:ui-tooling")

    implementation("androidx.media3:media3-exoplayer:1.11.0")
    implementation("androidx.media3:media3-exoplayer-hls:1.11.0")
    implementation("androidx.media3:media3-ui:1.11.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.10.2")
}
