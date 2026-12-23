// SPDX-License-Identifier: Apache-2.0
// End to end against the REAL core (Kotlin/Native libfotozcore.so, or the JVM one through ut/jvmcore): real files on disk -> real
// sync -> real Room/SQLite -> real query pages -> the Qt models -> the QML shell.
// Built only when FOTOZ_CORE_LIB is set. Runs on a desktop host (no UT device involved).
#include "harness.h"
#include <QDirIterator>
#include <QSet>
#include <QGuiApplication>
#include <QBuffer>
#include <QDataStream>
#include <QImage>
#include <QImageWriter>
#include <QSignalSpy>
#include <QTemporaryDir>

using namespace fotoz;

class TstRealCore : public QObject {
    Q_OBJECT
    QTemporaryDir m_tmp;
    QString m_photos;
private slots:
    void initTestCase() {
        QStandardPaths::setTestModeEnabled(true);
        QCoreApplication::setOrganizationName("fotoz-realtest");
        QCoreApplication::setApplicationName("fotoz-realtest");
        QSettings().clear();
        m_photos = m_tmp.filePath("Pictures");
        QVERIFY(QDir().mkpath(m_photos + "/Trip"));
        QVERIFY(QDir().mkpath(m_photos + "/.hidden"));
        QImage img(64, 48, QImage::Format_RGB32);
        img.fill(Qt::darkMagenta);
        QVERIFY(img.save(m_photos + "/alpha.png"));
        QVERIFY(img.save(m_photos + "/Trip/beta.jpg"));
        QVERIFY(img.save(m_photos + "/.hidden/skip.png"));
        QFile f(m_photos + "/Trip/clip.mp4"); QVERIFY(f.open(QIODevice::WriteOnly)); f.write("not really a video"); f.close();
        QFile n(m_photos + "/readme.txt"); QVERIFY(n.open(QIODevice::WriteOnly)); n.write("x"); n.close();
    }

    void endToEnd() {
        LibraryController lib;
        QVERIFY2(lib.start(REALCORE_PATH, m_tmp.filePath("fotoz.db")), qPrintable(lib.coreError()));
        QCOMPARE(lib.folders()->rowCount(), 0);                          // nothing is read until asked
        QSignalSpy done(&lib, &LibraryController::syncFinished);
        lib.addFolder(m_photos);
        QTRY_COMPARE_WITH_TIMEOUT(done.count(), 1, 60000);
        QVERIFY2(done.at(0).at(1).toBool(), qPrintable(lib.message()));
        QCOMPARE(done.at(0).at(2).toInt(), 3);                           // alpha.png, beta.jpg, clip.mp4
        QCOMPARE(done.at(0).at(3).toBool(), true);
        QTRY_VERIFY(!lib.syncing());
        QCOMPARE(lib.folders()->rowCount(), 2);                          // Pictures, Pictures/Trip

        lib.showTimeline();
        QCOMPARE(lib.assets()->rowCount(), 3);
        QStringList names;
        for (int i = 0; i < 3; ++i) names << lib.assets()->data(lib.assets()->index(i), AssetModel::NameRole).toString();
        names.sort();
        QCOMPARE(names, (QStringList{"alpha.png", "beta.jpg", "clip.mp4"}));

        // the content URI the QML Image will use really decodes
        for (int i = 0; i < 3; ++i) {
            const auto idx = lib.assets()->index(i);
            if (lib.assets()->data(idx, AssetModel::IsVideoRole).toBool()) continue;
            QImage decoded(QUrl(lib.assets()->data(idx, AssetModel::UriRole).toString()).toLocalFile());
            QCOMPARE(decoded.size(), QSize(64, 48));
        }

        lib.search("beta");
        QCOMPARE(lib.assets()->rowCount(), 1);
        lib.search("");
        lib.setShowVideos(false);
        QCOMPARE(lib.assets()->rowCount(), 2);
        lib.setShowVideos(true);

        // delete + rescan: swept
        QVERIFY(QFile::remove(m_photos + "/alpha.png"));
        QSignalSpy again(&lib, &LibraryController::syncFinished);
        lib.rescanAll();
        QTRY_COMPARE_WITH_TIMEOUT(again.count(), 1, 60000);
        QCOMPARE(lib.assets()->rowCount(), 2);
    }

