plugins {
    kotlin("jvm")
    kotlin("plugin.serialization")
}

dependencies {
    // Application depends on domain (inward dependency direction).
    api(project(":software:domain"))

    // Serialization for application-layer DTOs.
    implementation("org.jetbrains.kotlinx:kotlinx-serialization-json")

    // Coroutines — ports that call Bedrock are suspend functions.
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-core")
}
