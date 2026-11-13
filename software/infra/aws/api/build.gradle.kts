plugins {
    kotlin("jvm")
    kotlin("plugin.serialization")
    id("com.gradleup.shadow") version "9.0.0-beta12"
}

dependencies {
    // Depends on core (transitively domain + application) and the review adapter module.
    implementation(project(":software:infra:aws:core"))
    implementation(project(":software:infra:aws:review"))
    implementation(project(":software:application"))
    implementation(project(":software:domain"))

    // Serialization for API request/response models.
    implementation("org.jetbrains.kotlinx:kotlinx-serialization-json")

    // Coroutines for bridging suspend use cases from the Lambda handler.
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-core")

    // AWS Lambda Java runtime (versions from root constraints).
    implementation("com.amazonaws:aws-lambda-java-core")
    implementation("com.amazonaws:aws-lambda-java-events")

    // Koin for dependency injection (version from root BOM).
    implementation("io.insert-koin:koin-core")

    // Koin test support for JUnit 5.
    testImplementation("io.insert-koin:koin-test-junit5")
}

tasks.shadowJar {
    archiveBaseName.set("questiondoctor-api")
    archiveClassifier.set("")
    archiveVersion.set("")
    mergeServiceFiles()
}
