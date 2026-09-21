plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.plugin.compose")
}

val showFunctionsBaseUrl = providers.gradleProperty("SHOW_FUNCTIONS_BASE_URL")
    .orElse("http://10.0.2.2:3100/api/player/show")
    .get()
    .replace("\\", "\\\\")
    .replace("\"", "\\\"")
val showDebugKeystorePath = providers.gradleProperty("SHOW_DEBUG_KEYSTORE_PATH").orNull

android {
    namespace = "dev.show.player"
    compileSdk = 36

    defaultConfig {
        applicationId = "dev.show.player"
        minSdk = 26
        targetSdk = 36
        versionCode = 12
        versionName = "0.5.0"
        buildConfigField("String", "SHOW_FUNCTIONS_BASE_URL", "\"$showFunctionsBaseUrl\"")
    }

    signingConfigs {
        if (!showDebugKeystorePath.isNullOrBlank()) {
            create("showTest") {
                storeFile = file(showDebugKeystorePath)
                storePassword = "android"
                keyAlias = "showdebug"
                keyPassword = "android"
            }
        }
    }

    buildTypes {
        getByName("debug") {
            applicationIdSuffix = ".debug"
            versionNameSuffix = "-debug"
            if (!showDebugKeystorePath.isNullOrBlank()) {
                signingConfig = signingConfigs.getByName("showTest")
            }
        }
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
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
