// SPDX-License-Identifier: Apache-2.0
// Glue tests against the fake core + a real offscreen load of the QML shell.
#include "harness.h"
#include <QRandomGenerator>
#include <QSignalSpy>
#include <QTemporaryDir>
#include <QGuiApplication>
#include <QtTest>

using namespace fotoz;

class TstShell : public QObject {
    Q_OBJECT
    QTemporaryDir m_tmp;
private slots:
    void initTestCase() {
        QStandardPaths::setTestModeEnabled(true);
        QCoreApplication::setOrganizationName("fotoz-test");
        QCoreApplication::setApplicationName("fotoz-test");
        QSettings().clear();
    }

    void missingCoreIsAnErrorNotACrash() {
        LibraryController lib;
        QVERIFY(!lib.start("/nonexistent/libfotozcore.so", m_tmp.filePath("a.db")));
        QVERIFY(!lib.ready());
        QVERIFY(!lib.coreError().isEmpty());
    }

    void dbOpenFailureIsReported() {
        LibraryController lib;
        QVERIFY(!lib.start(FAKECORE_PATH, "/bad/x.db"));
        QVERIFY(lib.coreError().contains("/bad/x.db"));
    }

    void foldersAndNameFallback() {
        LibraryController lib;
        QVERIFY(lib.start(FAKECORE_PATH, m_tmp.filePath("b.db")));
        QCOMPARE(lib.folders()->rowCount(), 2);
        QCOMPARE(lib.folders()->data(lib.folders()->index(0), FolderModel::NameRole).toString(), QString("Pictures"));
        // empty name from the core falls back to the key's path part, never a blank row
        QCOMPARE(lib.folders()->data(lib.folders()->index(1), FolderModel::NameRole).toString(), QString("path:pictures/trip"));
        lib.setShowVideos(false);
        QCOMPARE(lib.folders()->rowCount(), 1);
        lib.setShowVideos(true);
    }

    void pagingFetchesMoreAndStops() {
        LibraryController lib;
        QVERIFY(lib.start(FAKECORE_PATH, m_tmp.filePath("c.db")));
        AssetModel *a = lib.assets();
        QCOMPARE(a->rowCount(), 2);                       // first page only
        QVERIFY(a->canFetchMore({}));
        a->fetchMore({});
        QCOMPARE(a->rowCount(), 4);
        a->fetchMore({});
        QCOMPARE(a->rowCount(), 5);
        QVERIFY(!a->canFetchMore({}));                    // no nextCursor -> done
        QCOMPARE(a->data(a->index(2), AssetModel::IsVideoRole).toBool(), true);
        QCOMPARE(a->data(a->index(0), AssetModel::UriRole).toString(), QString("file:///nonexistent/alpha.jpg"));
    }

    void searchThatFiltersAfterPagingStillFindsLaterPages() {
        LibraryController lib;
        QVERIFY(lib.start(FAKECORE_PATH, m_tmp.filePath("d.db")));
        lib.search("epsilon");                             // first two pages have no match
        QCOMPARE(lib.assets()->rowCount(), 1);
        QCOMPARE(lib.assets()->data(lib.assets()->index(0), AssetModel::NameRole).toString(), QString("epsilon.jpg"));
        lib.search("");
        QCOMPARE(lib.assets()->rowCount(), 2);
    }

    void backendErrorSurfacesOnTheModel() {
        LibraryController lib;
        QVERIFY(lib.start(FAKECORE_PATH, m_tmp.filePath("e.db")));
        lib.assets()->reset(reinterpret_cast<void *>(1), "NOPE", {}, {}, "x", true);   // handle unused by fake for album check? it needs non-null
        QCOMPARE(lib.assets()->error(), QString("unknown album"));
        lib.assets()->clear();
    }

