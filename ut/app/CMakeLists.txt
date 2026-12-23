# SPDX-License-Identifier: Apache-2.0
# Fotoz for Ubuntu Touch, Linux, Windows and Mac: a Qt Quick shell over libfotozcore (ut/bridge; on Windows and Mac
# through ut/jvmcore).
#
#   Click (Clickable):  clickable build --arch arm64     (see clickable.yaml, docs/handoff/UT-PORT.md)
#   Desktop (Qt 5.15 or Qt 6):
#       cmake -S ut/app -B build/ut-app -DFOTOZ_BUILD_TESTS=ON && cmake --build build/ut-app
#
# FOTOZ_CORE_LIB: path of the libfotozcore.so to ship next to the binary (click) / use in tests.
# It is built separately by Gradle (-Pfotoz.native) because a Kotlin/Native toolchain does not
# belong inside the Clickable container.
cmake_minimum_required(VERSION 3.16)
project(fotoz VERSION 0.5.0 LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_AUTOMOC ON)
set(CMAKE_AUTORCC ON)

option(FOTOZ_DESKTOP "Desktop build (Linux, Windows, Mac): FHS install layout (bin/, lib/fotoz, share/...), folder picker, folder watching" OFF)
option(FOTOZ_BUILD_TESTS "Build the QtTest suite (needs a fake core + Qt Test)" OFF)
set(FOTOZ_CORE_LIB "" CACHE FILEPATH "libfotozcore.so to bundle (click) or load (tests)")

# Both Qt majors build this shell. With both installed, Qt 6 wins unless -DFOTOZ_QT_MAJOR=5 is given.
set(FOTOZ_QT_MAJOR "" CACHE STRING "Force Qt major version (5 or 6); empty = newest installed")
if(FOTOZ_QT_MAJOR)
    find_package(QT NAMES Qt${FOTOZ_QT_MAJOR} REQUIRED COMPONENTS Core)
else()
    find_package(QT NAMES Qt6 Qt5 REQUIRED COMPONENTS Core)
endif()
if(APPLE)
    # Qt 6.8 has every program link Apple's old AGL as well, which nothing here uses and Xcode 26 no longer has. Qt takes
    # this target as it finds it.
    if(NOT TARGET WrapOpenGL::WrapOpenGL)
        add_library(WrapOpenGL::WrapOpenGL INTERFACE IMPORTED)
        target_link_libraries(WrapOpenGL::WrapOpenGL INTERFACE "-framework OpenGL")
    endif()
endif()
find_package(Qt${QT_VERSION_MAJOR} REQUIRED COMPONENTS Core Gui Qml Quick QuickControls2)

add_library(fotozshell STATIC src/CoreApi.cpp src/Models.cpp src/LibraryController.cpp src/PhotoImageProvider.cpp src/SystemActions.cpp)
target_include_directories(fotozshell PUBLIC src)
target_link_libraries(fotozshell PUBLIC Qt${QT_VERSION_MAJOR}::Core Qt${QT_VERSION_MAJOR}::Gui Qt${QT_VERSION_MAJOR}::Quick ${CMAKE_DL_LIBS})
if(APPLE)
    enable_language(OBJCXX)
    target_sources(fotozshell PRIVATE src/MacShare.mm)
    target_link_libraries(fotozshell PUBLIC "-framework AppKit")
elseif(WIN32)
    target_link_libraries(fotozshell PUBLIC windowscodecs ole32)
elseif(FOTOZ_DESKTOP AND UNIX)
    # The desktop portal's "open with" and "show in folder". Part of Qt's base package; the phone build has no use for it.
    find_package(Qt${QT_VERSION_MAJOR} REQUIRED COMPONENTS DBus)
    target_link_libraries(fotozshell PUBLIC Qt${QT_VERSION_MAJOR}::DBus)
    target_compile_definitions(fotozshell PRIVATE FOTOZ_DBUS)
endif()
find_package(Threads REQUIRED)
target_link_libraries(fotozshell PUBLIC Threads::Threads)

add_executable(fotoz src/main.cpp qml.qrc)
target_compile_definitions(fotoz PRIVATE FOTOZ_VERSION="${PROJECT_VERSION}")
target_link_libraries(fotoz PRIVATE fotozshell Qt${QT_VERSION_MAJOR}::Qml Qt${QT_VERSION_MAJOR}::Quick Qt${QT_VERSION_MAJOR}::QuickControls2)
# The core sits in <install>/lib next to the binary.
set_target_properties(fotoz PROPERTIES INSTALL_RPATH "$ORIGIN/lib" BUILD_WITH_INSTALL_RPATH ON)

if(FOTOZ_DESKTOP)
    target_compile_definitions(fotoz PRIVATE FOTOZ_DESKTOP)
endif()
if(FOTOZ_DESKTOP AND WIN32)
    # Fotoz.exe only: desktop/scripts/package-windows.ps1 puts the installer together around it.
    target_sources(fotoz PRIVATE packaging/fotoz.rc)
    target_include_directories(fotoz PRIVATE packaging)   # the .rc finds its icon there
    set_target_properties(fotoz PROPERTIES WIN32_EXECUTABLE ON OUTPUT_NAME Fotoz)
