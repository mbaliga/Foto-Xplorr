// SPDX-License-Identifier: Apache-2.0
// The Windows and Mac libfotozcore: the C API of ut/bridge (CApi.kt), over the same Kotlin code running on a small
// Java runtime that ships inside the app. Linux and Ubuntu Touch use the Kotlin/Native build instead and never this;
// it still builds on Linux so that CI can run the shell's own tests against it there.
//
// Beside this library (or in ../Resources, inside a Mac app) it expects
//     runtime/   a Java runtime made with jlink (java.base and little else)
//     jars/      :ut:bridge and its dependencies (gradlew :ut:bridge:jvmCoreJars)
// FOTOZ_JAVA_HOME and FOTOZ_CORE_JARS override the two for tests. There is no network code here, and none of the
// jars has any.
#include <jni.h>

#include <algorithm>
#include <cstdint>
#include <cstdlib>
#include <cstring>
#include <filesystem>
#include <mutex>
#include <string>
#include <vector>

#ifdef _WIN32
#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#include <windows.h>
#define FOTOZ_API extern "C" __declspec(dllexport)
#else
#include <dlfcn.h>
#define FOTOZ_API extern "C" __attribute__((visibility("default")))
#endif

namespace fs = std::filesystem;
using Callback = void (*)(int status, const char *message, void *user);

