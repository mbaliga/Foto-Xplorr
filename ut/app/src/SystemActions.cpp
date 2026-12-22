// SPDX-License-Identifier: Apache-2.0
#include "SystemActions.h"
#include "PhotoImageProvider.h"
#include <QClipboard>
#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QGuiApplication>
#include <QImageReader>
#include <QMimeData>
#include <QProcess>
#include <QUrl>
#if defined(FOTOZ_DBUS)
#include <QDBusConnection>
#include <QDBusMessage>
#include <QDBusUnixFileDescriptor>
#include <fcntl.h>
#include <unistd.h>
#endif

namespace fotoz {

#if defined(Q_OS_MACOS)
bool macShare(const QStringList &paths);   // MacShare.mm
#endif

bool SystemActions::isHere(const QString &path) const { return isOnThisComputer(path); }

QStringList SystemActions::existing(const QStringList &paths)
{
    QStringList out;
    for (const QString &p : paths)
        if (QFileInfo(p).isAbsolute() && QFileInfo(p).isFile()) out << p;
    return out;
}

#if defined(FOTOZ_DBUS)
// The desktop portal: the system's own "open with" chooser, and the only way out of the Flatpak sandbox. The file goes
// over as an open descriptor, never as a path the other side would have to be allowed to read.
static bool portal(const char *method, const QString &path, const QVariantMap &options)
{
    const int fd = ::open(QFile::encodeName(path).constData(), O_RDONLY | O_CLOEXEC);
    if (fd < 0) return false;
    QDBusMessage call = QDBusMessage::createMethodCall(QStringLiteral("org.freedesktop.portal.Desktop"), QStringLiteral("/org/freedesktop/portal/desktop"),
                                                       QStringLiteral("org.freedesktop.portal.OpenURI"), QLatin1String(method));
    call << QString() << QVariant::fromValue(QDBusUnixFileDescriptor(fd)) << options;
    ::close(fd);   // the message holds its own copy
    return QDBusConnection::sessionBus().call(call, QDBus::Block, 5000).type() == QDBusMessage::ReplyMessage;
}
#endif

bool SystemActions::openWith(const QString &path)
{
    if (!m_desktop || existing({path}).isEmpty()) return false;
#if defined(Q_OS_WIN)
    return QProcess::startDetached(QStringLiteral("rundll32.exe"), {QStringLiteral("shell32.dll,OpenAs_RunDLL"), QDir::toNativeSeparators(path)});
#elif defined(Q_OS_MACOS)
    return QProcess::startDetached(QStringLiteral("/usr/bin/open"), {path});
#else
#if defined(FOTOZ_DBUS)
    if (portal("OpenFile", path, {{QStringLiteral("ask"), true}})) return true;
#endif
    return QProcess::startDetached(QStringLiteral("xdg-open"), {path});
#endif
}

bool SystemActions::showInFolder(const QString &path)
{
    if (!m_desktop || existing({path}).isEmpty()) return false;
#if defined(Q_OS_WIN)
    QProcess explorer;
    explorer.setProgram(QStringLiteral("explorer.exe"));
    // Explorer reads its own command line and wants exactly this quoting.
    explorer.setNativeArguments(QStringLiteral("/select,\"%1\"").arg(QDir::toNativeSeparators(path)));
    return explorer.startDetached();
#elif defined(Q_OS_MACOS)
    return QProcess::startDetached(QStringLiteral("/usr/bin/open"), {QStringLiteral("-R"), path});
#else
#if defined(FOTOZ_DBUS)
    if (portal("OpenDirectory", path, {})) return true;
#endif
    return QProcess::startDetached(QStringLiteral("xdg-open"), {QFileInfo(path).path()});
#endif
}

bool SystemActions::copy(const QStringList &paths)
{
    const QStringList files = existing(paths);
    if (files.isEmpty()) return false;
    auto *data = new QMimeData;
    QList<QUrl> urls;
    for (const QString &f : files) urls << QUrl::fromLocalFile(f);
    data->setUrls(urls);
    if (files.size() == 1) {
        QImageReader reader(files.first());
        reader.setAutoTransform(true);
        const QSize size = reader.size();
        // Bounded: a clipboard manager would keep every byte of it.
        if (size.isValid() && qMax(size.width(), size.height()) > 4096) reader.setScaledSize(size.scaled(4096, 4096, Qt::KeepAspectRatio));
        const QImage image = reader.read();
        if (!image.isNull()) data->setImageData(image);
    }
    QGuiApplication::clipboard()->setMimeData(data);
    return true;
}

bool SystemActions::canShareSheet() const
{
#if defined(Q_OS_MACOS)
    return m_desktop;
#else
    return false;
#endif
}

bool SystemActions::share(const QStringList &paths)
{
#if defined(Q_OS_MACOS)
    const QStringList files = existing(paths);
    return !files.isEmpty() && macShare(files);
#else
    Q_UNUSED(paths)
    return false;
#endif
}

} // namespace fotoz