    void reopenKeepsTheLibrary() {
        LibraryController lib;
        QVERIFY(lib.start(REALCORE_PATH, m_tmp.filePath("fotoz.db")));
        QCOMPARE(lib.assets()->rowCount(), 2);                           // persisted in fotoz.db
        QCOMPARE(lib.folders()->rowCount(), 1);                          // Pictures lost its only top-level photo
    }

    void unreadableRootFails() {
        LibraryController lib;
        QVERIFY(lib.start(REALCORE_PATH, m_tmp.filePath("fotoz2.db")));
        QSignalSpy done(&lib, &LibraryController::syncFinished);
        const QString locked = m_tmp.filePath("locked");
        QVERIFY(QDir().mkpath(locked));
        QFile::setPermissions(locked, QFileDevice::Permissions());       // no access
        lib.addFolder(locked);
        QTRY_COMPARE_WITH_TIMEOUT(done.count(), 1, 20000);
        const bool readable = QDir(locked).isReadable();                 // root, and Windows, ignore the mode
        QCOMPARE(done.at(0).at(1).toBool(), readable);
        QFile::setPermissions(locked, QFileDevice::ReadOwner | QFileDevice::WriteOwner | QFileDevice::ExeOwner);
    }

    // Trash, restore and delete on real files, and what each leaves on the disk.
    void trashMovesAndRestoresTheFile() {
        LibraryController lib;
        QVERIFY(lib.start(REALCORE_PATH, m_tmp.filePath("fotoz.db")));
        const QString beta = m_photos + "/Trip/beta.jpg";
        QFile f(beta);
        QVERIFY(f.open(QIODevice::ReadOnly));
        const QByteArray before = f.readAll();
        f.close();
        int row = -1;
        for (int i = 0; i < lib.assets()->rowCount(); ++i) if (lib.assets()->get(i).value("name") == "beta.jpg") row = i;
        QVERIFY(row >= 0);
        const qlonglong id = lib.assets()->idAt(row);
        lib.setFavorite({id}, true);
        QCOMPARE(lib.trash({id}), 1);
        QVERIFY(!QFile::exists(beta));
        QVERIFY(QFile::exists(m_photos + "/.fotoz-trash/files/beta.jpg"));
        lib.openAlbum("TRASH", "Trash");
        QCOMPARE(lib.assets()->rowCount(), 1);
        QVERIFY(!lib.assets()->get(0).value("setAside").toBool());
        QCOMPARE(lib.undoTrash(), 1);
        QVERIFY(f.open(QIODevice::ReadOnly));
        QCOMPARE(f.readAll(), before);
        f.close();
        lib.openAlbum("FAVORITES", "Favourites");
        QCOMPARE(lib.assets()->rowCount(), 1);                           // the heart came back with it
        QCOMPARE(lib.deleteForGood({id}), 0);                            // not in the trash: refused
        QVERIFY(QFile::exists(beta));
        lib.setFavorite({id}, false);
    }