namespace {

constexpr int kInvalidHandle = -1, kInternalError = -6;

JavaVM *g_vm = nullptr;
jclass g_bridge = nullptr;
std::once_flag g_started;

fs::path here()
{
#ifdef _WIN32
    HMODULE self = nullptr;
    GetModuleHandleExW(GET_MODULE_HANDLE_EX_FLAG_FROM_ADDRESS | GET_MODULE_HANDLE_EX_FLAG_UNCHANGED_REFCOUNT,
                       reinterpret_cast<LPCWSTR>(&here), &self);
    std::wstring buffer(32768, L'\0');
    buffer.resize(GetModuleFileNameW(self, buffer.data(), static_cast<DWORD>(buffer.size())));
    return fs::path(buffer).parent_path();
#else
    Dl_info info{};
    if (!dladdr(reinterpret_cast<void *>(&here), &info) || !info.dli_fname) return {};
    std::error_code ec;
    const fs::path full = fs::canonical(info.dli_fname, ec);
    return (ec ? fs::path(info.dli_fname) : full).parent_path();
#endif
}

fs::path fromEnvironment(const char *name)
{
#ifdef _WIN32
    const std::wstring wide(name, name + std::strlen(name));
    const wchar_t *value = _wgetenv(wide.c_str());
#else
    const char *value = std::getenv(name);
#endif
    return value ? fs::path(value) : fs::path();
}

// The runtime and jars, wherever this build keeps them.
fs::path part(const char *variable, const char *name)
{
    if (const fs::path given = fromEnvironment(variable); !given.empty()) return given;
    std::error_code ec;
    for (const fs::path &base : {here(), here() / ".." / "Resources"})
        if (fs::is_directory(base / name, ec)) return base / name;
    return {};
}

// What JNI_CreateJavaVM can read. On Windows an option is in the machine's old code page, which can't spell every
// folder name (someone's own, in C:\Users), so such a path goes in by its short 8.3 name.
std::string optionPath(const fs::path &path)
{
#ifdef _WIN32
    std::wstring wide = path.wstring();
    if (std::any_of(wide.begin(), wide.end(), [](wchar_t c) { return c > 126; })) {
        std::wstring shorter(32768, L'\0');
        const DWORD n = GetShortPathNameW(wide.c_str(), shorter.data(), static_cast<DWORD>(shorter.size()));
        if (n > 0 && n < shorter.size()) wide.assign(shorter, 0, n);
    }
    std::string out(wide.size() * 4 + 1, '\0');
    const int n = WideCharToMultiByte(CP_ACP, 0, wide.data(), static_cast<int>(wide.size()), out.data(), static_cast<int>(out.size()), nullptr, nullptr);
    out.resize(n > 0 ? n : 0);
    return out;
#else
    return path.string();
#endif
}

using CreateVm = jint(JNICALL *)(JavaVM **, void **, void *);

CreateVm findCreateVm(const fs::path &runtime)
{
#ifdef _WIN32
    const fs::path library = runtime / "bin" / "server" / "jvm.dll";
    // jvm.dll finds its own neighbours in runtime\bin.
    HMODULE module = LoadLibraryExW(library.c_str(), nullptr, LOAD_LIBRARY_SEARCH_DLL_LOAD_DIR | LOAD_LIBRARY_SEARCH_DEFAULT_DIRS);
    if (!module) module = LoadLibraryExW(library.c_str(), nullptr, LOAD_WITH_ALTERED_SEARCH_PATH);
    return module ? reinterpret_cast<CreateVm>(reinterpret_cast<void *>(GetProcAddress(module, "JNI_CreateJavaVM"))) : nullptr;
#else
#ifdef __APPLE__
    const char *name = "libjvm.dylib";
#else
    const char *name = "libjvm.so";
#endif
    void *module = dlopen((runtime / "lib" / "server" / name).c_str(), RTLD_NOW | RTLD_LOCAL);
    return module ? reinterpret_cast<CreateVm>(dlsym(module, "JNI_CreateJavaVM")) : nullptr;
#endif
}

void start()
{
    const fs::path runtime = part("FOTOZ_JAVA_HOME", "runtime"), jars = part("FOTOZ_CORE_JARS", "jars");
    if (runtime.empty() || jars.empty()) return;
    const CreateVm create = findCreateVm(runtime);
    if (!create) return;

    std::string classPath = "-Djava.class.path=";
    std::error_code ec;
    bool first = true;
    for (const auto &entry : fs::directory_iterator(jars, ec)) {
        if (entry.path().extension() != ".jar") continue;
#ifdef _WIN32
        if (!first) classPath += ';';
#else
        if (!first) classPath += ':';
#endif
        first = false;
        classPath += optionPath(entry.path());
    }
    // A gallery's helper, not a server: start fast, stay small, leave the process's signals to the app.
    std::vector<std::string> text = {classPath, "-Xmx512m", "-XX:+UseSerialGC", "-XX:TieredStopAtLevel=1", "-Xrs", "-Dfile.encoding=UTF-8"};
    std::vector<JavaVMOption> options;
    for (std::string &t : text) options.push_back(JavaVMOption{t.data(), nullptr});
    JavaVMInitArgs args{};
    args.version = JNI_VERSION_10;
    args.nOptions = static_cast<jint>(options.size());
    args.options = options.data();
    args.ignoreUnrecognized = JNI_TRUE;
    JNIEnv *env = nullptr;
    JavaVM *vm = nullptr;
    if (create(&vm, reinterpret_cast<void **>(&env), &args) != JNI_OK) return;

    const jclass local = env->FindClass("com/fotoxplorr/ut/bridge/JvmBridge");
    if (!local) {
        env->ExceptionClear();
        return;
    }
    g_bridge = static_cast<jclass>(env->NewGlobalRef(local));
    env->DeleteLocalRef(local);
    g_vm = vm;
}

// The calling thread's JNIEnv. A thread the runtime doesn't know (the shell's scan worker) is attached for the call.
class Env {
public:
    Env()
    {
        std::call_once(g_started, start);
        if (!g_vm) return;
        if (g_vm->GetEnv(reinterpret_cast<void **>(&m_env), JNI_VERSION_10) == JNI_EDETACHED)
            m_attached = g_vm->AttachCurrentThreadAsDaemon(reinterpret_cast<void **>(&m_env), nullptr) == JNI_OK;
        if (m_env && m_env->PushLocalFrame(16) != 0) m_env = nullptr;
    }
    ~Env()
    {
        if (m_env) m_env->PopLocalFrame(nullptr);
        if (m_attached) g_vm->DetachCurrentThread();
    }
    Env(const Env &) = delete;
    Env &operator=(const Env &) = delete;

    explicit operator bool() const { return m_env != nullptr; }
    JNIEnv *operator->() const { return m_env; }

