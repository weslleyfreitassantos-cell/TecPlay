plugins { id("com.android.application"); id("org.jetbrains.kotlin.android") }
import java.util.Properties
import java.io.File

val signingProperties = Properties().apply {
    System.getenv("TECPLAY_SIGNING_PROPERTIES")?.let { path -> File(path).takeIf { it.isFile }?.inputStream()?.use { stream -> load(stream) } }
}

val wlApplicationId = providers.gradleProperty("wlApplicationId").orElse("com.techplay.tecplayer").get()
val wlDisplayName = providers.gradleProperty("wlDisplayName").orElse("TecPlay").get()
val wlVersionName = providers.gradleProperty("wlVersionName").orElse("0.1.0").get()
val wlVersionCode = providers.gradleProperty("wlVersionCode").orElse("1").get().toInt()
val wlPrimaryColor = providers.gradleProperty("wlPrimaryColor").orElse("#66CCFF").get()
val wlBackgroundColor = providers.gradleProperty("wlBackgroundColor").orElse("#080B10").get()
// Release so fala HTTPS. Debug continua apontando para o servidor local em HTTP.
val wlApiBaseUrlOverride = providers.gradleProperty("wlApiBaseUrl").orNull?.trimEnd('/')
val debugApiBaseUrl = wlApiBaseUrlOverride ?: "http://192.168.100.10:3100"
val releaseApiBaseUrl = wlApiBaseUrlOverride ?: "https://tecplayer.grupotec.dev.br"
if (gradle.startParameter.taskNames.any { it.contains("Release", ignoreCase = true) }) {
    require(releaseApiBaseUrl.startsWith("https://")) { "wlApiBaseUrl precisa usar https:// em builds release" }
}

android { namespace = "com.techplay.tecplayer"; compileSdk = 35; buildToolsVersion = "35.0.0"
    defaultConfig { applicationId = wlApplicationId; minSdk = 23; targetSdk = 35; versionCode = wlVersionCode; versionName = wlVersionName; resValue("string", "app_name", wlDisplayName); resValue("color", "primary_color", wlPrimaryColor); resValue("color", "background_color", wlBackgroundColor) }
    buildFeatures { buildConfig = true }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
    kotlinOptions { jvmTarget = "17" }
    buildTypes { debug { manifestPlaceholders["usesCleartextTraffic"] = "true"; buildConfigField("String", "API_BASE_URL", "\"$debugApiBaseUrl\"") } }
    signingConfigs { create("release") { val path = signingProperties.getProperty("storeFile") ?: System.getenv("TECPLAY_STORE_FILE"); if (path != null) storeFile = File(path); storePassword = signingProperties.getProperty("storePassword") ?: System.getenv("TECPLAY_STORE_PASSWORD"); keyAlias = signingProperties.getProperty("keyAlias") ?: System.getenv("TECPLAY_KEY_ALIAS"); keyPassword = signingProperties.getProperty("keyPassword") ?: System.getenv("TECPLAY_KEY_PASSWORD") } }
    buildTypes { release { signingConfig = signingConfigs.getByName("release"); manifestPlaceholders["usesCleartextTraffic"] = "false"; buildConfigField("String", "API_BASE_URL", "\"$releaseApiBaseUrl\"") } }
}

dependencies {
    implementation("androidx.media3:media3-exoplayer:1.5.1")
    implementation("com.google.android.gms:play-services-location:21.3.0")
    testImplementation("junit:junit:4.13.2")
}
