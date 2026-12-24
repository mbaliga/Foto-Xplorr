// SPDX-License-Identifier: Apache-2.0
#include "PhotoImageProvider.h"
#include <QBuffer>
#include <QCryptographicHash>
#include <QDir>
#include <QDirIterator>
#include <QFile>
#include <QFileInfo>
#include <QImageReader>
#include <QPainter>
#include <QRunnable>
#include <QStandardPaths>
#include <QThread>
#include <QUrl>
#include <algorithm>
#include <atomic>
#include <memory>
#include <vector>
#ifdef Q_OS_WIN
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <windows.h>
#include <wincodec.h>
#include <wrl/client.h>
#endif

namespace fotoz {

namespace {

// Decodes at the size wanted instead of shrinking afterwards, which is what makes a folder of 50 MB photos usable.
QImage decode(QImageReader &reader, int bound, bool cover)
{
    const QSize full = reader.size();
    if (full.isValid()) {
        const QSize wanted = full.scaled(bound, bound, cover ? Qt::KeepAspectRatioByExpanding : Qt::KeepAspectRatio);
        if (wanted.width() < full.width()) reader.setScaledSize(wanted);
    }
    return reader.read();
}

QImage upright(const QImage &image, int orientation)
{
    QTransform t;
    switch (orientation) {
    case 2: return image.mirrored(true, false);
    case 3: t.rotate(180); return image.transformed(t);
    case 4: return image.mirrored(false, true);
    case 5: return image.mirrored(true, false).transformed(QTransform().rotate(270));
    case 6: t.rotate(90); return image.transformed(t);
    case 7: return image.mirrored(true, false).transformed(QTransform().rotate(90));
    case 8: t.rotate(270); return image.transformed(t);
    default: return image;
    }
}

#ifdef Q_OS_WIN
// Pictures Qt can't read but Windows can: HEIC and AVIF, with the extensions Windows 11 comes with. The decoder turns
// them upright itself.
QImage readWithWindows(const QString &path, int bound, bool cover)
{
    using Microsoft::WRL::ComPtr;
    const HRESULT com = CoInitializeEx(nullptr, COINIT_MULTITHREADED);
    QImage out;
    {
        const std::wstring file = QDir::toNativeSeparators(path).toStdWString();
        ComPtr<IWICImagingFactory> factory;
        ComPtr<IWICBitmapDecoder> decoder;
        ComPtr<IWICBitmapFrameDecode> frame;
        ComPtr<IWICBitmapScaler> scaler;
        ComPtr<IWICFormatConverter> pixels;
        UINT w = 0, h = 0;
        if (SUCCEEDED(CoCreateInstance(CLSID_WICImagingFactory, nullptr, CLSCTX_INPROC_SERVER, IID_PPV_ARGS(factory.GetAddressOf())))
            && SUCCEEDED(factory->CreateDecoderFromFilename(file.c_str(), nullptr, GENERIC_READ, WICDecodeMetadataCacheOnDemand, decoder.GetAddressOf()))
            && SUCCEEDED(decoder->GetFrame(0, frame.GetAddressOf())) && SUCCEEDED(frame->GetSize(&w, &h)) && w > 0 && h > 0) {
            QSize size(static_cast<int>(w), static_cast<int>(h));
            const QSize wanted = size.scaled(bound, bound, cover ? Qt::KeepAspectRatioByExpanding : Qt::KeepAspectRatio);
            if (wanted.width() < size.width()) size = wanted.expandedTo(QSize(1, 1));
            QImage image(size, QImage::Format_ARGB32_Premultiplied);
            if (!image.isNull() && SUCCEEDED(factory->CreateBitmapScaler(scaler.GetAddressOf()))
                && SUCCEEDED(scaler->Initialize(frame.Get(), size.width(), size.height(), WICBitmapInterpolationModeFant))
                && SUCCEEDED(factory->CreateFormatConverter(pixels.GetAddressOf()))
                && SUCCEEDED(pixels->Initialize(scaler.Get(), GUID_WICPixelFormat32bppPBGRA, WICBitmapDitherTypeNone, nullptr, 0, WICBitmapPaletteTypeCustom))
                && SUCCEEDED(pixels->CopyPixels(nullptr, static_cast<UINT>(image.bytesPerLine()), static_cast<UINT>(image.sizeInBytes()), image.bits())))
                out = image;
        }
    }
    if (SUCCEEDED(com)) CoUninitialize();
    return out;
}
#endif

} // namespace

bool isOnThisComputer(const QString &path)
{
#ifdef Q_OS_WIN
    const DWORD attributes = GetFileAttributesW(reinterpret_cast<LPCWSTR>(QDir::toNativeSeparators(path).utf16()));
    return attributes == INVALID_FILE_ATTRIBUTES || !(attributes & 0x00400000);   // FILE_ATTRIBUTE_RECALL_ON_DATA_ACCESS
#else
    Q_UNUSED(path)
    return true;   // a Mac refuses such a read by itself: main.cpp asks it to
#endif
}

QImage PhotoReader::read(const QString &path, int bound, bool cover) const
{
    {
        QImageReader reader(path);
        reader.setDecideFormatFromContent(true);
        reader.setAutoTransform(true);
        const QImage image = decode(reader, bound, cover);
        if (!image.isNull()) return image;
    }
#ifdef Q_OS_WIN
    if (const QImage image = readWithWindows(path, bound, cover); !image.isNull()) return image;
#endif
    // A RAW photo: nothing here reads the sensor data, but nearly every camera puts a finished JPEG inside.
    if (!m_api) return {};
    const QJsonObject where = m_api->rawPreview(path);
    if (where.contains(QStringLiteral("error"))) return {};
    QFile file(path);
    if (!file.open(QIODevice::ReadOnly) || !file.seek(static_cast<qint64>(where.value(QStringLiteral("offset")).toDouble()))) return {};
    QByteArray jpeg = file.read(static_cast<qint64>(where.value(QStringLiteral("length")).toDouble()));
    QBuffer buffer(&jpeg);
    buffer.open(QIODevice::ReadOnly);
    QImageReader reader(&buffer, "jpeg");
    return upright(decode(reader, bound, cover), where.value(QStringLiteral("orientation")).toInt(1));
}

QString PhotoReader::tileFile(const QString &path, const QString &revision) const
{
    const QByteArray key = QCryptographicHash::hash((revision + QLatin1Char('/') + path).toUtf8(), QCryptographicHash::Sha1).toHex();
    return m_tiles + QLatin1Char('/') + QString::fromLatin1(key.left(2)) + QLatin1Char('/') + QString::fromLatin1(key.mid(2)) + QStringLiteral(".jpg");
}

QImage PhotoReader::square(const QImage &image, int side)
{
    if (image.isNull()) return {};
    const int edge = std::min(image.width(), image.height());
    const QRect middle((image.width() - edge) / 2, (image.height() - edge) / 2, edge, edge);
    // Not "small": Windows has a macro of that name.
    const QImage shrunk = image.copy(middle).scaled(side, side, Qt::IgnoreAspectRatio, Qt::SmoothTransformation);
    if (!shrunk.hasAlphaChannel()) return shrunk.convertToFormat(QImage::Format_RGB32);
    QImage out(shrunk.size(), QImage::Format_RGB32);   // see-through pictures sit on the same dark ground as in the app
    out.fill(QColor(0x25, 0x24, 0x2b));
    QPainter(&out).drawImage(0, 0, shrunk);
    return out;
}

bool PhotoReader::keepTile(const QString &path, const QString &revision, const QImage &frame) const
{
    const QImage shrunk = square(frame, kTileSide);
    if (shrunk.isNull()) return false;
    const QString file = tileFile(path, revision);
    QDir().mkpath(QFileInfo(file).path());
    // Written beside and renamed, so a second reader never sees half a file.
    const QString part = file + QStringLiteral(".%1.part").arg(static_cast<qulonglong>(reinterpret_cast<quintptr>(&shrunk)), 0, 16);
    if (!shrunk.save(part, "JPG", 86)) return false;
    if (QFile::rename(part, file)) return true;
    QFile::remove(part);
    return QFile::exists(file);
}

QImage PhotoReader::tile(const QString &path, const QString &revision, int side) const
{
    const QString file = tileFile(path, revision);
    QImage kept(file);
    if (kept.isNull() && !isOnThisComputer(path)) return {};
    if (kept.isNull()) {
        kept = square(read(path, kTileSide, true), kTileSide);
#if defined(Q_OS_LINUX)
        if (kept.isNull()) {
            // The desktop may already have a frame of a video (the freedesktop thumbnail cache). Only ever read.
            const QByteArray name = QCryptographicHash::hash(QUrl::fromLocalFile(path).toEncoded(), QCryptographicHash::Md5).toHex();
            const QString cache = QStandardPaths::writableLocation(QStandardPaths::GenericCacheLocation) + QStringLiteral("/thumbnails/");
            for (const char *size : {"x-large/", "large/", "normal/"}) {
                kept = square(QImage(cache + QLatin1String(size) + QString::fromLatin1(name) + QStringLiteral(".png")), kTileSide);
                if (!kept.isNull()) break;
            }
        }
#endif
        if (kept.isNull()) return {};
        keepTile(path, revision, kept);
    }
    return side > 0 && side < kept.width() ? kept.scaled(side, side, Qt::IgnoreAspectRatio, Qt::SmoothTransformation) : kept;
}

void PhotoReader::prune(qint64 maxBytes) const
{
    struct Entry { QString path; qint64 size; qint64 read; };
    std::vector<Entry> files;
    qint64 total = 0;
    QDirIterator it(m_tiles, QDir::Files, QDirIterator::Subdirectories);
    while (it.hasNext()) {
        it.next();
        const QFileInfo f = it.fileInfo();
        files.push_back({f.filePath(), f.size(), f.lastModified().toMSecsSinceEpoch()});
        total += f.size();
    }
    if (total <= maxBytes) return;
    std::sort(files.begin(), files.end(), [](const Entry &a, const Entry &b) { return a.read < b.read; });
    for (const Entry &f : files) {
        if (total <= maxBytes * 3 / 4) break;
        if (QFile::remove(f.path)) total -= f.size;
    }
}

namespace {

class Response : public QQuickImageResponse {
public:
    // Shared with the worker, which may outlive this response when the view scrolls on.
    struct Job { std::atomic_bool cancelled{false}; };
    std::shared_ptr<Job> job = std::make_shared<Job>();
    QImage image;
    bool failed = false;

