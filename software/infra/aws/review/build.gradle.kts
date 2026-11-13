plugins {
    kotlin("jvm")
    kotlin("plugin.serialization")
}

dependencies {
    // Depends on core (which transitively provides domain and application).
    implementation(project(":software:infra:aws:core"))
    implementation(project(":software:application"))
    implementation(project(":software:domain"))

    // Koin for dependency injection (version from root BOM).
    implementation("io.insert-koin:koin-core")

    // Serialization for prompt payloads and structured AI output.
    implementation("org.jetbrains.kotlinx:kotlinx-serialization-json")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-core")

    // AWS SDK for Kotlin — Bedrock Runtime (the only cloud dependency in Stage 1).
    implementation("aws.sdk.kotlin:bedrockruntime")
}
