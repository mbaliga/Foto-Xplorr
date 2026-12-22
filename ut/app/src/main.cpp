// SPDX-License-Identifier: Apache-2.0
// Fotoz for Ubuntu Touch, Linux, Windows and Mac: a Qt Quick shell over libfotozcore.
// No network code of any kind lives in this program (see ../README.md and tests/offline_gate.sh).
#include "LibraryController.h"
#include "PhotoImageProvider.h"
#include "SystemActions.h"
#include <QCommandLineParser>
#include <QCoreApplication>
#include <QDir>
#include <QFileInfo>
#include <QFontDatabase>
#include <QGuiApplication>
#include <QIcon>
#include <QQmlApplicationEngine>
#include <QQmlContext>
#include <QQuickStyle>
#include <QStandardPaths>
#include <QTextStream>
#include <thread>
#ifdef Q_OS_MACOS
#include <sys/resource.h>
#endif

static QString findCore()
{
    const QByteArray env = qgetenv("FOTOZ_CORE_LIB");
    if (!env.isEmpty()) return QString::fromLocal8Bit(env);
    const QString dir = QCoreApplication::applicationDirPath();
#if defined(Q_OS_WIN)
    return dir + QStringLiteral("/core/fotozcore.dll");
#elif defined(Q_OS_MACOS)
    return QDir::cleanPath(dir + QStringLiteral("/../Resources/core/libfotozcore.dylib"));   // Fotoz.app/Contents/MacOS
#else
    // Click: <root>/lib. Desktop install: <prefix>/bin + <prefix>/lib/fotoz. Flatpak: /app/bin + /app/lib/fotoz.
    for (const QString &rel : {QStringLiteral("/lib/libfotozcore.so"), QStringLiteral("/../lib/fotoz/libfotozcore.so"), QStringLiteral("/libfotozcore.so"), QStringLiteral("/../lib/libfotozcore.so")}) {
        if (QFile::exists(dir + rel)) return dir + rel;
    }
    return dir + QStringLiteral("/lib/libfotozcore.so");
#endif
}

int main(int argc, char *argv[])
{
    // Answered before any GUI platform is initialised, so they work over ssh / in CI with no display.
    for (int i = 1; i < argc; ++i) {
        const QByteArray a(argv[i]);
        if (a == "--version") { QTextStream(stdout) << "fotoz " << FOTOZ_VERSION << "\n"; return 0; }
        if (a == "--help" || a == "-h")
            { QTextStream(stdout) << "Usage: fotoz [--version] [FOLDER...]\nLocal, offline photo library. Folders given here are added to the library.\n"; return 0; }
    }
#ifdef FOTOZ_DESKTOP
    QCoreApplication::setOrganizationName(QStringLiteral("fotoz"));
    QCoreApplication::setApplicationName(QStringLiteral("fotoz"));           // ~/.local/share/fotoz (Flatpak: ~/.var/app/<id>/data/fotoz)
#else
    QCoreApplication::setOrganizationName(QStringLiteral("fotoz.mbaliga"));
    QCoreApplication::setApplicationName(QStringLiteral("fotoz.mbaliga"));  // = click package name: XDG dirs are per-package under confinement
#endif
    QCoreApplication::setApplicationVersion(QStringLiteral(FOTOZ_VERSION));
#ifndef FOTOZ_DESKTOP
    // Lomiri says how large things should be in GRID_UNIT_PX, where 8 is an ordinary screen. An app not made of its own
    // components has to take that up itself, before Qt starts, or it is drawn tiny.
    const double unit = qEnvironmentVariable("GRID_UNIT_PX").toDouble();
    if (unit > 8 && !qEnvironmentVariableIsSet("QT_SCALE_FACTOR")) qputenv("QT_SCALE_FACTOR", QByteArray::number(unit / 8.0, 'f', 3));
#endif
#ifdef Q_OS_MACOS
    // A photo that is only in iCloud Drive stays there: reading it fails instead of downloading it.
    setiopolicy_np(IOPOL_TYPE_VFS_MATERIALIZE_DATALESS_FILES, IOPOL_SCOPE_PROCESS, IOPOL_MATERIALIZE_DATALESS_FILES_OFF);
#endif
    QGuiApplication app(argc, argv);
#ifdef FOTOZ_DESKTOP
    QGuiApplication::setDesktopFileName(QStringLiteral("io.github.mbaliga.Fotoz"));   // matches the .desktop + AppStream id
#endif

    // `fotoz [folder ...]` adds the given folders ("Open with Fotoz" from a file manager). Unknown options are
    // ignored on purpose: Lomiri passes launcher options (e.g. --desktop_file_hint) that are not ours.
    QCommandLineParser cli;
    cli.parse(app.arguments());
    const QByteArray style = qgetenv("FOTOZ_QC2_STYLE");
    // The plain style on every system: Fotoz draws its own controls (qml/Theme.qml) and looks the same everywhere.
#if QT_VERSION >= QT_VERSION_CHECK(6, 0, 0)
    QQuickStyle::setStyle(style.isEmpty() ? QStringLiteral("Basic") : QString::fromLocal8Bit(style));
#else
    QQuickStyle::setStyle(style.isEmpty() ? QStringLiteral("Default") : QString::fromLocal8Bit(style));
#endif
    for (const char *weight : {"regular", "medium"})
        QFontDatabase::addApplicationFont(QStringLiteral(":/fonts/hyle_grotesk_%1.ttf").arg(QLatin1String(weight)));
    QGuiApplication::setFont(QFont(QStringLiteral("Hyle Grotesk Classic")));
    QGuiApplication::setWindowIcon(QIcon(QStringLiteral(":/assets/icon-256.png")));

    fotoz::LibraryController library;
#ifdef FOTOZ_DESKTOP
    library.setDesktop(true);
#endif
    library.start(findCore(), QString::fromLocal8Bit(qgetenv("FOTOZ_DB")));

    for (const QString &arg : cli.positionalArguments())
        if (QFileInfo(arg).isDir()) library.addFolder(arg);

    QQmlApplicationEngine engine;
    // The engine owns the provider and stops it before the library above it goes away.
    auto *pictures = new fotoz::PhotoImageProvider(library.core(), QStandardPaths::writableLocation(QStandardPaths::CacheLocation) + QStringLiteral("/tiles"));
    engine.addImageProvider(QStringLiteral("photo"), pictures);
    library.setTileKeeper([pictures](const QString &path, const QString &revision, const QImage &frame) { return pictures->reader().keepTile(path, revision, frame); });
    std::thread([reader = pictures->reader()] { reader.prune(400LL * 1024 * 1024); }).detach();
    fotoz::SystemActions system(library.desktop());
    engine.rootContext()->setContextProperty(QStringLiteral("System"), &system);
    engine.rootContext()->setContextProperty(QStringLiteral("Library"), &library);
    engine.rootContext()->setContextProperty(QStringLiteral("AppVersion"), QStringLiteral(FOTOZ_VERSION));
    engine.load(QUrl(QStringLiteral("qrc:/qml/Main.qml")));
    if (engine.rootObjects().isEmpty()) return 1;
    return app.exec();
}
