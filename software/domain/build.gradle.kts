plugins {
    kotlin("jvm")
    kotlin("plugin.serialization")
}

dependencies {
    // Domain module: pure Kotlin + serialization only, zero infrastructure dependencies.
    implementation("org.jetbrains.kotlinx:kotlinx-serialization-json")
}
