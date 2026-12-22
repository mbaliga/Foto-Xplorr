// SPDX-License-Identifier: Apache-2.0
#pragma once
#include "CoreApi.h"
#include <QAbstractListModel>
#include <QJsonArray>
#include <QSet>
#include <QVariantMap>
#include <QVector>

namespace fotoz {

class FolderModel : public QAbstractListModel {
    Q_OBJECT
    Q_PROPERTY(int count READ rowCount NOTIFY countChanged)
public:
    enum Roles { FolderKeyRole = Qt::UserRole + 1, NameRole, ItemCountRole, NewestMsRole };
    explicit FolderModel(QObject *parent = nullptr) : QAbstractListModel(parent) {}
    int rowCount(const QModelIndex &p = {}) const override { return p.isValid() ? 0 : m_rows.size(); }
    QVariant data(const QModelIndex &i, int role) const override;
    QHash<int, QByteArray> roleNames() const override;
    void setFolders(const QJsonArray &folders);
signals:
    void countChanged();
private:
    struct Row {
        QString key, name; int count; qint64 newest;
        bool operator==(const Row &o) const { return key == o.key && name == o.name && count == o.count && newest == o.newest; }
    };
    QVector<Row> m_rows;
};

// A paged window onto one album, in the core's order (fotoz_query_page). All fetches happen on the GUI
// thread: they are local SQLite reads of <= pageSize rows. Scanning (the slow part) never runs here.
class AssetModel : public QAbstractListModel {
    Q_OBJECT
    Q_PROPERTY(int count READ rowCount NOTIFY countChanged)
    Q_PROPERTY(QString title READ title NOTIFY titleChanged)
    Q_PROPERTY(QString error READ error NOTIFY errorChanged)
public:
    enum Roles {
        AssetIdRole = Qt::UserRole + 1, NameRole, UriRole, MimeRole, IsVideoRole, SizeBytesRole, DateTakenMsRole, FolderNameRole,
        PathRole, TileRole, ViewRole, FavoriteRole, ArchivedRole, TrashedRole, DurationMsRole, WidthRole, HeightRole,
        SetAsideRole   // in the Trash, but its file could not be moved and is still in its folder
    };
    explicit AssetModel(const CoreApi *api, QObject *parent = nullptr) : QAbstractListModel(parent), m_api(api) {}
    int rowCount(const QModelIndex &p = {}) const override { return p.isValid() ? 0 : m_rows.size(); }
    QVariant data(const QModelIndex &i, int role) const override;
    QHash<int, QByteArray> roleNames() const override;
    bool canFetchMore(const QModelIndex &p) const override { return !p.isValid() && m_handle && m_more; }
    void fetchMore(const QModelIndex &p) override;

    // album: a SmartAlbum wire name ("EVERYDAY", "FOLDER", ...); query: the app's search language.
    void reset(void *handle, const QString &album, const QString &folderKey, const QString &query, const QString &title, bool showVideos);
    // Reads the same view again and applies only what changed, so a rescan moves neither the grid nor an open photo.
    void refresh();
    void clear();
    QString title() const { return m_title; }
    QString error() const { return m_error; }
    // Test hook / non-GUI use: pull pages until exhausted or [limit] rows.
    void fetchAll(int limit = 100000);

    // Every role of one row by name; {} when out of range.
    Q_INVOKABLE QVariantMap get(int row) const;
    Q_INVOKABLE int indexOf(qint64 assetId) const;
    void removeIds(const QSet<qint64> &ids);
    void setFavorite(const QSet<qint64> &ids, bool on);
    qint64 idAt(int row) const { return row >= 0 && row < m_rows.size() ? m_rows.at(row).id : 0; }
    qint64 dateAt(int row) const { return m_rows.at(row).date; }
signals:
    void countChanged();
    void titleChanged();
    void errorChanged();
private:
    struct Row {
        qint64 id; QString name, path, uri, mime, folder; bool video, favorite, archived, trashed;
        qint64 size, date, revision, duration; int width, height;
        bool operator==(const Row &o) const
        {
            return id == o.id && revision == o.revision && path == o.path && name == o.name && date == o.date && favorite == o.favorite &&
                archived == o.archived && trashed == o.trashed && width == o.width && height == o.height && duration == o.duration;
        }
    };
    struct Page { QVector<Row> rows; QString cursor, error; };
    Page readPage(const QString &cursor, int size) const;
    static QString picture(const char *kind, const Row &r);
    bool fetchPage();
    const CoreApi *m_api;
    void *m_handle = nullptr;
    QVector<Row> m_rows;
    QString m_album, m_folderKey, m_query, m_title, m_cursor, m_error;
    bool m_showVideos = true, m_more = false;
};

// The same photos laid out for the grid: a month heading, then rows of [columns] tiles, then the next month. One
// list row is one line of the screen, so the ListView creates and recycles whole lines and stays quick at any size.
class TimelineModel : public QAbstractListModel {
    Q_OBJECT
    Q_PROPERTY(int count READ rowCount NOTIFY countChanged)
    Q_PROPERTY(int columns READ columns WRITE setColumns NOTIFY columnsChanged)
public:
    enum Roles { HeadingRole = Qt::UserRole + 1, FirstRole, TilesRole };
    explicit TimelineModel(AssetModel *assets, QObject *parent = nullptr);
    int rowCount(const QModelIndex &p = {}) const override { return p.isValid() ? 0 : m_rows.size(); }
    QVariant data(const QModelIndex &i, int role) const override;
    QHash<int, QByteArray> roleNames() const override;
    int columns() const { return m_columns; }
    void setColumns(int n);

    // For the date scrubber: how far down the library a line is (0..1 by photos, not pixels), and back.
    Q_INVOKABLE int lineAt(qreal fraction) const;
    Q_INVOKABLE qreal fractionOf(int line) const;
    Q_INVOKABLE int lineOf(int assetRow) const;
    Q_INVOKABLE QString monthAt(int line) const;
    // The photo one step in a direction from [assetRow], keeping its column across lines and headings.
    Q_INVOKABLE int step(int assetRow, int dx, int dy) const;
signals:
    void countChanged();
    void columnsChanged();
private:
    struct Line {
        QString heading; int first, count;
        bool operator==(const Line &o) const { return heading == o.heading && first == o.first && count == o.count; }
    };
    void startOver();
    void rebuild(int fromAsset);
    AssetModel *m_assets;
    QVector<Line> m_rows;
    int m_columns = 3;
};

} // namespace fotoz