    void syncRunsOffThreadAndRecordsSource() {
        LibraryController lib;
        QVERIFY(lib.start(FAKECORE_PATH, m_tmp.filePath("f.db")));
        QSignalSpy done(&lib, &LibraryController::syncFinished);
        lib.addFolder(m_tmp.path());
        QVERIFY(lib.syncing());
        QTRY_COMPARE_WITH_TIMEOUT(done.count(), 1, 5000);
        QCOMPARE(done.at(0).at(1).toBool(), true);
        QCOMPARE(done.at(0).at(2).toInt(), 3);
        QTRY_VERIFY(!lib.syncing());
        QVERIFY(lib.sources().contains(m_tmp.path()));
        QVERIFY(lib.message().contains("3 photos"));
    }

    void syncFailureIsReportedAndSourceNotRemembered() {
        QSettings().clear();                               // or the folder below would be inside one that is there already
        LibraryController lib;
        QVERIFY(lib.start(FAKECORE_PATH, m_tmp.filePath("g.db")));
        const QString bad = m_tmp.filePath("missing");
        QDir().mkpath(bad);                                // exists locally, but the fake core says unreadable ("/missing")
        QSignalSpy done(&lib, &LibraryController::syncFinished);
        lib.addFolder(bad);
        QTRY_COMPARE_WITH_TIMEOUT(done.count(), 1, 5000);
        QCOMPARE(done.at(0).at(1).toBool(), false);
        QVERIFY(!lib.sources().contains(bad));
        QVERIFY(lib.message().contains("failed"));
    }

    void addFolderRejectsNonFolder() {
        LibraryController lib;
        QVERIFY(lib.start(FAKECORE_PATH, m_tmp.filePath("h.db")));
        QSignalSpy done(&lib, &LibraryController::syncFinished);
        lib.addFolder("/definitely/not/here");
        QCOMPARE(done.count(), 1);
        QVERIFY(!lib.syncing());
    }

    // ---- the grid's lines ----

    // What the grid should look like, worked out the slow and obvious way.
    static QStringList expectedLines(AssetModel *a, int columns) {
        QStringList out;
        QString month;
        int inLine = 0;
        for (int i = 0; i < a->rowCount(); ++i) {
            const QString m = QLocale().toString(QDateTime::fromMSecsSinceEpoch(a->dateAt(i)).date(), "MMMM yyyy");
            if (m != month) { out << m; month = m; inLine = columns; }
            if (inLine == columns) { out << QString(); inLine = 0; }
            out.last() += QString::number(a->idAt(i)) + ' ';
            ++inLine;
        }
        return out;
    }
    static QStringList lines(TimelineModel *t) {
        QStringList out;
        for (int i = 0; i < t->rowCount(); ++i) {
            const auto idx = t->index(i);
            QString line = idx.data(TimelineModel::HeadingRole).toString();
            for (const QVariant &tile : idx.data(TimelineModel::TilesRole).toList()) line += tile.toMap().value("id").toString() + ' ';
            out << line;
        }
        return out;
    }

    void timelineStaysRightThroughEveryChange() {
        LibraryController lib;
        QVERIFY(lib.start(FAKECORE_PATH, m_tmp.filePath("t.db")));
        lib.timeline()->setColumns(5);
        lib.openAlbum("SCREENSHOTS", "Screenshots");
        // Replay the signals a view gets, to prove they describe the change and not just that the end result is right.
        QStringList mirror = lines(lib.timeline());
        TimelineModel *t = lib.timeline();
        const auto at = [t](int i) { return lines(t).value(i); };
        connect(t, &QAbstractItemModel::rowsInserted, this, [&](const QModelIndex &, int f, int l) { for (int i = f; i <= l; ++i) mirror.insert(i, at(i)); });
        connect(t, &QAbstractItemModel::rowsRemoved, this, [&](const QModelIndex &, int f, int l) { for (int i = l; i >= f; --i) mirror.removeAt(i); });
        connect(t, &QAbstractItemModel::modelReset, this, [&] { mirror = lines(t); });
        connect(t, &QAbstractItemModel::dataChanged, this, [&](const QModelIndex &a, const QModelIndex &b) { for (int i = a.row(); i <= b.row(); ++i) mirror[i] = at(i); });
        QCOMPARE(mirror, expectedLines(lib.assets(), 5));
        QRandomGenerator random(11);
        for (int round = 0; round < 40; ++round) {
            switch (random.bounded(4)) {
            case 0: lib.assets()->fetchMore({}); break;
            case 1: t->setColumns(2 + random.bounded(8)); break;
            default: {
                QVariantList ids;
                const int from = random.bounded(lib.assets()->rowCount()), n = 1 + random.bounded(60), gap = 1 + random.bounded(3);
                for (int i = from; i < qMin(from + n, lib.assets()->rowCount()); i += gap) ids << lib.assets()->idAt(i);
                if (random.bounded(2)) lib.trash(ids);
                else { lib.trash(ids); QCOMPARE(lib.undoTrash(), static_cast<int>(ids.size())); }
            }
            }
            QCOMPARE(lines(t), expectedLines(lib.assets(), t->columns()));
            QCOMPARE(mirror, lines(t));
        }
        t->disconnect(this);
        lib.assets()->fetchAll();
        QSet<qint64> seen;
        for (int i = 0; i < lib.assets()->rowCount(); ++i) seen.insert(lib.assets()->idAt(i));
        QCOMPARE(static_cast<int>(seen.size()), lib.assets()->rowCount());   // no photo twice, however the cursor moved
    }