    jmethodID method(const char *name, const char *signature) const
    {
        const jmethodID id = m_env->GetStaticMethodID(g_bridge, name, signature);
        if (!id) m_env->ExceptionClear();
        return id;
    }
    // False, with the exception cleared, when the last call threw.
    bool fine() const
    {
        if (!m_env->ExceptionCheck()) return true;
        m_env->ExceptionClear();
        return false;
    }
    jbyteArray bytes(const char *text) const
    {
        if (!text) return nullptr;
        const auto size = static_cast<jsize>(std::strlen(text));
        const jbyteArray array = m_env->NewByteArray(size);
        if (array) m_env->SetByteArrayRegion(array, 0, size, reinterpret_cast<const jbyte *>(text));
        return array;
    }
    // A malloc'd, nul-terminated copy for fotoz_free_string; null for null.
    char *text(jobject object) const
    {
        if (!object) return nullptr;
        const auto array = static_cast<jbyteArray>(object);
        const jsize size = m_env->GetArrayLength(array);
        char *out = static_cast<char *>(std::malloc(static_cast<size_t>(size) + 1));
        if (!out) return nullptr;
        m_env->GetByteArrayRegion(array, 0, size, reinterpret_cast<jbyte *>(out));
        out[size] = '\0';
        return out;
    }

private:
    JNIEnv *m_env = nullptr;
    bool m_attached = false;
};

jlong idOf(void *handle) { return static_cast<jlong>(reinterpret_cast<intptr_t>(handle)); }

template <typename... Args>
char *textCall(const Env &env, const char *name, const char *signature, Args... args)
{
    const jmethodID method = env.method(name, signature);
    if (!method) return nullptr;
    const jobject result = env->CallStaticObjectMethod(g_bridge, method, args...);
    return env.fine() ? env.text(result) : nullptr;
}

} // namespace

FOTOZ_API void *fotoz_library_open(const char *path)
{
    const Env env;
    if (!env || !path) return nullptr;
    const jmethodID method = env.method("open", "([B)J");
    if (!method) return nullptr;
    const jlong id = env->CallStaticLongMethod(g_bridge, method, env.bytes(path));
    return env.fine() ? reinterpret_cast<void *>(static_cast<intptr_t>(id)) : nullptr;
}

FOTOZ_API void fotoz_library_close(void *handle)
{
    const Env env;
    if (!env || !handle) return;
    if (const jmethodID method = env.method("close", "(J)V")) {
        env->CallStaticVoidMethod(g_bridge, method, idOf(handle));
        env.fine();
    }
}

FOTOZ_API char *fotoz_capabilities()
{
    const Env env;
    return env ? textCall(env, "capabilitiesJson", "()[B") : nullptr;
}

FOTOZ_API char *fotoz_query_page(void *handle, const char *request, const char *cursor)
{
    const Env env;
    return env ? textCall(env, "queryPageJson", "(J[B[B)[B", idOf(handle), env.bytes(request), env.bytes(cursor)) : nullptr;
}

FOTOZ_API char *fotoz_folders(void *handle, const char *request)
{
    const Env env;
    return env ? textCall(env, "foldersJson", "(J[B)[B", idOf(handle), env.bytes(request)) : nullptr;
}

FOTOZ_API char *fotoz_asset_detail(void *handle, long long assetId)
{
    const Env env;
    return env ? textCall(env, "assetDetailJson", "(JJ)[B", idOf(handle), static_cast<jlong>(assetId)) : nullptr;
}

FOTOZ_API char *fotoz_ops_run(void *handle, const char *request)
{
    const Env env;
    return env ? textCall(env, "opsJson", "(J[B)[B", idOf(handle), env.bytes(request)) : nullptr;
}

FOTOZ_API char *fotoz_raw_preview(const char *path)
{
    const Env env;
    return env ? textCall(env, "rawPreviewJson", "([B)[B", env.bytes(path)) : nullptr;
}

FOTOZ_API int fotoz_sync_start(void *handle, const char *source, Callback callback, void *user)
{
    const Env env;
    if (!env) return kInternalError;
    if (!handle) return kInvalidHandle;
    const jmethodID method = env.method("sync", "(J[B[[B)I");
    const jclass bytes = env->FindClass("[B");
    const jobjectArray message = method && bytes ? env->NewObjectArray(1, bytes, nullptr) : nullptr;
    if (!message) {
        env.fine();
        return kInternalError;
    }
    const jint status = env->CallStaticIntMethod(g_bridge, method, idOf(handle), env.bytes(source), message);
    if (!env.fine()) return kInternalError;
    if (char *text = env.text(env->GetObjectArrayElement(message, 0))) {
        if (callback) callback(status, text, user);
        std::free(text);
    }
    return status;
}

FOTOZ_API void fotoz_free_string(char *text) { std::free(text); }

// BridgeStatus (BridgeStatusCodes.kt).
FOTOZ_API int fotoz_status_ok() { return 0; }
FOTOZ_API int fotoz_status_invalid_handle() { return kInvalidHandle; }
FOTOZ_API int fotoz_status_bad_request() { return -2; }
FOTOZ_API int fotoz_status_not_found() { return -3; }
FOTOZ_API int fotoz_status_not_implemented() { return -4; }
FOTOZ_API int fotoz_status_io_error() { return -5; }
FOTOZ_API int fotoz_status_internal_error() { return kInternalError; }
