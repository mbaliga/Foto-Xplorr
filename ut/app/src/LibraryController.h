// SPDX-License-Identifier: Apache-2.0
#pragma once
#include "CoreApi.h"
#include "Models.h"
#include <QFileSystemWatcher>
#include <QImage>
#include <QObject>
#include <QSet>
#include <QStringList>
#include <QTimer>
#include <functional>
#include <memory>

namespace fotoz {

// The one object QML talks to (context property "Library"). Owns the core handle, the folder list
// and the album on screen. A scan runs on a worker thread; everything else is GUI-thread.
class LibraryController : public QObject {
    Q_OBJECT
    Q_PROPERTY(bool ready READ ready NOTIFY readyChanged)
    Q_PROPERTY(QString coreError READ coreError NOTIFY readyChanged)
    Q_PROPERTY(bool syncing READ syncing NOTIFY syncingChanged)
    Q_PROPERTY(QString message READ message NOTIFY messageChanged)
    Q_PROPERTY(bool showVideos READ showVideos WRITE setShowVideos NOTIFY showVideosChanged)
    Q_PROPERTY(QStringList sources READ sources NOTIFY sourcesChanged)
    Q_PROPERTY(QString defaultPicturesPath READ defaultPicturesPath CONSTANT)
    Q_PROPERTY(QString coreLibraryPath READ coreLibraryPath NOTIFY readyChanged)
    Q_PROPERTY(bool desktop READ desktop CONSTANT)
    Q_PROPERTY(int qtMajor READ qtMajor CONSTANT)
    Q_PROPERTY(bool watching READ watching WRITE setWatching NOTIFY watchingChanged)
    Q_PROPERTY(int watchedFolders READ watchedFolders NOTIFY watchedFoldersChanged)
    Q_PROPERTY(FolderModel *folders READ folders CONSTANT)
    Q_PROPERTY(AssetModel *assets READ assets CONSTANT)
    Q_PROPERTY(TimelineModel *timeline READ timeline CONSTANT)
    // What is on screen: a SmartAlbum name, and for FOLDER the folder's key.
    Q_PROPERTY(QString album READ album NOTIFY viewChanged)
    Q_PROPERTY(QString folderKey READ folderKey NOTIFY viewChanged)
    Q_PROPERTY(QString query READ query NOTIFY viewChanged)
    // Bumped on every change, for bindings that ask isSelected().
    Q_PROPERTY(int selectionRevision READ selectionRevision NOTIFY selectionChanged)
    Q_PROPERTY(int selectionCount READ selectionCount NOTIFY selectionChanged)
    Q_PROPERTY(bool canUndoTrash READ canUndoTrash NOTIFY undoChanged)
public:
    explicit LibraryController(QObject *parent = nullptr);
    ~LibraryController() override;

    // Loads the core and opens the database. [dbPath] empty -> XDG app data dir.
    bool start(const QString &corePath, const QString &dbPath = {});

    // Desktop mode (Linux, Windows and Mac builds, FOTOZ_DESKTOP): on-demand folder picker, watching defaults on and
    // the library re-checks its folders at launch. Phone (click) builds leave it off: a scan is always an explicit tap.
    void setDesktop(bool on);
    bool desktop() const { return m_desktop; }
    int qtMajor() const;
    bool watching() const { return m_watching; }
    void setWatching(bool on);
    int watchedFolders() const { return m_watcher.directories().size(); }
    // Test hook: how long a burst of changes is collected before one rescan (ms).
    void setWatchDelayMs(int ms) { m_watchDelay.setInterval(ms); }

    bool ready() const { return m_handle != nullptr; }
    QString coreError() const { return m_coreError; }
    bool syncing() const { return m_syncing; }
    QString message() const { return m_message; }
    bool showVideos() const { return m_showVideos; }
    void setShowVideos(bool v);
    QStringList sources() const { return m_sources; }
    QString defaultPicturesPath() const;
    QString coreLibraryPath() const { return m_api.path(); }
    const CoreApi *core() const { return &m_api; }
    FolderModel *folders() { return &m_folders; }
    AssetModel *assets() { return &m_assets; }
    TimelineModel *timeline() { return &m_timeline; }
    QString album() const { return m_album; }
    QString folderKey() const { return m_folderKey; }
    QString query() const { return m_query; }
    int selectionRevision() const { return m_selectionRevision; }
    int selectionCount() const { return m_selected.size(); }
    bool canUndoTrash() const { return !m_lastTrashed.isEmpty(); }