    void scrubberAndKeysAgreeWithTheLines() {
        LibraryController lib;
        QVERIFY(lib.start(FAKECORE_PATH, m_tmp.filePath("u.db")));
        TimelineModel *t = lib.timeline();
        t->setColumns(5);
        lib.openAlbum("SCREENSHOTS", "Screenshots");
        lib.assets()->fetchAll();
        QCOMPARE(t->lineAt(0), 0);
        QCOMPARE(t->monthAt(t->lineAt(0)), QString("November 2023"));
        const int middle = t->lineAt(0.5);
        QVERIFY(qAbs(t->fractionOf(middle) - 0.5) < 0.05);
        for (int asset : {0, 36, 37, 500, 999}) {
            const int line = t->lineOf(asset);
            bool found = false;
            for (const QVariant &tile : t->index(line).data(TimelineModel::TilesRole).toList()) found |= tile.toMap().value("row").toInt() == asset;
            QVERIFY(found);
        }
        QCOMPARE(t->step(-1, 1, 0), 0);
        QCOMPARE(t->step(0, -1, 0), 0);
        QCOMPARE(t->step(3, 0, 1), 8);
        QCOMPARE(t->step(34, 0, 1), 36);   // the month's last line has two photos
        QCOMPARE(t->step(35, 0, 1), 37);   // over a heading, into the next month
        QCOMPARE(t->step(999, 0, 1), 999);
        QCOMPARE(t->step(37, 0, -1), 35);
    }

    // ---- what a person does to photos ----

    void trashUndoRestoreAndDelete() {
        LibraryController lib;
        QVERIFY(lib.start(FAKECORE_PATH, m_tmp.filePath("v.db")));
        lib.assets()->fetchAll();
        QSignalSpy told(&lib, &LibraryController::trashed);
        QCOMPARE(lib.trash({1, 3, 5}), 2);                 // 5 can't be, and says why
        QCOMPARE(told.at(0).at(0).toInt(), 2);
        QVERIFY(lib.message().contains("no longer there"));
        QCOMPARE(lib.assets()->rowCount(), 3);
        QVERIFY(lib.canUndoTrash());
        QCOMPARE(lib.undoTrash(), 2);
        QVERIFY(!lib.canUndoTrash());
        QCOMPARE(lib.assets()->rowCount(), 5);
        QCOMPARE(static_cast<int>(lib.assets()->idAt(0)), 1);                // back in its place, not at the end

        lib.trash({1, 2});
        lib.openAlbum("TRASH", "Trash");
        QCOMPARE(lib.assets()->rowCount(), 2);
        QVERIFY(!lib.assets()->get(0).value("setAside").toBool());
        QCOMPARE(lib.restore({1}), 1);
        QCOMPARE(lib.assets()->rowCount(), 1);
        QCOMPARE(lib.emptyTrash(), 1);
        QCOMPARE(lib.assets()->rowCount(), 0);
        QVERIFY(!lib.canUndoTrash());                      // nothing left to undo
    }