    void tilesAreSquareUprightAndKept() {
        const QString tiles = m_tmp.filePath("tiles-test");
        CoreApi api;
        QVERIFY(api.load(REALCORE_PATH));
        PhotoReader reader(&api, tiles);
        // Left half red, right half blue, saved with "turn me a quarter clockwise": upright, red is on top.
        QImage img(600, 300, QImage::Format_RGB32);
        img.fill(Qt::blue);
        for (int y = 0; y < 300; ++y) for (int x = 0; x < 300; ++x) img.setPixel(x, y, qRgb(255, 0, 0));
        const QString path = m_tmp.filePath("turned.jpg");
        {
            QImageWriter writer(path, "jpg");                            // keeps the file open as long as it lives
            writer.setTransformation(QImageIOHandler::TransformationRotate90);
            QVERIFY(writer.write(img));
        }
        const QImage whole = reader.read(path, 2000);
        QCOMPARE(whole.size(), QSize(300, 600));
        QVERIFY(qRed(whole.pixel(150, 100)) > 200 && qBlue(whole.pixel(150, 500)) > 200);
        QCOMPARE(reader.read(path, 200).size(), QSize(100, 200));
        const QImage tile = reader.tile(path, "r1", 320);
        QCOMPARE(tile.size(), QSize(320, 320));
        QVERIFY(qRed(tile.pixel(160, 40)) > 200 && qBlue(tile.pixel(160, 280)) > 200);
        QVERIFY(QFile::remove(path));
        QCOMPARE(reader.tile(path, "r1", 160).size(), QSize(160, 160));  // from the disk now
        QVERIFY(reader.tile(path, "r2", 160).isNull());                  // a changed file is a different tile
        reader.prune(0);
        QVERIFY(reader.tile(path, "r1", 160).isNull());
    }

    void rawPhotosShowTheJpegInside() {
        // A little-endian TIFF whose IFD0 points at a JPEG and says it is on its side: the shape of most RAW files.
        QImage img(400, 200, QImage::Format_RGB32);
        img.fill(Qt::green);
        QByteArray jpeg;
        QBuffer b(&jpeg);
        b.open(QIODevice::WriteOnly);
        QVERIFY(img.save(&b, "JPG", 90));
        QByteArray raw;
        QDataStream out(&raw, QIODevice::WriteOnly);
        out.setByteOrder(QDataStream::LittleEndian);
        out.writeRawData("II", 2);
        out << quint16(42) << quint32(8) << quint16(3);
        out << quint16(0x0112) << quint16(3) << quint32(1) << quint32(6);
        out << quint16(0x0201) << quint16(4) << quint32(1) << quint32(64);
        out << quint16(0x0202) << quint16(4) << quint32(1) << quint32(jpeg.size());
        out << quint32(0);
        raw = raw.leftJustified(64, '\0') + jpeg;
        const QString path = m_tmp.filePath("photo.nef");
        QFile f(path);
        QVERIFY(f.open(QIODevice::WriteOnly));
        f.write(raw);
        f.close();
        CoreApi api;
        QVERIFY(api.load(REALCORE_PATH));
        const QImage shown = PhotoReader(&api, m_tmp.filePath("tiles-raw")).read(path, 2000);
        QCOMPARE(shown.size(), QSize(200, 400));
    }

    void qmlGridShowsRealItems() {
        LibraryController lib;
        QVERIFY(lib.start(REALCORE_PATH, m_tmp.filePath("fotoz.db")));
        Shell shell(lib, m_tmp.filePath("tiles"));
        QVERIFY2(shell.win, qPrintable(shell.warnings.join("\n")));
        QTRY_VERIFY(shell.shows("grid"));
        QTRY_COMPARE(lib.assets()->rowCount(), 2);
        QTest::qWait(300);                                               // let the tiles arrive
        QVERIFY2(shell.warnings.isEmpty(), qPrintable(shell.warnings.join("\n")));
    }

