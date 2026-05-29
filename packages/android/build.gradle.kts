// Buildable Compose library module for the design tokens.
// NOTE: not compiled in the generator's CI environment (no Gradle/Kotlin toolchain).
plugins {
    id("com.android.library")
    id("org.jetbrains.kotlin.android")
    id("maven-publish")
}

android {
    namespace = "com.stockgro.design.tokens"
    compileSdk = 34
    defaultConfig {
        minSdk = 24
    }
    buildFeatures {
        compose = true
    }
    composeOptions {
        kotlinCompilerExtensionVersion = "1.5.14"
    }
    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation("androidx.compose.ui:ui:1.6.8")
    implementation("androidx.compose.runtime:runtime:1.6.8")
    implementation("androidx.compose.foundation:foundation:1.6.8")
}

// Publishing config is stubbed; wiring credentials/repository is a follow-up (spec §8).
publishing {
    publications {
        create<MavenPublication>("release") {
            groupId = "com.stockgro.design"
            artifactId = "tokens"
            version = "1.0.0"
            afterEvaluate { from(components["release"]) }
        }
    }
}