    void heartsStayPutUntilTheAlbumIsOpenedAgain() {
        LibraryController lib;
        QVERIFY(lib.start(FAKECORE_PATH, m_tmp.filePath("w.db")));
        lib.setFavorite({1, 2}, true);
        QVERIFY(lib.assets()->get(0).value("favorite").toBool());
        lib.openAlbum("FAVORITES", "Favourites");
        QCOMPARE(lib.assets()->rowCount(), 2);
        lib.setFavorite({1}, false);
        QCOMPARE(lib.assets()->rowCount(), 2);
        lib.openAlbum("FAVORITES", "Favourites");
        QCOMPARE(lib.assets()->rowCount(), 1);
    }

    void selection() {
        LibraryController lib;
        QVERIFY(lib.start(FAKECORE_PATH, m_tmp.filePath("x.db")));
        lib.assets()->fetchAll();
        lib.toggleSelected(1);
        lib.selectTo(3);
        QCOMPARE(lib.selectedIds(), (QVariantList{2, 3, 4}));
        QCOMPARE(lib.selectedPaths().first(), QString("/nonexistent/beta.png"));
        lib.toggleSelected(2);
        QCOMPARE(lib.selectionCount(), 2);
        lib.selectAll();
        QCOMPARE(lib.selectionCount(), 5);
        lib.openAlbum("FAVORITES", "Favourites");          // a new album starts with nothing picked
        QCOMPARE(lib.selectionCount(), 0);
    }

    void foldersInsideTheLibraryAreNotAddedTwice() {
        LibraryController lib;
        QVERIFY(lib.start(FAKECORE_PATH, m_tmp.filePath("y.db")));
        for (const QString &s : lib.sources()) lib.removeFolder(s);
        const QString outer = m_tmp.filePath("Pics"), inner = outer + "/Trip";
        QVERIFY(QDir().mkpath(inner));
        QSignalSpy done(&lib, &LibraryController::syncFinished);
        lib.addFolder(inner);
        QTRY_VERIFY(done.count() == 1 && !lib.syncing());
        lib.addFolder(outer);                              // takes the inner one's place
        QTRY_VERIFY(done.count() == 2 && !lib.syncing());
        QCOMPARE(lib.sources(), QStringList{outer});
        lib.addFolder(inner);
        QCOMPARE(done.count(), 2);
        QVERIFY(lib.message().contains("already in your library"));
        lib.removeFolder(outer);
        QVERIFY(lib.sources().isEmpty());
    }

    void readableWords() {
        LibraryController lib;
        QCOMPARE(lib.humanLength(0), QString());
        QCOMPARE(lib.humanLength(65000), QString("1:05"));
        QCOMPARE(lib.humanLength(3725000), QString("1:02:05"));
    }

    // ---- the QML itself ----

    void firstRunOffersOneThing() {
        QSettings().clear();
        LibraryController lib;
        QVERIFY(lib.start(FAKECORE_PATH, m_tmp.filePath("i.db")));
        lib.openAlbum("TRASH", "Trash");                   // the fake library always has photos; its trash is empty
        Shell shell(lib, m_tmp.filePath("tiles"));
        QVERIFY2(shell.win, qPrintable(shell.warnings.join("\n")));
        QVERIFY(shell.shows("addPicturesButton"));
        QVERIFY(!shell.shows("grid"));
        QVERIFY2(shell.warnings.isEmpty(), qPrintable(shell.warnings.join("\n")));
    }