    // Desktop: a file copied into a watched folder shows up without any tap (inotify via QFileSystemWatcher),
    // a new sub-folder is picked up and then watched itself, and a burst collapses into one rescan.
    void watcherRescansOnChange() {
        QTemporaryDir t2;
        const QString pics = t2.filePath("Pics");
        QVERIFY(QDir().mkpath(pics + "/a"));
        QImage img(32, 32, QImage::Format_RGB32); img.fill(Qt::darkCyan);
        QVERIFY(img.save(pics + "/one.png"));
        QSettings().clear();                                             // earlier tests persisted sources
        LibraryController lib;
        lib.setDesktop(true);
        QVERIFY(lib.watching());                                         // desktop default: on
        lib.setWatchDelayMs(150);
        QVERIFY(lib.start(REALCORE_PATH, t2.filePath("w.db")));
        QSignalSpy done(&lib, &LibraryController::syncFinished);
        lib.addFolder(pics);
        QTRY_COMPARE_WITH_TIMEOUT(done.count(), 1, 60000);
        QTRY_VERIFY(!lib.syncing());
        QCOMPARE(lib.assets()->rowCount(), 1);
        QVERIFY(!lib.message().isEmpty());                               // a folder someone added says how many it has
        QCOMPARE(lib.watchedFolders(), 2);                               // Pics, Pics/a
        QVERIFY(img.save(pics + "/a/two.png"));
        QVERIFY(img.save(pics + "/a/three.png"));
        QTRY_COMPARE_WITH_TIMEOUT(done.count(), 2, 30000);               // one rescan for the burst
        QTRY_VERIFY(!lib.syncing());
        QCOMPARE(lib.message(), QString());                              // nobody asked for this one, so nothing is said
        lib.showTimeline();
        QCOMPARE(lib.assets()->rowCount(), 3);
        QVERIFY(QDir().mkpath(pics + "/b"));                             // new folder: noticed, then watched
        QTRY_COMPARE_WITH_TIMEOUT(done.count(), 3, 30000);
        QTRY_COMPARE(lib.watchedFolders(), 3);
        QTRY_VERIFY(!lib.syncing());
        QVERIFY(QFile::remove(pics + "/one.png"));                       // deletion sweeps through the same path
        QTRY_COMPARE_WITH_TIMEOUT(done.count(), 4, 30000);
        QTRY_VERIFY(!lib.syncing());
        lib.showTimeline();
        QCOMPARE(lib.assets()->rowCount(), 2);
        lib.setWatching(false);                                          // off means off: no inotify watches left
        QCOMPARE(lib.watchedFolders(), 0);
        QVERIFY(img.save(pics + "/four.png"));
        QTest::qWait(600);
        QCOMPARE(done.count(), 4);
        QSettings().clear();
    }

    // Phone mode never watches (a scan is always an explicit tap).
    void phoneModeDoesNotWatch() {
        QTemporaryDir t3;
        QVERIFY(QDir().mkpath(t3.filePath("P")));
        QSettings().clear();
        LibraryController lib;
        QVERIFY(!lib.watching());
        QVERIFY(lib.start(REALCORE_PATH, t3.filePath("p.db")));
        QSignalSpy done(&lib, &LibraryController::syncFinished);
        lib.addFolder(t3.filePath("P"));
        QTRY_COMPARE_WITH_TIMEOUT(done.count(), 1, 60000);
        QCOMPARE(lib.watchedFolders(), 0);
    }

