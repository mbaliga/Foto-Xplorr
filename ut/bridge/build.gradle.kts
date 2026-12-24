// :ut:bridge -- MASTER-PLAN.md Phase 8 / WP8.1, ADR-013 point 2: the shared core behind one small JSON API, for
// shells that are not written in Kotlin (`ut/app`, the Qt shell for Ubuntu Touch, Linux, Windows and Mac).
//
// Two builds of the same commonMain code:
//  - Kotlin/Native `linuxArm64`/`linuxX64`, as the C library `libfotozcore.so`. Opt-in with -Pfotoz.native=true, like
//    every :core:* module's native targets. linuxArm64 is Tier 2 upstream: it is cross-linked on an x86 host, and
//    only linux.yml's arm64 lane ever runs it.
//  - the JVM, for Windows and Mac: androidx publishes no Room or bundled SQLite for Kotlin/Native on Windows.
//    `ut/jvmcore/shim.cpp` offers the same C API on top of it. Always on, so the shared code is tested everywhere.
import org.jetbrains.kotlin.gradle.plugin.mpp.NativeBuildType

plugins {
    alias(libs.plugins.kotlin.multiplatform)
    alias(libs.plugins.kotlin.serialization)
}

val native = providers.gradleProperty("fotoz.native").isPresent

kotlin {
    jvmToolchain(17)
    jvm()

    if (native) {
        linuxX64 {
            binaries {
                // DEBUG is what `linuxX64Test`/`scripts/verify-native.sh` exercise; RELEASE is what the
                // Qt shell (ut/app) links for the amd64 click and the desktop smoke.
                sharedLib(listOf(NativeBuildType.DEBUG, NativeBuildType.RELEASE)) {
                    baseName = "fotozcore"
                }
            }
        }
        linuxArm64 {
            binaries {
                sharedLib(listOf(NativeBuildType.RELEASE)) {
                    baseName = "fotozcore"
                }
            }
        }
    }

    sourceSets {
        commonMain.dependencies {
            implementation(project(":core:model"))
            implementation(project(":core:formats"))
            implementation(project(":core:metadata"))
            implementation(project(":core:search"))
            implementation(project(":core:db"))
            implementation(project(":core:index"))
            implementation(libs.kotlinx.coroutines.core)
            implementation(libs.kotlinx.serialization.json)
            implementation(libs.kotlinx.datetime)
            // Room KMP + the bundled SQLite driver, ADR-013 point 2 ("gives the same fotoz.db on every
            // platform") -- this module opens :core:db's own `FotozDatabase` directly, the same way
            // app/.../LibraryRuntime.kt does for Android and :core:db's own desktopTest does for the JVM.
            implementation(libs.androidx.room.runtime)
            implementation(libs.androidx.sqlite.bundled)
        }
        commonTest.dependencies {
            implementation(kotlin("test"))
        }
        if (native) {
            // Not relying on Kotlin's "default hierarchy template" to create `linuxMain`/`linuxTest`
            // automatically -- created explicitly instead, so this module's build does not depend on
            // that template being active for this project (it wasn't, on this toolchain: `by getting`
            // failed with "KotlinSourceSet with name 'linuxMain' not found"). Every
            // `@CName`/`kotlinx.cinterop` file lives here: those APIs do not resolve from `commonMain`.
            val linuxMain by creating { dependsOn(commonMain.get()) }
            getByName("linuxX64Main").dependsOn(linuxMain)
            getByName("linuxArm64Main").dependsOn(linuxMain)

            // No `dependsOn(linuxMain)` here -- Kotlin's source-set model rejects a "test tree"
            // source set depending on a "main tree" one directly ("different Source Set Trees").
            // `linuxX64Test`/`linuxArm64Test` already see `linuxMain`'s `internal` declarations
            // through the standard, automatic per-target test/main compilation association.
            val linuxTest by creating { dependsOn(commonTest.get()) }
            getByName("linuxX64Test").dependsOn(linuxTest)
            getByName("linuxArm64Test").dependsOn(linuxTest)
        }
    }
}

tasks.withType<AbstractTestTask>().configureEach {
    // The console is all there is to read from a CI run.
    testLogging { exceptionFormat = org.gradle.api.tasks.testing.logging.TestExceptionFormat.FULL }
}

// The jars `ut/jvmcore/shim.cpp` puts on its class path: this module and everything it needs, nothing else.
tasks.register<Sync>("jvmCoreJars") {
    from(tasks.named("jvmJar"))
    from(configurations.named("jvmRuntimeClasspath"))
    into(layout.buildDirectory.dir("jvm-core"))
}
