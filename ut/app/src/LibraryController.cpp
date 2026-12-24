// SPDX-License-Identifier: Apache-2.0
#include "LibraryController.h"
#include <QDateTime>
#include <QDir>
#include <QDirIterator>
#include <QFileInfo>
#include <QJsonDocument>
#include <QLocale>
#include <QPointer>
#include <QSettings>
#include <QStandardPaths>
#include <QUrl>
#include <thread>

namespace fotoz {

class LibraryController::Worker {
public:
    std::thread thread;
    void join() { if (thread.joinable()) thread.join(); }
    ~Worker() { join(); }
};

namespace {
struct SyncOut { int status = 0; QByteArray json; int calls = 0; };
void syncCallback(int status, const char *message, void *user)
{
    auto *out = static_cast<SyncOut *>(user);
    out->status = status;
    out->json = message ? QByteArray(message) : QByteArray();   // copy: valid only during the call
    out->calls++;
}
} // namespace

LibraryController::LibraryController(QObject *parent) : QObject(parent)
{
    QSettings s;
    m_sources = s.value(QStringLiteral("sources")).toStringList();
    m_showVideos = s.value(QStringLiteral("showVideos"), true).toBool();
    m_watchDelay.setSingleShot(true);
    m_watchDelay.setInterval(3000);
    connect(&m_watchDelay, &QTimer::timeout, this, &LibraryController::onWatchTimer);
    connect(&m_watcher, &QFileSystemWatcher::directoryChanged, this, &LibraryController::onDirChanged);
    m_fill.setInterval(10);
    connect(&m_fill, &QTimer::timeout, this, &LibraryController::fillMore);
    connect(&m_assets, &AssetModel::countChanged, this, [this] { if (m_assets.canFetchMore({}) && !m_fill.isActive()) m_fill.start(); });
    // The first scan of a big library takes a while; what it has found so far is worth seeing.
    m_peek.setInterval(1500);
    connect(&m_peek, &QTimer::timeout, this, [this] { if (m_syncing && m_assets.rowCount() < 2000) { refreshFolders(); m_assets.refresh(); } });
}

// The rest of the album arrives in the background, a page at a time, so the scrubber covers the whole library.
void LibraryController::fillMore()
{
    if (!m_assets.canFetchMore({})) { m_fill.stop(); return; }
    m_assets.fetchMore({});
}

int LibraryController::qtMajor() const { return QT_VERSION_MAJOR; }

void LibraryController::setDesktop(bool on)
{
    m_desktop = on;
    if (on) m_watching = QSettings().value(QStringLiteral("watching"), true).toBool();
}

void LibraryController::setWatching(bool on)
{
    if (on == m_watching) return;
    m_watching = on;
    QSettings().setValue(QStringLiteral("watching"), on);
    if (on) rebuildWatches();
    else { m_watchDelay.stop(); m_dirtyDirs.clear(); if (!m_watcher.directories().isEmpty()) m_watcher.removePaths(m_watcher.directories()); emit watchedFoldersChanged(); }
    emit watchingChanged();
}

// One inotify watch per directory under every source the user added. Same walk rules as the core's
// LocalDirSource (dotfiles and symlinks skipped), capped so a huge tree cannot exhaust the user's
// inotify watch budget; past the cap the library simply is not watched below that point and "Rescan all"
// still works. Read-only: watching never touches a file.
void LibraryController::rebuildWatches()
{
    if (!m_watching) return;
    constexpr int kMaxWatches = 2048;
    if (!m_watcher.directories().isEmpty()) m_watcher.removePaths(m_watcher.directories());
    QStringList dirs;
    bool capped = false;
    for (const QString &src : m_sources) {
        if (!QFileInfo(src).isDir()) continue;
        dirs << src;
        QDirIterator it(src, QDir::Dirs | QDir::NoDotAndDotDot, QDirIterator::Subdirectories);   // hidden dirs excluded by default; symlinks not followed
        while (it.hasNext()) {
            it.next();
            if (it.fileInfo().isSymLink()) continue;
            if (dirs.size() >= kMaxWatches) { capped = true; break; }
            dirs << it.filePath();
        }
        if (capped) break;
    }
    if (!dirs.isEmpty()) m_watcher.addPaths(dirs);
    if (capped) setMessage(tr("Watching the first %1 folders only; use Rescan all for the rest.").arg(kMaxWatches));
    emit watchedFoldersChanged();
}

void LibraryController::onDirChanged(const QString &dir)
{
    if (!m_watching) return;
    m_dirtyDirs.insert(dir);
    m_watchDelay.start();   // restarts: a burst (copying 500 photos) collapses into one rescan
}

void LibraryController::onWatchTimer()
{
    if (!m_watching || !ready()) return;
    if (m_syncing) { m_watchDelay.start(); return; }
    QStringList hit;
    for (const QString &src : m_sources)
        for (const QString &d : m_dirtyDirs)
            if (d == src || d.startsWith(src + QLatin1Char('/'))) { hit << src; break; }
    m_dirtyDirs.clear();
    if (hit.isEmpty()) return;
    runSync(hit, true);
}

LibraryController::~LibraryController()
{
    waitForSync();
    delete m_worker;
    m_assets.clear();
    m_api.close(m_handle);
}

bool LibraryController::start(const QString &corePath, const QString &dbPath)
{
    if (!m_api.load(corePath)) {
        m_coreError = m_api.error();
        setMessage(tr("The Fotoz core library could not be loaded."));
        emit readyChanged();
        return false;
    }
    QString db = dbPath;
    if (db.isEmpty()) {
        const QString dir = QStandardPaths::writableLocation(QStandardPaths::AppDataLocation);
        QDir().mkpath(dir);   // the core refuses to create parent directories by design
        db = dir + QStringLiteral("/fotoz.db");
    }
    m_handle = m_api.open(db);
    if (!m_handle) {
        m_coreError = tr("Could not open the library database at %1").arg(db);
        setMessage(m_coreError);
        emit readyChanged();
        return false;
    }
    m_coreError.clear();
    emit readyChanged();
    refreshFolders();
    showTimeline();
    rebuildWatches();
    // Desktop: catch up on changes made while the app was closed (reads only folders the user added).
    if (m_desktop && m_watching && !m_sources.isEmpty()) QTimer::singleShot(0, this, [this] { if (!m_syncing) runSync(m_sources, true); });
    return true;
}

void LibraryController::setShowVideos(bool v)
{
    if (v == m_showVideos) return;
    m_showVideos = v;
    QSettings().setValue(QStringLiteral("showVideos"), v);
    emit showVideosChanged();
    refreshFolders();
    reloadCurrent();
    emit viewChanged();
}

QString LibraryController::defaultPicturesPath() const
{
    return QStandardPaths::writableLocation(QStandardPaths::PicturesLocation);
}

QString LibraryController::normalise(const QString &pathOrUrl) const
{
    QString p = pathOrUrl.trimmed();
    if (p.startsWith(QLatin1String("file://"))) p = QUrl(p).toLocalFile();
    if (p.startsWith(QLatin1String("~/"))) p = QDir::homePath() + p.mid(1);
    return p.isEmpty() ? p : QDir::cleanPath(QDir::fromNativeSeparators(p));
}

void LibraryController::addFolder(const QString &pathOrUrl)
{
    const QString p = normalise(pathOrUrl);
    if (p.isEmpty() || !ready()) return;
    if (!QDir(p).exists()) { setMessage(tr("Not a folder: %1").arg(p)); emit syncFinished(p, false, 0, false); return; }
    for (const QString &s : m_sources) {
        if (p.startsWith(s + QLatin1Char('/'))) { setMessage(tr("%1 is already in your library.").arg(QFileInfo(p).fileName())); return; }
    }
    if (m_syncing) { if (!m_waiting.contains(p)) m_waiting << p; return; }
    runSync({p});
}

void LibraryController::addUsualFolders()
{
    QStringList usual{defaultPicturesPath()};
    const QString videos = QStandardPaths::writableLocation(QStandardPaths::MoviesLocation);
    if (videos != usual.first() && !videos.startsWith(usual.first() + QLatin1Char('/'))) usual << videos;
    bool any = false;
    for (const QString &p : usual) {
        // Neither is made if it isn't there, and a home folder standing in for a missing one is not what was asked for.
        if (p.isEmpty() || QDir(p) == QDir::home() || !QDir(p).exists()) continue;
        addFolder(p);
        any = true;
    }
    if (!any) setMessage(tr("There is no Pictures folder here. Choose a folder instead."));
}

void LibraryController::removeFolder(const QString &path)
{
    if (!ready() || !m_sources.contains(path)) return;
    if (m_syncing) { setMessage(tr("Fotoz is still reading your folders. Try again in a moment.")); return; }
    m_api.ops(m_handle, QJsonObject{{QStringLiteral("op"), QStringLiteral("forget_folder")}, {QStringLiteral("path"), path}});
    m_sources.removeAll(path);
    saveSources();
    rebuildWatches();
    refreshFolders();
    clearSelection();
    m_assets.refresh();
}

void LibraryController::saveSources()
{
    QSettings().setValue(QStringLiteral("sources"), m_sources);
    emit sourcesChanged();
}

void LibraryController::rescanAll()
{
    if (!ready() || m_syncing || m_sources.isEmpty()) return;
    runSync(m_sources);
}

void LibraryController::runSync(const QStringList &paths, bool quiet)
{
    waitForSync();
    delete m_worker;
    m_worker = new Worker;
    m_syncing = true;
    m_quiet = quiet;
    m_movedDuringSync = false;
    emit syncingChanged();
    m_peek.start();
    setMessage({});
    const CoreApi *api = &m_api;
    void *handle = m_handle;
    QPointer<LibraryController> self(this);
    m_worker->thread = std::thread([api, handle, paths, self]() {
        for (const QString &path : paths) {
            SyncOut out;
            const int rc = api->syncStart(handle, QJsonObject{{QStringLiteral("kind"), QStringLiteral("LINUX_DIR")}, {QStringLiteral("path"), path}},
                                          &syncCallback, &out);
            const QString json = QString::fromUtf8(out.json);
            const int status = out.calls == 1 ? out.status : rc;
            if (!self) return;
            QMetaObject::invokeMethod(self.data(), "onSyncDone", Qt::QueuedConnection, Q_ARG(QString, path), Q_ARG(int, status), Q_ARG(QString, json));
        }
        if (self) QMetaObject::invokeMethod(self.data(), "onBatchDone", Qt::QueuedConnection);
    });
}

void LibraryController::waitForSync()
{
    if (m_worker) m_worker->join();
}

void LibraryController::onSyncDone(const QString &path, int status, const QString &json)
{
    const QJsonObject o = QJsonDocument::fromJson(json.toUtf8()).object();
    const bool ok = status == m_api.status().ok;
    const int seen = o.value(QStringLiteral("itemsSeen")).toInt();
    const bool full = o.value(QStringLiteral("fullyEnumerated")).toBool();
    if (ok) {
        if (!m_sources.contains(path)) {
            // A folder that contains ones already in the library replaces them, or every photo in them would show twice.
            const QStringList before = m_sources;
            for (const QString &s : before) {
                if (!s.startsWith(path + QLatin1Char('/'))) continue;
                m_api.ops(m_handle, QJsonObject{{QStringLiteral("op"), QStringLiteral("forget_folder")}, {QStringLiteral("path"), s}});
                m_sources.removeAll(s);
            }
            m_sources.append(path);
            saveSources();
        }
        if (!m_quiet)
            setMessage(full ? tr("%1 photos and videos in %2").arg(QLocale().toString(seen), QFileInfo(path).fileName())
                            : tr("%1 photos and videos in %2. Some folders inside it couldn't be read.").arg(QLocale().toString(seen), QFileInfo(path).fileName()));
    } else {
        setMessage(tr("Reading %1 failed. Is it still there?").arg(QFileInfo(path).fileName()));
    }
    refreshFolders();
    m_assets.refresh();
    rebuildWatches();
    emit syncFinished(path, ok, seen, full);
}

void LibraryController::onBatchDone()
{
    m_syncing = false;
    m_peek.stop();
    emit syncingChanged();
    if (!m_waiting.isEmpty()) {
        const QStringList next = m_waiting;
        m_waiting.clear();
        runSync(next);
    } else if (m_movedDuringSync && !m_sources.isEmpty()) {
        // A photo moved to or from the trash while its folder was being read may have been seen in both places.
        runSync(m_sources, true);
    }
}

void LibraryController::refreshFolders()
{
    if (!ready()) return;
    const QJsonObject r = m_api.folders(m_handle, m_showVideos);
    if (r.contains(QStringLiteral("error"))) { setMessage(r.value(QStringLiteral("error")).toString()); return; }
    m_folders.setFolders(r.value(QStringLiteral("folders")).toArray());
}

void LibraryController::reloadCurrent()
{
    if (!ready()) return;
    clearSelection();
    m_assets.reset(m_handle, m_album, m_folderKey, m_query, m_title, m_showVideos);
}

void LibraryController::show(const QString &album, const QString &folderKey, const QString &title)
{
    m_album = album; m_folderKey = folderKey; m_query.clear(); m_title = title;
    reloadCurrent();
    emit viewChanged();
}

void LibraryController::openFolder(const QString &folderKey, const QString &name)
{
    show(QStringLiteral("FOLDER"), folderKey, name);
}

void LibraryController::openAlbum(const QString &album, const QString &title)
{
    show(album, {}, title);
}

void LibraryController::showTimeline()
{
    show(QStringLiteral("EVERYDAY"), {}, tr("Photos"));
}

void LibraryController::search(const QString &text)
{
    if (text == m_query) return;
    m_query = text;
    reloadCurrent();
    emit viewChanged();
}

QString LibraryController::humanSize(qint64 bytes) const
{
    return QLocale().formattedDataSize(bytes);
}

QString LibraryController::humanDate(qint64 ms) const
{
    return ms <= 0 ? QString() : QLocale().toString(QDateTime::fromMSecsSinceEpoch(ms), QLocale::ShortFormat);
}

QString LibraryController::humanLength(qint64 ms) const
{
    if (ms <= 0) return {};
    const qint64 s = (ms + 500) / 1000;
    const QString tail = QStringLiteral("%1").arg(s % 60, 2, 10, QLatin1Char('0'));
    return s < 3600 ? QStringLiteral("%1:%2").arg(s / 60).arg(tail)
                    : QStringLiteral("%1:%2:%3").arg(s / 3600).arg(s / 60 % 60, 2, 10, QLatin1Char('0')).arg(tail);
}

// ---- what a person can do to photos --------------------------------------------------------------

QSet<qint64> LibraryController::run(const QString &op, const QVariantList &ids, bool value)
{
    QSet<qint64> done;
    if (!ready()) return done;
    QJsonArray list;
    for (const QVariant &id : ids) list.append(static_cast<double>(id.toLongLong()));
    const QJsonObject r = m_api.ops(m_handle, QJsonObject{{QStringLiteral("op"), op}, {QStringLiteral("assetIds"), list}, {QStringLiteral("value"), value}});
    if (r.contains(QStringLiteral("error"))) { setMessage(r.value(QStringLiteral("error")).toString()); return done; }
    const QJsonArray ok = r.value(QStringLiteral("done")).toArray(), failed = r.value(QStringLiteral("failed")).toArray();
    for (const QJsonValue &v : ok) done.insert(static_cast<qint64>(v.toDouble()));
    const QString why = failed.isEmpty() ? QString() : failed.first().toObject().value(QStringLiteral("reason")).toString();
    if (failed.size() < 2) setMessage(why.isEmpty() ? QString() : tr("Left as it was: %1").arg(why));
    else setMessage(tr("%1 were left as they were: %2").arg(QString::number(failed.size()), why));
    if (m_syncing) m_movedDuringSync = true;
    return done;
}

int LibraryController::trash(const QVariantList &ids)
{
    const QSet<qint64> done = run(QStringLiteral("trash"), ids);
    if (done.isEmpty()) return 0;
    m_lastTrashed.clear();
    for (qint64 id : done) m_lastTrashed.append(id);
    if (m_album != QLatin1String("TRASH")) m_assets.removeIds(done);
    clearSelection();
    refreshFolders();
    emit undoChanged();
    emit trashed(done.size());
    return done.size();
}

int LibraryController::undoTrash()
{
    const QVariantList ids = m_lastTrashed;
    m_lastTrashed.clear();
    emit undoChanged();
    return ids.isEmpty() ? 0 : restore(ids);
}

int LibraryController::restore(const QVariantList &ids)
{
    const QSet<qint64> done = run(QStringLiteral("restore"), ids);
    if (done.isEmpty()) return 0;
    clearSelection();
    if (m_album == QLatin1String("TRASH")) m_assets.removeIds(done);
    else m_assets.refresh();
    refreshFolders();
    return done.size();
}

int LibraryController::deleteForGood(const QVariantList &ids)
{
    const QSet<qint64> done = run(QStringLiteral("delete"), ids);
    m_assets.removeIds(done);
    clearSelection();
    return done.size();
}

int LibraryController::emptyTrash()
{
    const QSet<qint64> done = run(QStringLiteral("empty_trash"), {});
    m_assets.removeIds(done);
    clearSelection();
    if (!m_lastTrashed.isEmpty()) { m_lastTrashed.clear(); emit undoChanged(); }
    return done.size();
}

void LibraryController::setFavorite(const QVariantList &ids, bool on)
{
    // An unmarked photo stays in Favourites until the album is opened again: it is easier to undo a slip of the finger.
    m_assets.setFavorite(run(QStringLiteral("favorite"), ids, on), on);
}

int LibraryController::setArchived(const QVariantList &ids, bool on)
{
    const QSet<qint64> done = run(QStringLiteral("archive"), ids, on);
    if (done.isEmpty()) return 0;
    // Archived photos show only in Archived, so either way they leave the album on screen.
    m_assets.removeIds(done);
    clearSelection();
    refreshFolders();
    return done.size();
}

// ---- selection -------------------------------------------------------------------------------------

void LibraryController::toggleSelected(int row)
{
    const qint64 id = m_assets.idAt(row);
    if (!id) return;
    if (!m_selected.remove(id)) m_selected.insert(id);
    m_anchor = row;
    changeSelection();
}

void LibraryController::selectTo(int row)
{
    if (m_anchor < 0 || m_anchor >= m_assets.rowCount()) { toggleSelected(row); return; }
    for (int i = qMin(m_anchor, row); i <= qMax(m_anchor, row); ++i)
        if (const qint64 id = m_assets.idAt(i)) m_selected.insert(id);
    changeSelection();
}

void LibraryController::selectAll()
{
    m_assets.fetchAll();
    for (int i = 0; i < m_assets.rowCount(); ++i) m_selected.insert(m_assets.idAt(i));
    changeSelection();
}

void LibraryController::clearSelection()
{
    m_anchor = -1;
    if (m_selected.isEmpty()) return;
    m_selected.clear();
    changeSelection();
}

QVariantList LibraryController::selectedIds() const
{
    QVariantList out;
    for (int i = 0; i < m_assets.rowCount(); ++i)   // in the order they are seen
        if (m_selected.contains(m_assets.idAt(i))) out.append(m_assets.idAt(i));
    return out;
}

QStringList LibraryController::selectedPaths() const
{
    QStringList out;
    for (int i = 0; i < m_assets.rowCount(); ++i)
        if (m_selected.contains(m_assets.idAt(i))) out.append(m_assets.data(m_assets.index(i), AssetModel::PathRole).toString());
    return out;
}

bool LibraryController::keepVideoTile(const QString &tileAddress, const QVariant &image)
{
    // image://photo/tile/<revision>/<path>, as AssetModel wrote it
    const QStringList parts = tileAddress.section(QStringLiteral("image://photo/tile/"), 1).split(QLatin1Char('/'));
    const QImage frame = image.value<QImage>();
    if (!m_keepTile || parts.size() != 2 || frame.isNull()) return false;
    // Without a graphics card there is nothing to grab but an empty square: better no tile than a blank one for good.
    if (qAlpha(frame.pixel(frame.width() / 2, frame.height() / 2)) == 0) return false;
    return m_keepTile(QString::fromUtf8(QByteArray::fromBase64(parts.at(1).toLatin1(), QByteArray::Base64UrlEncoding)), parts.at(0), frame);
}

} // namespace fotoz