    // The desktop UI: words down the left, folder picker present, the keyboard goes everywhere, zero QML warnings.
    void qmlDesktopMode() {
        QSettings().clear();
        QSettings().setValue("sources", QStringList{m_photos});
        LibraryController lib;
        lib.setDesktop(true);
        QVERIFY(lib.start(REALCORE_PATH, m_tmp.filePath("fotoz.db")));
        QTRY_VERIFY_WITH_TIMEOUT(!lib.syncing(), 30000);
        QTest::qWait(50);
        QTRY_VERIFY_WITH_TIMEOUT(!lib.syncing(), 30000);
        Shell shell(lib, m_tmp.filePath("tiles"));
        QVERIFY2(shell.win, qPrintable(shell.warnings.join("\n")));
        QCOMPARE(shell.win->width(), 1180);
        QVERIFY(shell.shows("rail"));
        auto *picker = shell.win->findChild<QObject *>("pickerLoader");
        QVERIFY(picker);
        QCOMPARE(picker->property("status").toInt(), 1);                 // Loader.Ready: this Qt has a folder dialog
        QTRY_VERIFY(lib.assets()->rowCount() >= 2);
        shell.win->requestActivate();

        // Grid to viewer to grid with keys alone.
        QTest::keyClick(shell.win, Qt::Key_Right);
        QTest::keyClick(shell.win, Qt::Key_Return);
        QTRY_VERIFY(shell.shows("viewer"));
        QQuickItem *viewer = shell.item("viewer");
        QTRY_COMPARE(viewer->property("currentIndex").toInt(), 0);
        QTest::keyClick(shell.win, Qt::Key_Right);
        QTRY_COMPARE(viewer->property("currentIndex").toInt(), 1);
        QTest::keyClick(shell.win, Qt::Key_Left);
        QTRY_COMPARE(viewer->property("currentIndex").toInt(), 0);
        QTest::keyClick(shell.win, Qt::Key_I);
        QTRY_VERIFY(shell.shows("details"));
        QTest::keyClick(shell.win, Qt::Key_Escape);
        QTRY_VERIFY(!shell.shows("viewer"));

        // Search from the keyboard, and out again.
        const int all = lib.assets()->rowCount();
        QTest::keySequence(shell.win, QKeySequence::Find);
        QTRY_VERIFY(shell.item("searchField")->hasActiveFocus());
        for (const char c : {'b', 'e', 't', 'a'}) QTest::keyClick(shell.win, c);
        QTRY_COMPARE(lib.assets()->rowCount(), 1);
        QTest::keyClick(shell.win, Qt::Key_Escape);
        QTRY_COMPARE(lib.assets()->rowCount(), all);

        // Delete on a photo, then Undo.
        QTest::keyClick(shell.win, Qt::Key_Home);
        QTest::keyClick(shell.win, Qt::Key_Delete);
        QTRY_COMPARE(lib.assets()->rowCount(), all - 1);
        QTest::keySequence(shell.win, QKeySequence::Undo);
        QTRY_COMPARE(lib.assets()->rowCount(), all);

        QVERIFY(shell.click("settingsButton"));
        QTRY_VERIFY(shell.shows("watchCheck"));
        QVERIFY(shell.shows("addFolderButton"));
        QTest::keyClick(shell.win, Qt::Key_Escape);
        QTRY_VERIFY(!shell.shows("settingsPage"));
        QVERIFY2(shell.warnings.isEmpty(), qPrintable(shell.warnings.join("\n")));
        QSettings().clear();
    }

    // Needs a window system with graphics (FOTOZ_ONSCREEN) and a video of a few colourful seconds (FOTOZ_VIDEO).
    void aVideoPlaysAndGetsATile() {
        const QString clip = qEnvironmentVariable("FOTOZ_VIDEO");
        if (qEnvironmentVariableIsEmpty("FOTOZ_ONSCREEN") || clip.isEmpty()) QSKIP("FOTOZ_ONSCREEN and FOTOZ_VIDEO not set");
        QSettings().clear();
        const QString folder = m_tmp.filePath("films");
        QVERIFY(QDir().mkpath(folder) && QFile::copy(clip, folder + "/a clip.mp4"));
        LibraryController lib;
        QVERIFY(lib.start(REALCORE_PATH, m_tmp.filePath("films.db")));
        Shell shell(lib, m_tmp.filePath("tiles-films"));
        QSignalSpy done(&lib, &LibraryController::syncFinished);
        lib.addFolder(folder);
        QTRY_VERIFY_WITH_TIMEOUT(done.count() == 1 && !lib.syncing(), 30000);
        const auto colours = [](const QImage &i) {
            QSet<QRgb> seen;
            for (int x = i.width() / 4; x < i.width() * 3 / 4; x += 7) seen.insert(i.pixel(x, i.height() / 2) & 0xf0f0f0);
            return static_cast<int>(seen.size());
        };
        const auto tile = [&] {
            QDirIterator it(m_tmp.filePath("tiles-films"), {"*.jpg"}, QDir::Files, QDirIterator::Subdirectories);
            return it.hasNext() ? QImage(it.next()) : QImage();
        };
        QTRY_VERIFY_WITH_TIMEOUT(!tile().isNull(), 20000);
        QVERIFY(colours(tile()) > 3);
        QVERIFY(QMetaObject::invokeMethod(shell.win, "openViewer", Q_ARG(QVariant, 0)));
        const auto position = [&]() -> int {
            QQuickItem *pages = shell.item("viewer");
            QQuickItem *page = pages ? pages->property("currentItem").value<QQuickItem *>() : nullptr;
            QObject *player = page ? page->property("player").value<QObject *>() : nullptr;
            return player ? player->property("position").toInt() : -1;
        };
        QTRY_VERIFY_WITH_TIMEOUT(position() > 700, 20000);
        QVERIFY(colours(shell.win->grabWindow()) > 3);
        QSettings().clear();
    }