elseif(FOTOZ_DESKTOP AND APPLE)
    # Fotoz.app without Qt or the core inside: desktop/scripts/package-mac.sh adds them.
    # One place for the Apple identity, shared with the iPhone and iPad app.
    file(STRINGS ${CMAKE_CURRENT_SOURCE_DIR}/../../ios/Config/Identity.xcconfig FOTOZ_BUNDLE_ID REGEX "^FOTOZ_BUNDLE_ID")
    string(REGEX REPLACE "^FOTOZ_BUNDLE_ID *= *" "" FOTOZ_BUNDLE_ID "${FOTOZ_BUNDLE_ID}")
    configure_file(packaging/Info.plist.in ${CMAKE_CURRENT_BINARY_DIR}/Info.plist @ONLY)
    target_sources(fotoz PRIVATE packaging/fotoz.icns)
    set_source_files_properties(packaging/fotoz.icns PROPERTIES MACOSX_PACKAGE_LOCATION Resources)
    set_target_properties(fotoz PROPERTIES MACOSX_BUNDLE ON OUTPUT_NAME Fotoz
        MACOSX_BUNDLE_INFO_PLIST ${CMAKE_CURRENT_BINARY_DIR}/Info.plist
        INSTALL_RPATH "@executable_path/../Frameworks" BUILD_WITH_INSTALL_RPATH OFF)
elseif(FOTOZ_DESKTOP)
    # ---- Linux desktop packaging (docs/handoff/LINUX-PORT.md; Flatpak: linux/flatpak/) ------------------
    include(GNUInstallDirs)
    set(FOTOZ_APP_ID "io.github.mbaliga.Fotoz")
    set(LINUX_PKG "${CMAKE_CURRENT_SOURCE_DIR}/../../linux/packaging")
    set_target_properties(fotoz PROPERTIES INSTALL_RPATH "$ORIGIN/../lib/fotoz" BUILD_WITH_INSTALL_RPATH ON)
    install(TARGETS fotoz RUNTIME DESTINATION ${CMAKE_INSTALL_BINDIR})
    install(FILES ${LINUX_PKG}/${FOTOZ_APP_ID}.desktop DESTINATION ${CMAKE_INSTALL_DATADIR}/applications)
    install(FILES ${LINUX_PKG}/${FOTOZ_APP_ID}.metainfo.xml DESTINATION ${CMAKE_INSTALL_DATADIR}/metainfo)
    install(FILES assets/icon.svg DESTINATION ${CMAKE_INSTALL_DATADIR}/icons/hicolor/scalable/apps RENAME ${FOTOZ_APP_ID}.svg)
    if(FOTOZ_CORE_LIB)
        install(FILES ${FOTOZ_CORE_LIB} DESTINATION lib/fotoz)   # private dir, not the multiarch libdir: main.cpp looks for ../lib/fotoz
    else()
        message(WARNING "FOTOZ_CORE_LIB not set: the installed app will start but show 'core library could not be loaded'.")
    endif()

    # .deb (Ubuntu/Debian) and a plain tarball: `cmake --build . --target package`. The deb depends on the
    # distribution's own Qt (nothing is bundled); Flatpak (linux/flatpak/) is the sandboxed route.
    set(CPACK_GENERATOR "DEB;TGZ")
    set(CPACK_PACKAGE_NAME "fotoz")
    set(CPACK_PACKAGE_VERSION "${PROJECT_VERSION}")
    set(CPACK_PACKAGE_DESCRIPTION_SUMMARY "Offline photo and video gallery for the folders on this computer")
    set(CPACK_PACKAGE_CONTACT "A System of Cells <mbaliga@users.noreply.github.com>")   # GitHub's own no-reply address; a real one is the owner's to give
    set(CPACK_PACKAGING_INSTALL_PREFIX "/usr")
    set(CPACK_DEBIAN_FILE_NAME DEB-DEFAULT)
    set(CPACK_DEBIAN_PACKAGE_SECTION "graphics")
    set(CPACK_DEBIAN_PACKAGE_SHLIBDEPS ON)
    if(QT_VERSION_MAJOR EQUAL 5)
        set(CPACK_DEBIAN_PACKAGE_DEPENDS "qml-module-qtquick2, qml-module-qtquick-controls2, qml-module-qtquick-layouts, qml-module-qtquick-window2, qml-module-qtquick-templates2, qml-module-qt-labs-platform, qml-module-qtmultimedia, gstreamer1.0-plugins-base, gstreamer1.0-plugins-good")
        set(CPACK_DEBIAN_PACKAGE_RECOMMENDS "qt5-image-formats-plugins, kimageformat-plugins, gstreamer1.0-libav")
    else()
        # The gstreamer ones are not optional: Qt 6.4 crashes on the first video when they are missing, and its own packages don't ask for them.
        set(CPACK_DEBIAN_PACKAGE_DEPENDS "gstreamer1.0-plugins-base, gstreamer1.0-plugins-good, gstreamer1.0-gl, qml6-module-qtquick, qml6-module-qtquick-controls, qml6-module-qtquick-layouts, qml6-module-qtquick-window, qml6-module-qtquick-templates, qml6-module-qtquick-dialogs, qml6-module-qtqml-workerscript, qml6-module-qtmultimedia")
        # HEIC, AVIF, WebP and TIFF pictures, and most video. The app says so plainly for any file it still can't show.
        set(CPACK_DEBIAN_PACKAGE_RECOMMENDS "qt6-image-formats-plugins, kimageformat6-plugins, gstreamer1.0-libav")
    endif()
    include(CPack)
