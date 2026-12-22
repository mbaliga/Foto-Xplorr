// SPDX-License-Identifier: Apache-2.0
#include "Models.h"
#include <QDateTime>
#include <QJsonObject>
#include <QLocale>
#include <algorithm>

namespace fotoz {

QHash<int, QByteArray> FolderModel::roleNames() const
{
    return {{FolderKeyRole, "folderKey"}, {NameRole, "name"}, {ItemCountRole, "itemCount"}, {NewestMsRole, "newestMs"}};
}

QVariant FolderModel::data(const QModelIndex &i, int role) const
{
    if (!i.isValid() || i.row() < 0 || i.row() >= m_rows.size()) return {};
    const Row &r = m_rows.at(i.row());
    switch (role) {
    case FolderKeyRole: return r.key;
    case NameRole: return r.name;
    case ItemCountRole: return r.count;
    case NewestMsRole: return r.newest;
    }
    return {};
}

void FolderModel::setFolders(const QJsonArray &folders)
{
    QVector<Row> rows;
    for (const QJsonValue &v : folders) {
        const QJsonObject o = v.toObject();
        Row r{o.value(QStringLiteral("folderKey")).toString(), o.value(QStringLiteral("name")).toString(),
              o.value(QStringLiteral("itemCount")).toInt(), static_cast<qint64>(o.value(QStringLiteral("newestMs")).toDouble())};
        if (r.name.isEmpty()) r.name = r.key.section(QLatin1Char(':'), 1);
        rows.append(r);
    }
    if (rows == m_rows) return;
    beginResetModel();
    m_rows = rows;
    endResetModel();
    emit countChanged();
}

// ---- AssetModel --------------------------------------------------------------------------------

QHash<int, QByteArray> AssetModel::roleNames() const
{
    return {{AssetIdRole, "assetId"}, {NameRole, "name"}, {UriRole, "uri"}, {MimeRole, "mime"}, {IsVideoRole, "isVideo"},
            {SizeBytesRole, "sizeBytes"}, {DateTakenMsRole, "dateTakenMs"}, {FolderNameRole, "folderName"}, {PathRole, "path"},
            {TileRole, "tile"}, {ViewRole, "view"}, {FavoriteRole, "favorite"}, {ArchivedRole, "archived"}, {TrashedRole, "trashed"},
            {DurationMsRole, "durationMs"}, {WidthRole, "pixelWidth"}, {HeightRole, "pixelHeight"}, {SetAsideRole, "setAside"}};
}

// The address PhotoImageProvider reads. The path is base64url so that no character in a file name can be mistaken for
// part of the address, and the revision makes an edited file a new picture instead of a stale cached one.
QString AssetModel::picture(const char *kind, const Row &r)
{
    return QStringLiteral("image://photo/%1/%2/%3").arg(QLatin1String(kind), QString::number(r.revision, 36),
        QString::fromLatin1(r.path.toUtf8().toBase64(QByteArray::Base64UrlEncoding | QByteArray::OmitTrailingEquals)));
}

QVariant AssetModel::data(const QModelIndex &i, int role) const
{
    if (!i.isValid() || i.row() < 0 || i.row() >= m_rows.size()) return {};
    const Row &r = m_rows.at(i.row());
    switch (role) {
    case AssetIdRole: return r.id;
    case NameRole: return r.name;
    case UriRole: return r.uri;
    case MimeRole: return r.mime;
    case IsVideoRole: return r.video;
    case SizeBytesRole: return r.size;
    case DateTakenMsRole: return r.date;
    case FolderNameRole: return r.folder;
    case PathRole: return r.path;
    case TileRole: return picture("tile", r);
    case ViewRole: return picture("view", r);
    case FavoriteRole: return r.favorite;
    case ArchivedRole: return r.archived;
    case TrashedRole: return r.trashed;
    case DurationMsRole: return r.duration;
    case WidthRole: return r.width;
    case HeightRole: return r.height;
    case SetAsideRole: return r.trashed && !r.path.contains(QLatin1String("/.fotoz-trash/files/"));
    }
    return {};
}

QVariantMap AssetModel::get(int row) const
{
    QVariantMap out;
    if (row < 0 || row >= m_rows.size()) return out;
    const auto roles = roleNames();
    for (auto it = roles.cbegin(); it != roles.cend(); ++it) out.insert(QString::fromLatin1(it.value()), data(index(row), it.key()));
    return out;
}

int AssetModel::indexOf(qint64 assetId) const
{
    for (int i = 0; i < m_rows.size(); ++i)
        if (m_rows.at(i).id == assetId) return i;
    return -1;
}

void AssetModel::clear()
{
    beginResetModel();
    m_rows.clear();
    m_handle = nullptr;
    m_more = false;
    m_cursor.clear();
    endResetModel();
    emit countChanged();
}

void AssetModel::reset(void *handle, const QString &album, const QString &folderKey, const QString &query,
                       const QString &title, bool showVideos)
{
    beginResetModel();
    m_rows.clear();
    m_handle = handle;
    m_album = album; m_folderKey = folderKey; m_query = query; m_showVideos = showVideos;
    m_cursor.clear();
    m_more = handle != nullptr;
    m_error.clear();
    endResetModel();
    if (m_title != title) { m_title = title; emit titleChanged(); }
    emit errorChanged();
    if (handle) fetchMore({});   // keep paging while a post-paging text filter leaves pages empty
    emit countChanged();
}

AssetModel::Page AssetModel::readPage(const QString &cursor, int size) const
{
    QJsonObject req{{QStringLiteral("album"), m_album}, {QStringLiteral("showVideos"), m_showVideos}, {QStringLiteral("pageSize"), size}};
    if (!m_folderKey.isEmpty()) req.insert(QStringLiteral("folderKey"), m_folderKey);
    if (!m_query.trimmed().isEmpty()) req.insert(QStringLiteral("query"), m_query.trimmed());
    const QJsonObject res = m_api->queryPage(m_handle, req, cursor);
    Page page;
    if (res.contains(QStringLiteral("error"))) {
        page.error = res.value(QStringLiteral("error")).toString();
        return page;
    }
    page.cursor = res.value(QStringLiteral("nextCursor")).toString();
    const QJsonArray rows = res.value(QStringLiteral("rows")).toArray();
    page.rows.reserve(rows.size());
    for (const QJsonValue &v : rows) {
        const QJsonObject o = v.toObject();
        const auto number = [&o](const char *key) { return static_cast<qint64>(o.value(QLatin1String(key)).toDouble()); };
        const QString mime = o.value(QStringLiteral("mime")).toString();
        Row r;
        r.id = number("assetId");
        r.name = o.value(QStringLiteral("displayName")).toString();
        r.path = o.value(QStringLiteral("locator")).toString();
        r.uri = o.value(QStringLiteral("contentUri")).toString();
        r.mime = mime;
        r.folder = o.value(QStringLiteral("bucketName")).toString();
        r.video = mime.startsWith(QLatin1String("video/"));
        r.favorite = o.value(QStringLiteral("favorite")).toBool();
        r.archived = o.value(QStringLiteral("archived")).toBool();
        r.trashed = o.value(QStringLiteral("trashed")).toBool();
        r.size = number("sizeBytes");
        r.date = number("dateTakenMs");
        r.revision = o.value(QStringLiteral("dateModifiedMs")).isDouble() ? number("dateModifiedMs") ^ r.size : 0;
        r.duration = number("durationMs");
        r.width = o.value(QStringLiteral("width")).toInt();
        r.height = o.value(QStringLiteral("height")).toInt();
        page.rows.append(r);
    }
    return page;
}

bool AssetModel::fetchPage()
{
    // A small first page puts pictures on screen at once; the rest of the album follows in bigger steps.
    const Page page = readPage(m_cursor, m_rows.isEmpty() ? 200 : 500);
    if (!page.error.isEmpty()) {
        m_error = page.error;
        m_more = false;
        emit errorChanged();
        return false;
    }
    m_cursor = page.cursor;
    m_more = !m_cursor.isEmpty();
    if (page.rows.isEmpty()) return true;
    beginInsertRows({}, m_rows.size(), m_rows.size() + page.rows.size() - 1);
    m_rows += page.rows;
    endInsertRows();
    emit countChanged();
    return true;
}

void AssetModel::fetchMore(const QModelIndex &p)
{
    if (p.isValid() || !m_handle || !m_more) return;
    // A page can come back empty with more behind it; keep going (bounded) until something shows up or they run out.
    for (int guard = 0; guard < 50 && m_more; ++guard) {
        const int before = m_rows.size();
        if (!fetchPage() || m_rows.size() > before) break;
    }
}

void AssetModel::fetchAll(int limit)
{
    while (m_handle && m_more && m_rows.size() < limit) {
        if (!fetchPage()) break;
    }
}

void AssetModel::refresh()
{
    if (!m_handle) return;
    const int wanted = std::max<int>(m_rows.size(), 200);
    QVector<Row> fresh;
    QString cursor;
    do {
        const Page page = readPage(cursor, 500);
        if (!page.error.isEmpty()) { m_error = page.error; emit errorChanged(); return; }
        fresh += page.rows;
        cursor = page.cursor;
    } while (!cursor.isEmpty() && fresh.size() < wanted);
    if (!m_error.isEmpty()) { m_error.clear(); emit errorChanged(); }
    m_cursor = cursor;
    m_more = !cursor.isEmpty();

    // Keep what is the same at both ends and replace the part between.
    int head = 0;
    const int most = std::min(fresh.size(), m_rows.size());
    while (head < most && fresh.at(head) == m_rows.at(head)) ++head;
    int tail = 0;
    while (tail < most - head && fresh.at(fresh.size() - 1 - tail) == m_rows.at(m_rows.size() - 1 - tail)) ++tail;
    const int gone = m_rows.size() - head - tail, added = fresh.size() - head - tail;
    if (gone == 0 && added == 0) return;
    if (gone == added) {
        // The same photos with something new about them (a heart, a date) keep their places, and so does an open one.
        bool sameIds = true;
        for (int i = head; i < head + gone && sameIds; ++i) sameIds = m_rows.at(i).id == fresh.at(i).id;
        if (sameIds) {
            m_rows = fresh;
            emit dataChanged(index(head), index(head + gone - 1));
            return;
        }
    }
    if (gone > 0) {
        beginRemoveRows({}, head, head + gone - 1);
        m_rows.remove(head, gone);
        endRemoveRows();
    }
    if (added > 0) {
        beginInsertRows({}, head, head + added - 1);
        m_rows = fresh;
        endInsertRows();
    }
    emit countChanged();
}

void AssetModel::removeIds(const QSet<qint64> &ids)
{
    int removed = 0;
    for (int last = m_rows.size() - 1; last >= 0; --last) {
        if (!ids.contains(m_rows.at(last).id)) continue;
        int first = last;
        while (first > 0 && ids.contains(m_rows.at(first - 1).id)) --first;
        beginRemoveRows({}, first, last);
        m_rows.remove(first, last - first + 1);
        endRemoveRows();
        removed += last - first + 1;
        last = first;
    }
    if (!removed) return;
    // The cursor counts places in the album, and these photos have just left it.
    if (!m_cursor.isEmpty()) m_cursor = QString::number(std::max(0, m_cursor.toInt() - removed));
    emit countChanged();
}

void AssetModel::setFavorite(const QSet<qint64> &ids, bool on)
{
    for (int i = 0; i < m_rows.size(); ++i) {
        if (m_rows.at(i).favorite == on || !ids.contains(m_rows.at(i).id)) continue;
        m_rows[i].favorite = on;
        emit dataChanged(index(i), index(i), {FavoriteRole});
    }
}

// ---- TimelineModel -----------------------------------------------------------------------------

TimelineModel::TimelineModel(AssetModel *assets, QObject *parent) : QAbstractListModel(parent), m_assets(assets)
{
    connect(assets, &QAbstractItemModel::modelReset, this, [this] { startOver(); });
    connect(assets, &QAbstractItemModel::rowsInserted, this, [this](const QModelIndex &, int first) { rebuild(first); });
    connect(assets, &QAbstractItemModel::rowsRemoved, this, [this](const QModelIndex &, int first) { rebuild(first); });
    connect(assets, &QAbstractItemModel::dataChanged, this, [this](const QModelIndex &a, const QModelIndex &b, const QVector<int> &roles) {
        if (!roles.isEmpty()) {   // a heart: nothing moves
            emit dataChanged(index(lineOf(a.row())), index(lineOf(b.row())), {TilesRole});
            return;
        }
        rebuild(a.row());
    });
}

QHash<int, QByteArray> TimelineModel::roleNames() const
{
    return {{HeadingRole, "heading"}, {FirstRole, "first"}, {TilesRole, "tiles"}};
}

QVariant TimelineModel::data(const QModelIndex &i, int role) const
{
    if (!i.isValid() || i.row() < 0 || i.row() >= m_rows.size()) return {};
    const Line &line = m_rows.at(i.row());
    switch (role) {
    case HeadingRole: return line.heading;
    case FirstRole: return line.first;
    case TilesRole: {
        QVariantList tiles;
        tiles.reserve(line.count);
        for (int k = 0; k < line.count; ++k) {
            const QModelIndex a = m_assets->index(line.first + k);
            tiles.append(QVariantMap{
                {QStringLiteral("row"), line.first + k},
                {QStringLiteral("id"), a.data(AssetModel::AssetIdRole)},
                {QStringLiteral("name"), a.data(AssetModel::NameRole)},
                {QStringLiteral("tile"), a.data(AssetModel::TileRole)},
                {QStringLiteral("path"), a.data(AssetModel::PathRole)},
                {QStringLiteral("isVideo"), a.data(AssetModel::IsVideoRole)},
                {QStringLiteral("durationMs"), a.data(AssetModel::DurationMsRole)},
                {QStringLiteral("favorite"), a.data(AssetModel::FavoriteRole)},
            });
        }
        return tiles;
    }
    }
    return {};
}

void TimelineModel::setColumns(int n)
{
    n = std::max(1, n);
    if (n == m_columns) return;
    m_columns = n;
    emit columnsChanged();
    startOver();
}

// Removes and inserts, never a model reset: a ListView that has changes waiting when a reset comes keeps the old lines on
// screen for good (photos trashed, then another album opened at once).
void TimelineModel::startOver()
{
    if (!m_rows.isEmpty()) {
        beginRemoveRows({}, 0, m_rows.size() - 1);
        m_rows.clear();
        endRemoveRows();
    }
    rebuild(0);
}

// Lays out everything from the month that holds [fromAsset] on, and tells the view only about lines that differ.
void TimelineModel::rebuild(int fromAsset)
{
    int start = m_rows.size();
    // The photo before is included: a new one may belong to the month that was last.
    while (start > 0 && !(m_rows.at(start - 1).heading.size() && m_rows.at(start - 1).first <= std::max(0, fromAsset - 1))) --start;
    start = std::max(0, start - 1);
    const int firstAsset = start < m_rows.size() ? m_rows.at(start).first : 0;

    QVector<Line> fresh;
    const int total = m_assets->rowCount();
    const QLocale locale;
    for (int at = firstAsset; at < total;) {
        const QDate day = QDateTime::fromMSecsSinceEpoch(m_assets->dateAt(at)).date();
        const int month = day.year() * 12 + day.month();
        int end = at + 1;
        while (end < total) {
            const QDate d = QDateTime::fromMSecsSinceEpoch(m_assets->dateAt(end)).date();
            if (d.year() * 12 + d.month() != month) break;
            ++end;
        }
        fresh.append({locale.toString(day, QStringLiteral("MMMM yyyy")), at, 0});
        for (; at < end; at += m_columns) fresh.append({QString(), at, std::min(m_columns, end - at)});
        at = end;
    }

    const int old = m_rows.size() - start;
    int same = 0;
    while (same < old && same < fresh.size() && m_rows.at(start + same) == fresh.at(same)) ++same;
    if (old > same) {
        beginRemoveRows({}, start + same, m_rows.size() - 1);
        m_rows.remove(start + same, old - same);
        endRemoveRows();
    }
    if (fresh.size() > same) {
        beginInsertRows({}, start + same, start + fresh.size() - 1);
        m_rows += fresh.mid(same);
        endInsertRows();
    }
    // Lines that kept their shape may still hold different photos now.
    int changed = start + same;
    while (changed > start && m_rows.at(changed - 1).first + m_rows.at(changed - 1).count > fromAsset) --changed;
    if (changed < start + same) emit dataChanged(index(changed), index(start + same - 1), {TilesRole});
    emit countChanged();
}

int TimelineModel::lineOf(int assetRow) const
{
    // The last line that starts at or before the photo: lines are in order, and a heading comes before its photos.
    const auto it = std::upper_bound(m_rows.cbegin(), m_rows.cend(), assetRow, [](int row, const Line &l) { return row < l.first; });
    return std::max(0, static_cast<int>(it - m_rows.cbegin()) - 1);
}

int TimelineModel::lineAt(qreal fraction) const
{
    const int total = m_assets->rowCount();
    if (total == 0) return 0;
    const int line = lineOf(qBound(0, static_cast<int>(fraction * total), total - 1));
    return line > 0 && m_rows.at(line - 1).heading.size() ? line - 1 : line;   // a month's first line shows its heading too
}

qreal TimelineModel::fractionOf(int line) const
{
    const int total = m_assets->rowCount();
    return total == 0 || line < 0 || line >= m_rows.size() ? 0 : static_cast<qreal>(m_rows.at(line).first) / total;
}

QString TimelineModel::monthAt(int line) const
{
    for (int i = qBound(0, line, static_cast<int>(m_rows.size()) - 1); i >= 0 && i < m_rows.size(); --i)
        if (m_rows.at(i).heading.size()) return m_rows.at(i).heading;
    return {};
}

int TimelineModel::step(int assetRow, int dx, int dy) const
{
    const int total = m_assets->rowCount();
    if (total == 0) return -1;
    if (assetRow < 0) return 0;
    if (dx) return qBound(0, assetRow + dx, total - 1);
    int line = lineOf(assetRow);
    const int column = assetRow - m_rows.at(line).first;
    const int way = dy < 0 ? -1 : 1;
    for (int left = std::abs(dy); left > 0; --left) {
        int next = line + way;
        while (next >= 0 && next < m_rows.size() && m_rows.at(next).count == 0) next += way;
        if (next < 0 || next >= m_rows.size()) break;
        line = next;
    }
    return m_rows.at(line).first + std::min(column, m_rows.at(line).count - 1);
}

} // namespace fotoz