    // Pictures of the real app on real photos, for a person to look at. Off unless FOTOZ_SHOTS names a folder of photos
    // and FOTOZ_SHOTS_OUT a place to put them.
    void pictures() {
        const QString from = qEnvironmentVariable("FOTOZ_SHOTS"), out = qEnvironmentVariable("FOTOZ_SHOTS_OUT");
        if (from.isEmpty()) QSKIP("FOTOZ_SHOTS not set");
        QSettings().clear();
        LibraryController lib;
        lib.setDesktop(qEnvironmentVariable("FOTOZ_SHOTS_PHONE").isEmpty());
        QVERIFY(lib.start(REALCORE_PATH, m_tmp.filePath("shots.db")));
        Shell shell(lib, m_tmp.filePath("tiles-shots"));
        const auto shot = [&](const char *name) { QTest::qWait(700); QVERIFY(shell.win->grabWindow().save(out + "/" + name + ".png")); };
        shot("1-welcome");
        QSignalSpy done(&lib, &LibraryController::syncFinished);
        lib.addFolder(from);
        QTRY_VERIFY_WITH_TIMEOUT(done.count() == 1 && !lib.syncing(), 60000);
        QTest::qWait(5000);
        shot("2-grid");
        lib.setFavorite({lib.assets()->idAt(1), lib.assets()->idAt(4)}, true);
        lib.toggleSelected(2); lib.toggleSelected(3);
        shot("3-selecting");
        lib.clearSelection();
        QVERIFY(QMetaObject::invokeMethod(shell.win, "openViewer", Q_ARG(QVariant, 1)));
        shot("4-viewer");
        QMetaObject::invokeMethod(shell.win, "closeViewer");
        lib.trash({lib.assets()->idAt(0), lib.assets()->idAt(3)});
        lib.openAlbum("TRASH", "Trash");
        shot("5-trash");
        lib.openAlbum("VIDEOS", "Videos");
        QVERIFY(QMetaObject::invokeMethod(shell.win, "openViewer", Q_ARG(QVariant, 0)));
        QTest::qWait(1500);
        shot("7-video");
        QMetaObject::invokeMethod(shell.win, "closeViewer");
        lib.showTimeline();
        if (!lib.desktop()) { shell.click("menuButton"); shot("6-room"); return; }
        shell.click("settingsButton");
        shot("6-settings");
    }
};

int main(int argc, char **argv)
{
    if (qEnvironmentVariableIsEmpty("FOTOZ_ONSCREEN")) {
        qputenv("QT_QPA_PLATFORM", "offscreen");
        qputenv("QT_QUICK_BACKEND", "software");
    }
    QGuiApplication app(argc, argv);
    TstRealCore t;
    return QTest::qExec(&t, argc, argv);
}
#include "tst_realcore.moc"