else()
# ---- click packaging --------------------------------------------------------------------
# Clickable's cmake builder runs `make DESTDIR=<install_dir> install` with CMAKE_INSTALL_PREFIX=/.
# so everything lands at the click root.
if(NOT DEFINED CLICK_ARCH)
    if(CMAKE_LIBRARY_ARCHITECTURE MATCHES "aarch64")
        set(CLICK_ARCH arm64)
    elseif(CMAKE_LIBRARY_ARCHITECTURE MATCHES "x86_64")
        set(CLICK_ARCH amd64)
    else()
        set(CLICK_ARCH armhf)
    endif()
endif()
# Clickable passes these from clickable.yaml's `framework` (the one place that decides the OS target);
# the defaults below only matter for a plain desktop cmake run.
if(NOT CLICK_FRAMEWORK)
    set(CLICK_FRAMEWORK "ubuntu-touch-24.04-1.x")
endif()
if(NOT CLICK_POLICY_VERSION)
    set(CLICK_POLICY_VERSION "2404.1")
endif()
set(EXEC "fotoz")

configure_file(manifest.json.in ${CMAKE_CURRENT_BINARY_DIR}/manifest.json @ONLY)
configure_file(fotoz.desktop.in ${CMAKE_CURRENT_BINARY_DIR}/fotoz.desktop @ONLY)
configure_file(fotoz.apparmor.in ${CMAKE_CURRENT_BINARY_DIR}/fotoz.apparmor @ONLY)

install(TARGETS fotoz RUNTIME DESTINATION ${CMAKE_INSTALL_PREFIX})
install(FILES ${CMAKE_CURRENT_BINARY_DIR}/manifest.json
              ${CMAKE_CURRENT_BINARY_DIR}/fotoz.desktop
              ${CMAKE_CURRENT_BINARY_DIR}/fotoz.apparmor
              assets/icon.svg
        DESTINATION ${CMAKE_INSTALL_PREFIX})
if(FOTOZ_CORE_LIB)
    install(FILES ${FOTOZ_CORE_LIB} DESTINATION ${CMAKE_INSTALL_PREFIX}/lib)
else()
    message(WARNING "FOTOZ_CORE_LIB not set: the installed app will start but show 'core library could not be loaded'.")
endif()
endif()  # FOTOZ_DESKTOP / click

# ---- tests -----------------------------------------------------------------------------
if(FOTOZ_BUILD_TESTS)
    enable_testing()
    find_package(Qt${QT_VERSION_MAJOR} REQUIRED COMPONENTS Test)
    add_library(fakecore SHARED tests/fakecore.cpp)
    set_target_properties(fakecore PROPERTIES OUTPUT_NAME fakecore WINDOWS_EXPORT_ALL_SYMBOLS ON)

    add_executable(tst_shell tests/tst_shell.cpp qml.qrc)
    target_link_libraries(tst_shell PRIVATE fotozshell Qt${QT_VERSION_MAJOR}::Test Qt${QT_VERSION_MAJOR}::Qml Qt${QT_VERSION_MAJOR}::Quick Qt${QT_VERSION_MAJOR}::QuickControls2)
    target_compile_definitions(tst_shell PRIVATE FAKECORE_PATH="$<TARGET_FILE:fakecore>" FOTOZ_VERSION="${PROJECT_VERSION}")
    add_dependencies(tst_shell fakecore)
    # Also into a file: on Windows and Mac what Qt Test prints can go to the system's own log and not to ctest.
    add_test(NAME shell_with_fake_core COMMAND tst_shell -o tst_shell.xml,xml -o -,txt)
    set_tests_properties(shell_with_fake_core PROPERTIES ENVIRONMENT "QT_QPA_PLATFORM=offscreen")

    if(FOTOZ_CORE_LIB)
        add_executable(tst_realcore tests/tst_realcore.cpp qml.qrc)
        target_link_libraries(tst_realcore PRIVATE fotozshell Qt${QT_VERSION_MAJOR}::Test Qt${QT_VERSION_MAJOR}::Qml Qt${QT_VERSION_MAJOR}::Quick Qt${QT_VERSION_MAJOR}::QuickControls2)
        target_compile_definitions(tst_realcore PRIVATE REALCORE_PATH="${FOTOZ_CORE_LIB}" FOTOZ_VERSION="${PROJECT_VERSION}")
        add_test(NAME shell_with_real_core COMMAND tst_realcore -o tst_realcore.xml,xml -o -,txt)
        set_tests_properties(shell_with_real_core PROPERTIES ENVIRONMENT "QT_QPA_PLATFORM=offscreen")
    endif()
endif()
