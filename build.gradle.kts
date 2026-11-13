plugins {
    kotlin("jvm") version "2.3.20" apply false
    kotlin("plugin.serialization") version "2.3.20" apply false
    id("org.jetbrains.kotlinx.kover") version "0.9.8"
}

allprojects {
    group = "nl.vintik.questiondoctor"
    version = "0.1.0-SNAPSHOT"

    repositories {
        mavenCentral()
    }
}

// Root-level Kover aggregation: 80% aggregate coverage enforced, 90% aspirational
// (see .kiro/steering — testing is a per-stage concern; the gate is wired here from the start).
dependencies {
    kover(project(":software:domain"))
    kover(project(":software:application"))
    kover(project(":software:infra:aws:core"))
    kover(project(":software:infra:aws:api"))
    kover(project(":software:infra:aws:review"))
}

kover {
    reports {
        total {
            filters {
                excludes {
                    classes(
                        // Entry points
                        "*ApplicationKt",
                        // DI wiring — thin Koin modules, covered via integration tests
                        "nl.vintik.questiondoctor.infra.aws.core.KoinModulesKt*",
                        "nl.vintik.questiondoctor.infra.aws.api.ApiKoinModulesKt*",
                    )
                    // kotlinx.serialization generates constructor/companion bytecode we do not test
                    annotatedBy("kotlinx.serialization.Serializable")
                }
            }
            xml { onCheck = true }
            html { onCheck = true }
            log {
                onCheck = true
                format = "Project Coverage: <value>%"
            }
        }
        verify {
            rule {
                // Enforced minimum. 90% is aspirational (see steering testing standards).
                minBound(80)
            }
        }
    }
}

subprojects {
    apply(plugin = "org.jetbrains.kotlin.jvm")
    apply(plugin = "org.jetbrains.kotlinx.kover")

    configure<JavaPluginExtension> {
        toolchain {
            languageVersion.set(JavaLanguageVersion.of(25))
        }
    }

    tasks.withType<org.jetbrains.kotlin.gradle.tasks.KotlinCompile> {
        compilerOptions {
            freeCompilerArgs.add("-Xjsr305=strict")
            jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_25)
        }
    }

    tasks.withType<Test> {
        useJUnitPlatform()
    }

    dependencies {
        // Koin BOM for consistent Koin versions across modules
        "implementation"(platform("io.insert-koin:koin-bom:4.2.1"))

        // Kotlin standard library
        "implementation"("org.jetbrains.kotlin:kotlin-stdlib")

        // Logging
        "implementation"("io.github.oshai:kotlin-logging-jvm:8.0.02")
        "implementation"("org.slf4j:slf4j-simple:2.0.17")

        constraints {
            "implementation"("org.jetbrains.kotlinx:kotlinx-serialization-json:1.11.0")
            "implementation"("org.jetbrains.kotlinx:kotlinx-coroutines-core:1.11.0")
            "implementation"("io.insert-koin:koin-core:4.2.1")
            "implementation"("io.insert-koin:koin-test:4.2.1")
            "implementation"("io.insert-koin:koin-test-junit5:4.2.1")
            "implementation"("com.amazonaws:aws-lambda-java-core:1.4.0")
            "implementation"("com.amazonaws:aws-lambda-java-events:3.16.1")

            val awsSdkKotlinVersion = "1.6.92"
            "implementation"("aws.sdk.kotlin:bedrockruntime:$awsSdkKotlinVersion")
        }

        // Testing dependencies shared across all modules
        "testImplementation"("org.junit.jupiter:junit-jupiter:6.0.3")
        "testImplementation"("io.mockk:mockk:1.14.9")
        "testImplementation"(kotlin("test"))
        "testImplementation"("org.jetbrains.kotlinx:kotlinx-coroutines-test:1.11.0")
    }
}