    void narrowShellNavigates() {
        QSettings().setValue("sources", QStringList{"/nonexistent"});
        LibraryController lib;
        QVERIFY(lib.start(FAKECORE_PATH, m_tmp.filePath("j.db")));
        Shell shell(lib, m_tmp.filePath("tiles"));
        QVERIFY2(shell.win, qPrintable(shell.warnings.join("\n")));
        QCOMPARE(shell.win->width(), 420);
        QTRY_COMPARE(lib.assets()->rowCount(), 5);         // the rest arrives by itself
        QTRY_VERIFY(shell.item("grid")->property("count").toInt() >= 4);   // two months, two headings
        QVERIFY(!shell.shows("rail"));
        QVERIFY(shell.click("menuButton"));
        QTRY_VERIFY(shell.shows("place_TRASH"));
        QVERIFY(shell.click("place_FAVORITES"));
        QTRY_COMPARE(lib.album(), QString("FAVORITES"));
        QTRY_VERIFY(shell.shows("nothingHere"));
        QTRY_VERIFY(!shell.shows("place_TRASH"));          // the room closes behind the choice
        QVERIFY(shell.click("menuButton"));
        QTRY_VERIFY(shell.shows("settingsButton"));
        QVERIFY(shell.click("settingsButton"));
        QTRY_VERIFY(shell.shows("settingsPage"));
        QVERIFY(shell.shows("rescanButton"));
        QVERIFY(!shell.shows("addFolderButton"));          // no folder dialog on the phone
        QVERIFY(shell.click("closeSettings"));
        QTRY_VERIFY(!shell.shows("settingsPage"));
        QVERIFY2(shell.warnings.isEmpty(), qPrintable(shell.warnings.join("\n")));
        QSettings().clear();
    }

    void trashFromTheViewerAndUndoFromTheToast() {
        QSettings().setValue("sources", QStringList{"/nonexistent"});
        LibraryController lib;
        QVERIFY(lib.start(FAKECORE_PATH, m_tmp.filePath("k.db")));
        Shell shell(lib, m_tmp.filePath("tiles"));
        QTRY_COMPARE(lib.assets()->rowCount(), 5);
        QVERIFY(QMetaObject::invokeMethod(shell.win, "openViewer", Q_ARG(QVariant, 1)));
        QTRY_VERIFY(shell.shows("viewer"));
        // Whatever is done is done to the photo on screen: the one opened, and the one turned to.
        QObject *page = shell.item("viewerPage");
        QCOMPARE(page->property("photo").toMap().value("name").toString(), QString("beta.png"));
        QVERIFY(shell.click("favouriteButton"));
        QTRY_VERIFY(lib.assets()->get(1).value("favorite").toBool());
        QTest::keyClick(shell.win, Qt::Key_Right);
        QTRY_COMPARE(shell.item("viewer")->property("currentIndex").toInt(), 2);
        QCOMPARE(page->property("photo").toMap().value("name").toString(), QString("gamma.mp4"));
        QTest::keyClick(shell.win, Qt::Key_Left);
        QTRY_COMPARE(shell.item("viewer")->property("currentIndex").toInt(), 1);
        QVERIFY(shell.click("trashButton"));
        QTRY_COMPARE(lib.assets()->rowCount(), 4);
        QCOMPARE(lib.assets()->indexOf(2), -1);            // beta.png and no other
        QTRY_COMPARE(page->property("photo").toMap().value("name").toString(), lib.assets()->get(shell.item("viewer")->property("currentIndex").toInt()).value("name").toString());
        QVERIFY(shell.shows("viewer"));                    // on to the next photo
        QTRY_VERIFY(shell.shows("undoButton"));
        QVERIFY(shell.click("undoButton"));
        QTRY_COMPARE(lib.assets()->rowCount(), 5);
        QVERIFY(shell.click("closeViewer"));
        QTRY_VERIFY(!shell.shows("viewer"));
        QVERIFY2(shell.warnings.isEmpty(), qPrintable(shell.warnings.join("\n")));
        QSettings().clear();
    }