    QQuickTextureFactory *textureFactory() const override { return QQuickTextureFactory::textureFactoryForImage(image); }
    // An empty message is success to Qt; the text itself is never shown.
    QString errorString() const override { return failed ? QStringLiteral("this file can't be shown here") : QString(); }
    void cancel() override { job->cancelled = true; }
};

class Worker : public QRunnable {
public:
    Worker(const PhotoReader &reader, Response *response, const QString &kind, const QString &revision, const QString &path, const QSize &size)
        : m_reader(reader), m_response(response), m_job(response->job), m_kind(kind), m_revision(revision), m_path(path), m_size(size) {}

    void run() override
    {
        QImage image;
        if (!m_job->cancelled) {
            const int wanted = std::max(m_size.width(), m_size.height());
            image = m_kind == QLatin1String("tile") ? m_reader.tile(m_path, m_revision, wanted) : m_reader.read(m_path, wanted > 0 ? wanted : 4096);
        }
        // Qt keeps a response alive until it has said finished, cancelled or not.
        m_response->failed = image.isNull();
        m_response->image = image;
        emit m_response->finished();
    }
private:
    const PhotoReader &m_reader;
    Response *m_response;
    std::shared_ptr<Response::Job> m_job;
    QString m_kind, m_revision, m_path;
    QSize m_size;
};

} // namespace

PhotoImageProvider::PhotoImageProvider(const CoreApi *api, const QString &tileFolder) : m_reader(api, tileFolder)
{
#if QT_VERSION >= QT_VERSION_CHECK(6, 0, 0)
    QImageReader::setAllocationLimit(1024);   // MB. Qt's 256 refuses an ordinary phone panorama.
#endif
    m_pool.setMaxThreadCount(std::max(2, QThread::idealThreadCount() - 1));
}

PhotoImageProvider::~PhotoImageProvider()
{
    m_pool.clear();
    m_pool.waitForDone();
}

QQuickImageResponse *PhotoImageProvider::requestImageResponse(const QString &id, const QSize &requestedSize)
{
    auto *response = new Response;
    const QString path = QString::fromUtf8(QByteArray::fromBase64(id.section(QLatin1Char('/'), 2).toLatin1(), QByteArray::Base64UrlEncoding));
    m_pool.start(new Worker(m_reader, response, id.section(QLatin1Char('/'), 0, 0), id.section(QLatin1Char('/'), 1, 1), path, requestedSize), ++m_order);   // newest first: what is on screen now beats what was scrolled past
    return response;
}

} // namespace fotoz
