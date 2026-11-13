plugins {
    kotlin("jvm")
    kotlin("plugin.serialization")
}

dependencies {
    // Depends on domain and application (inward dependency direction).
    api(project(":software:domain"))
    api(project(":software:application"))

    // Koin for dependency injection (version from root BOM).
    implementation("io.insert-koin:koin-core")

    // Koin static configuration verification for the Koin module test.
    testImplementation("io.insert-koin:koin-test")
    testImplementation("io.insert-koin:koin-test-junit5")

    // Serialization for shared config / JSON.
    implementation("org.jetbrains.kotlinx:kotlinx-serialization-json")
}
