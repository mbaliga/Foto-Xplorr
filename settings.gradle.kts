pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}

dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}

rootProject.name = "FotoXplorr"
include(":app")

// WP1.8 (FX-005): OPT-IN via `-Pfotoz.benchmarks=true`, matching every other target-specific
// Gradle-property gate in this build (`-Pfotoz.native`, `-PabiSplits`). This repo is routinely
// built in environments with no physical device (CI, cloud sessions), and Macrobenchmark can
// only ever produce real numbers on one -- see benchmarks/README.md for the full story and the
// manual enable steps this gate replaces. `:app`'s own matching `benchmark` build type
// (app/build.gradle.kts) is gated on the identical property, so a plain build never sees either.
if (providers.gradleProperty("fotoz.benchmarks").isPresent) {
    include(":benchmarks")
}
// The connect flavor's network engine (WP1). A plain project module of THIS build — it
// does not resolve through either included build, so the dependencySubstitution rules
// below are unaffected by it.
include(":feature:ai-remote")

// ADR-010 (WP1.2): the shared KMP core. `:app -> :core:*` only (ADR-010 §2) — never add an
// includeBuild or a :feature:* dependency to any of these.
include(":core:model")
include(":core:formats")
include(":core:metadata")
include(":core:search")
include(":core:organize")
include(":core:db")
include(":core:index")

// iOS port (docs/handoff/IOS-PORT.md): the Swift-facing facade over the pure :core:* modules.
// Always included -- it has a jvm() target so its tests run on any host (and in the normal
// gate); the Apple targets + XCFramework appear only with -Pfotoz.ios=true on a macOS host.
include(":ios:core")

// WP8.1 (MASTER-PLAN.md Phase 8 / ADR-013 point 2): the Kotlin/Native C API over the core,
// `libfotozcore.so`. Started ahead of ADR-013/WP8.1's own stated precondition ("P7 released") at
// the owner's explicit request -- see docs/handoff/MASTER-PROGRESS.md's WP8.1 Decisions. Unlike
// every `:core:*` module above, this one has NO non-native target at all (it exists purely to be
// compiled by Kotlin/Native), so -- matching `:benchmarks`' own conditional-include pattern just
// above, not the `:core:*` modules' unconditional one -- its Gradle PROJECT INCLUSION itself must
// be gated behind `-Pfotoz.native=true`, or Kotlin's multiplatform plugin fails immediately with
// "Please initialize at least one Kotlin target" on a plain sync/build.
if (providers.gradleProperty("fotoz.native").isPresent) {
    include(":ut:bridge")
}

// Hyle Design System (com.asystemofcells:hyle / com.asystemofcells:crash-recovery), pulled in via the
// constellation's one sanctioned sharing mechanism (D-A): git submodule + Gradle
// includeBuild dependency substitution. No vendored Hyle source, no registry publish.
// See app/build.gradle.kts for the consumed coordinates and README.md for the AGP-pin
// rationale (D-Q): this repo's own AGP version above must stay in exact lockstep with
// hyle-design-system/gradle/libs.versions.toml's `agp` entry, or Gradle hard-fails
// composite builds with "Using multiple versions of the Android Gradle plugin".
includeBuild("hyle-design-system") {
    // The explicit rule is load-bearing, not decoration. hyle-design-system still contains a
    // :crash-recovery TOMBSTONE that declares the same com.asystemofcells:crash-recovery coordinate as the
    // real module in shared-libraries (deliberately — see that module's MOVED.md; it exists so
    // consumers who have NOT migrated get an actionable compile error rather than an unresolved
    // dependency). With two composites offering one coordinate, Gradle fails with:
    //
    //   Module version 'com.asystemofcells:crash-recovery' is not unique in composite: can be provided by
    //   [project :hyle-design-system:crash-recovery, project :shared-libraries:crash-recovery]
    //
    // Declaring ANY explicit substitution for an included build disables AUTOMATIC substitution
    // for that build, so naming :hyle here removes hyle-design-system as a crash-recovery
    // candidate and the coordinate resolves unambiguously from shared-libraries.
    dependencySubstitution {
        substitute(module("com.asystemofcells:hyle")).using(project(":hyle"))
    }
}

// Shared constellation libraries (com.asystemofcells:crash-recovery, com.asystemofcells:cell-shell,
// com.asystemofcells:search-core), pulled in by
// the same sanctioned mechanism as Hyle (D-A): git submodule + Gradle includeBuild. Gradle
// substitutes those coordinates with this build's projects, so no Maven registry is involved.
//
// crash-recovery MOVED here from hyle-design-system (D-V, superseding D-O): it always had zero
// :hyle dependency, so keeping it inside the design-system repo forced apps that must never
// depend on Hyle to carry the whole Hyle submodule to reach it.
//
// This build pins AGP 8.9.1, identical to hyle-design-system, so both composites agree (D-Q).
includeBuild("shared-libraries")