    // async; emits syncFinished. A folder already covered by the library is not added twice, and one that covers
    // folders already there takes their place.
    Q_INVOKABLE void addFolder(const QString &pathOrUrl);
    // The usual places, for a first run: Pictures, and Videos when there is one.
    Q_INVOKABLE void addUsualFolders();
    // Stops showing a folder. Nothing on disk changes.
    Q_INVOKABLE void removeFolder(const QString &path);
    Q_INVOKABLE void rescanAll();
    Q_INVOKABLE void refreshFolders();
    Q_INVOKABLE void openFolder(const QString &folderKey, const QString &name);
    Q_INVOKABLE void openAlbum(const QString &album, const QString &title);
    Q_INVOKABLE void showTimeline();
    Q_INVOKABLE void search(const QString &text);
    Q_INVOKABLE QString humanSize(qint64 bytes) const;
    Q_INVOKABLE QString humanDate(qint64 ms) const;
    Q_INVOKABLE QString humanLength(qint64 ms) const;

    // Each returns how many photos it did; the ones it could not do are in message().
    Q_INVOKABLE int trash(const QVariantList &ids);
    Q_INVOKABLE int undoTrash();
    Q_INVOKABLE int restore(const QVariantList &ids);
    Q_INVOKABLE int deleteForGood(const QVariantList &ids);   // only ever photos that are in the trash
    Q_INVOKABLE int emptyTrash();
    Q_INVOKABLE void setFavorite(const QVariantList &ids, bool on);
    Q_INVOKABLE int setArchived(const QVariantList &ids, bool on);

    Q_INVOKABLE bool isSelected(qint64 id) const { return m_selected.contains(id); }
    Q_INVOKABLE void toggleSelected(int row);
    Q_INVOKABLE void selectTo(int row);   // everything from the last toggled photo to this one
    Q_INVOKABLE void selectAll();
    Q_INVOKABLE void clearSelection();
    Q_INVOKABLE QVariantList selectedIds() const;
    Q_INVOKABLE QStringList selectedPaths() const;

    // The first good frame of a video becomes its tile (VideoFrame.qml grabs it, [keep] stores it).
    void setTileKeeper(std::function<bool(const QString &path, const QString &revision, const QImage &)> keep) { m_keepTile = std::move(keep); }
    Q_INVOKABLE bool keepVideoTile(const QString &tileAddress, const QVariant &image);

    // Test hook: block until the in-flight sync (if any) is done.
    void waitForSync();
signals:
    void readyChanged();
    void syncingChanged();
    void messageChanged();
    void showVideosChanged();
    void watchingChanged();
    void watchedFoldersChanged();
    void sourcesChanged();
    void viewChanged();
    void selectionChanged();
    void undoChanged();
    void trashed(int count);
    void syncFinished(const QString &path, bool ok, int itemsSeen, bool fullyEnumerated);
private slots:
    void onSyncDone(const QString &path, int status, const QString &json);
    void onBatchDone();
    void onDirChanged(const QString &dir);
    void onWatchTimer();
private:
    void runSync(const QStringList &paths, bool quiet = false);   // quiet: nobody asked, so only a failure is worth a word
    void setMessage(const QString &m) { if (m != m_message) { m_message = m; emit messageChanged(); } }
    void show(const QString &album, const QString &folderKey, const QString &title);
    void reloadCurrent();
    void fillMore();
    void rebuildWatches();
    void saveSources();
    QSet<qint64> run(const QString &op, const QVariantList &ids, bool value = true);
    void changeSelection() { ++m_selectionRevision; emit selectionChanged(); }
    QString normalise(const QString &pathOrUrl) const;

    CoreApi m_api;
    void *m_handle = nullptr;
    QString m_coreError, m_message;
    bool m_syncing = false, m_showVideos = true;
    QStringList m_sources, m_waiting;
    FolderModel m_folders;
    AssetModel m_assets{&m_api};
    TimelineModel m_timeline{&m_assets};
    QTimer m_fill, m_peek;
    // current view, so showVideos / sync completion can re-run it
    QString m_album = QStringLiteral("EVERYDAY"), m_folderKey, m_query, m_title;
    QSet<qint64> m_selected;
    int m_selectionRevision = 0, m_anchor = -1;
    QVariantList m_lastTrashed;
    bool m_movedDuringSync = false, m_quiet = false;
    std::function<bool(const QString &, const QString &, const QImage &)> m_keepTile;
    bool m_desktop = false, m_watching = false;
    QFileSystemWatcher m_watcher;
    QTimer m_watchDelay;
    QSet<QString> m_dirtyDirs;
    class Worker;
    Worker *m_worker = nullptr;
};

} // namespace fotoz