    // One line on screen for each line there is, when a long album gives way to a short one.
    void aShorterAlbumLeavesNothingBehind() {
        QSettings().setValue("sources", QStringList{"/nonexistent"});
        LibraryController lib;
        QVERIFY(lib.start(FAKECORE_PATH, m_tmp.filePath("m.db")));
        lib.setFavorite({1, 4}, true);
        Shell shell(lib, m_tmp.filePath("tiles"));
        const auto lines = [&shell] {
            int n = 0;
            for (const QQuickItem *i : shell.item("grid")->property("contentItem").value<QQuickItem *>()->childItems())
                if (i->isVisible() && i->property("month").isValid()) ++n;
            return n;
        };
        lib.openAlbum("SCREENSHOTS", "Screenshots");
        QTRY_COMPARE(lib.assets()->rowCount(), 1000);
        QTRY_VERIFY(lines() > 6);
        QVERIFY(QMetaObject::invokeMethod(shell.win, "openViewer", Q_ARG(QVariant, 1)));
        QTRY_VERIFY(shell.shows("viewer"));
        QVERIFY(QMetaObject::invokeMethod(shell.win, "closeViewer"));
        QTRY_VERIFY(shell.shows("grid"));
        lib.openAlbum("FAVORITES", "Favourites");
        QTRY_COMPARE(lib.assets()->rowCount(), 2);
        QTRY_COMPARE(lines(), 4);                          // two months with one photo each
        // The same with changes the grid has not drawn yet when the next album comes.
        lib.openAlbum("SCREENSHOTS", "Screenshots");
        QTRY_VERIFY(lines() > 6);
        QVERIFY(QMetaObject::invokeMethod(shell.win, "openViewer", Q_ARG(QVariant, 1)));
        QTRY_VERIFY(shell.shows("viewer"));
        QVERIFY(QMetaObject::invokeMethod(shell.win, "closeViewer"));
        lib.trash({1001, 1004});
        lib.openAlbum("FAVORITES", "Favourites");
        QTRY_COMPARE(lines(), 4);
        QTest::qWait(200);
        QCOMPARE(lines(), 4);
        // Trash and Undo within one album: no two lines in one place.
        lib.openAlbum("SCREENSHOTS", "Screenshots");
        QTRY_VERIFY(lines() > 6);
        const auto apart = [&shell] {
            QSet<int> places;
            for (const QQuickItem *i : shell.item("grid")->property("contentItem").value<QQuickItem *>()->childItems()) {
                if (!i->isVisible() || !i->property("month").isValid()) continue;
                if (places.contains(qRound(i->y()))) return false;
                places.insert(qRound(i->y()));
            }
            return true;
        };
        for (int round = 0; round < 3; ++round) {
            QCOMPARE(lib.trash({1001 + round, 1004, 1040}), 3);
            QTest::qWait(150);
            QVERIFY(apart());
            QCOMPARE(lib.undoTrash(), 3);
            QTest::qWait(150);
            QVERIFY(apart());
        }
        QVERIFY2(shell.warnings.isEmpty(), qPrintable(shell.warnings.join("\n")));
        QSettings().clear();
    }

    void deletingForGoodAsksFirst() {
        QSettings().setValue("sources", QStringList{"/nonexistent"});
        LibraryController lib;
        QVERIFY(lib.start(FAKECORE_PATH, m_tmp.filePath("l.db")));
        lib.trash({1, 2});
        lib.openAlbum("TRASH", "Trash");
        Shell shell(lib, m_tmp.filePath("tiles"));
        QVERIFY(shell.click("emptyTrash"));
        QTRY_VERIFY(shell.shows("confirm"));
        QVERIFY(shell.click("confirmNo"));
        QTRY_VERIFY(!shell.shows("confirm"));
        QCOMPARE(lib.assets()->rowCount(), 2);
        QVERIFY(shell.click("emptyTrash"));
        QTRY_VERIFY(shell.shows("confirmYes"));
        QVERIFY(shell.click("confirmYes"));
        QTRY_COMPARE(lib.assets()->rowCount(), 0);
        QVERIFY2(shell.warnings.isEmpty(), qPrintable(shell.warnings.join("\n")));
        QSettings().clear();
    }
};

int main(int argc, char **argv)
{
    qputenv("QT_QPA_PLATFORM", "offscreen");
    qputenv("QT_QUICK_BACKEND", "software");   // no GL in CI/containers
    QGuiApplication app(argc, argv);
    TstShell t;
    return QTest::qExec(&t, argc, argv);
}
#include "tst_shell.moc"
