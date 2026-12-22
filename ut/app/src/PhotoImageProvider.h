// SPDX-License-Identifier: Apache-2.0
// Pictures for the grid and the viewer, decoded off the GUI thread. Addresses come from AssetModel::picture():
//   image://photo/tile/<revision>/<base64url path>   a square, kept on disk so the grid is quick the second time
//   image://photo/view/<revision>/<base64url path>   the whole picture, no larger than the size asked for
#pragma once
#include "CoreApi.h"
#include <QImage>
#include <QQuickAsyncImageProvider>
#include <QThreadPool>

namespace fotoz {

// False when reading the file would make the system download it first (OneDrive and its like keep only a placeholder
// here). Fotoz never causes a download by itself.
bool isOnThisComputer(const QString &path);

class PhotoReader {
public:
    PhotoReader(const CoreApi *api, const QString &tileFolder) : m_api(api), m_tiles(tileFolder) {}

    // The picture upright, its long side at most [bound] (its short side, to [cover] a square); null when nothing can read it.
    QImage read(const QString &path, int bound, bool cover = false) const;
    // A square of [side] pixels cut from the middle, from the disk cache when it is there.
    QImage tile(const QString &path, const QString &revision, int side) const;
    // Keeps a frame of a video as its tile.
    bool keepTile(const QString &path, const QString &revision, const QImage &frame) const;
    // Drops the oldest tiles once they pass [maxBytes]. Slow: never on the GUI thread.
    void prune(qint64 maxBytes) const;

    static constexpr int kTileSide = 320;
private:
    QString tileFile(const QString &path, const QString &revision) const;
    static QImage square(const QImage &image, int side);
    const CoreApi *m_api;
    QString m_tiles;
};

class PhotoImageProvider : public QQuickAsyncImageProvider {
public:
    PhotoImageProvider(const CoreApi *api, const QString &tileFolder);
    ~PhotoImageProvider() override;
    QQuickImageResponse *requestImageResponse(const QString &id, const QSize &requestedSize) override;
    const PhotoReader &reader() const { return m_reader; }
private:
    PhotoReader m_reader;
    QThreadPool m_pool;
    int m_order = 0;
};

} // namespace fotoz
