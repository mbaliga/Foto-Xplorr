# SPDX-License-Identifier: Apache-2.0
# libfotozcore for Windows and Mac: the C API over the Kotlin core on a bundled Java runtime (see shim.cpp).
#   cmake -S ut/jvmcore -B build/jvmcore -DFOTOZ_JDK=$JAVA_HOME
cmake_minimum_required(VERSION 3.16)
project(fotozcore LANGUAGES CXX)
set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_VISIBILITY_PRESET hidden)

set(FOTOZ_JDK "$ENV{JAVA_HOME}" CACHE PATH "A JDK, for jni.h only")
file(TO_CMAKE_PATH "${FOTOZ_JDK}" FOTOZ_JDK)
if(WIN32)
    set(JNI_PLATFORM win32)
elseif(APPLE)
    set(JNI_PLATFORM darwin)
else()
    set(JNI_PLATFORM linux)
endif()

add_library(fotozcore SHARED shim.cpp)
target_include_directories(fotozcore PRIVATE "${FOTOZ_JDK}/include" "${FOTOZ_JDK}/include/${JNI_PLATFORM}")
target_link_libraries(fotozcore PRIVATE ${CMAKE_DL_LIBS})
# The same file name rule everywhere (fotozcore.dll, libfotozcore.dylib, libfotozcore.so) and one folder, whatever the generator.
set_target_properties(fotozcore PROPERTIES
    RUNTIME_OUTPUT_DIRECTORY "$<1:${CMAKE_BINARY_DIR}>" LIBRARY_OUTPUT_DIRECTORY "$<1:${CMAKE_BINARY_DIR}>")
