// SPDX-License-Identifier: Apache-2.0
// A tiny stand-in for libfotozcore.so exporting the same C ABI with canned data, so the C++/QML
// glue is tested without a Kotlin/Native toolchain. It deliberately mimics two real behaviours the
// glue must handle: pages of 2 (cursor = next offset) and free-text filtering AFTER paging.
#include <algorithm>
#include <cstdlib>
#include <cstring>
#include <set>
#include <string>
#include <vector>

extern "C" {

static char *dup(const std::string &s) { char *p = static_cast<char *>(std::malloc(s.size() + 1)); std::memcpy(p, s.c_str(), s.size() + 1); return p; }

struct Handle { int magic = 0xF070; };
static std::set<int> gTrashed, gFavorite;   // what fotoz_ops_run has done since the library was opened

void *fotoz_library_open(const char *path) { return (path && std::strstr(path, "/bad/")) ? nullptr : (gTrashed.clear(), gFavorite.clear(), new Handle); }
void fotoz_library_close(void *h) { delete static_cast<Handle *>(h); }
void fotoz_free_string(char *p) { std::free(p); }
int fotoz_status_ok() { return 0; }
int fotoz_status_invalid_handle() { return -1; }
int fotoz_status_bad_request() { return -2; }
int fotoz_status_not_found() { return -3; }
int fotoz_status_not_implemented() { return -4; }
int fotoz_status_io_error() { return -5; }
int fotoz_status_internal_error() { return -6; }

char *fotoz_capabilities() { return dup("{\"schemaVersion\":1}"); }

char *fotoz_folders(void *h, const char *req)
{
    if (!h) return nullptr;
    const bool noVideos = req && std::strstr(req, "\"showVideos\":false");
    if (noVideos) return dup("{\"folders\":[{\"folderKey\":\"1:path:pictures\",\"name\":\"Pictures\",\"itemCount\":2,\"newestMs\":3000}]}");
    return dup("{\"folders\":[{\"folderKey\":\"1:path:pictures\",\"name\":\"Pictures\",\"itemCount\":2,\"newestMs\":3000},"
               "{\"folderKey\":\"1:path:pictures/trip\",\"name\":\"\",\"itemCount\":1,\"newestMs\":1000}]}");
}

struct Row { int id; const char *name; const char *mime; const char *date; };
static const Row kRows[] = {   // November 2023, then October
    {1, "alpha.jpg", "image/jpeg", "1700000000000"}, {2, "beta.png", "image/png", "1699900000000"}, {3, "gamma.mp4", "video/mp4", "1699800000000"},
    {4, "delta.jpg", "image/jpeg", "1697000000000"}, {5, "epsilon.jpg", "image/jpeg", "1696900000000"},
};

static std::string rowJson(int id, const std::string &name, const std::string &mime, const std::string &date)
{
    const bool trashed = gTrashed.count(id);
    return "{\"assetId\":" + std::to_string(id) + ",\"displayName\":\"" + name + "\",\"mime\":\"" + mime +
        "\",\"locator\":\"/nonexistent/" + (trashed ? ".fotoz-trash/files/" : "") + name + "\",\"contentUri\":\"file:///nonexistent/" + name +
        "\",\"bucketName\":\"Pictures\",\"sizeBytes\":2048,\"dateTakenMs\":" + date + ",\"dateModifiedMs\":" + date +
        ",\"width\":40,\"height\":30,\"durationMs\":" + (mime[0] == 'v' ? "65000" : "0") + ",\"trashed\":" + (trashed ? "true" : "false") +
        ",\"favorite\":" + (gFavorite.count(id) ? "true" : "false") + ",\"archived\":false}";
}

char *fotoz_query_page(void *h, const char *req, const char *cursor)
{
    if (!h) return nullptr;
    std::string r = req ? req : "";
    if (r.find("\"album\":\"NOPE\"") != std::string::npos) return dup("{\"rows\":[],\"count\":0,\"textFilterApplied\":false,\"error\":\"unknown album\"}");
    const int offset = cursor ? std::atoi(cursor) : 0;
    std::string rows;
    int n = 0;
    // A long album: 1,000 photos, a new month every 37, served in pages of the size asked for.
    if (r.find("\"album\":\"SCREENSHOTS\"") != std::string::npos) {
        std::vector<int> left;
        for (int id = 1001; id <= 2000; ++id) if (!gTrashed.count(id)) left.push_back(id);
        const auto at = r.find("\"pageSize\":");
        const int size = std::atoi(r.c_str() + at + 11), end = std::min<int>(offset + size, static_cast<int>(left.size()));
        for (int i = offset; i < end; ++i) {
            const int k = left[i] - 1001;
            if (n++) rows += ",";
            rows += rowJson(left[i], "shot" + std::to_string(k) + ".png", "image/png", std::to_string(1700000000000LL - k / 37 * 2678400000LL - k * 1000LL));
        }
        std::string out = "{\"rows\":[" + rows + "],\"count\":" + std::to_string(n) + ",\"textFilterApplied\":false";
        if (end < static_cast<int>(left.size())) out += ",\"nextCursor\":\"" + std::to_string(end) + "\"";
        return dup(out + "}");
    }
    const bool trash = r.find("\"album\":\"TRASH\"") != std::string::npos, hearts = r.find("\"album\":\"FAVORITES\"") != std::string::npos;
    const bool hideVideos = r.find("\"showVideos\":false") != std::string::npos;
    std::string q;
    auto qp = r.find("\"query\":\"");
    if (qp != std::string::npos) { qp += 9; q = r.substr(qp, r.find('"', qp) - qp); }
    std::vector<const Row *> album;
    for (const Row &row : kRows)
        if ((gTrashed.count(row.id) > 0) == trash && (!hearts || gFavorite.count(row.id))) album.push_back(&row);
    const int page = 2, total = static_cast<int>(album.size());
    for (int i = offset; i < offset + page && i < total; ++i) {
        const Row &row = *album[i];
        if (hideVideos && std::strncmp(row.mime, "video/", 6) == 0) continue;
        if (!q.empty() && std::string(row.name).find(q) == std::string::npos) continue;   // filter AFTER paging
        if (n++) rows += ",";
        rows += rowJson(row.id, row.name, row.mime, row.date);
    }
    std::string out = "{\"rows\":[" + rows + "],\"count\":" + std::to_string(n) + ",\"textFilterApplied\":" + (q.empty() ? "false" : "true");
    if (offset + page < total) out += ",\"nextCursor\":\"" + std::to_string(offset + page) + "\"";
    out += "}";
    return dup(out);
}

// The same answers as Ops.kt for the calls the shell makes. Id 5 is a photo whose file has gone.
char *fotoz_ops_run(void *h, const char *req)
{
    if (!h) return nullptr;
    const std::string r = req ? req : "";
    const auto is = [&r](const char *op) { return r.find("\"op\":\"" + std::string(op) + "\"") != std::string::npos; };
    std::vector<int> ids;
    auto at = r.find("\"assetIds\":[");
    if (at != std::string::npos)
        for (at += 12; r[at] != ']'; at = r.find_first_of(",]", at)) { if (r[at] == ',') ++at; ids.push_back(std::atoi(r.c_str() + at)); }
    if (is("empty_trash")) ids.assign(gTrashed.begin(), gTrashed.end());
    const bool on = r.find("\"value\":false") == std::string::npos;
    std::string done, failed;
    for (int id : ids) {
        if (id == 5 && is("trash")) { failed = "{\"assetId\":5,\"reason\":\"the file is no longer there\"}"; continue; }
        if (is("trash")) gTrashed.insert(id);
        else if (is("restore") || is("delete") || is("empty_trash")) gTrashed.erase(id);
        else if (is("favorite")) { if (on) gFavorite.insert(id); else gFavorite.erase(id); }
        done += (done.empty() ? "" : ",") + std::to_string(id);
    }
    return dup("{\"op\":\"x\",\"done\":[" + done + "],\"failed\":[" + failed + "]}");
}

char *fotoz_raw_preview(const char *) { return dup("{\"error\":\"no preview\"}"); }

char *fotoz_asset_detail(void *h, long long) { return h ? dup("{}") : nullptr; }

int fotoz_sync_start(void *h, const char *src, void (*cb)(int, const char *, void *), void *user)
{
    if (!h) return -1;
    std::string s = src ? src : "";
    int status; std::string msg;
    if (s.find("/missing") != std::string::npos) { status = -5; msg = "{\"error\":\"cannot read directory\"}"; }
    else { status = 0; msg = "{\"sourceId\":1,\"itemsSeen\":3,\"fullyEnumerated\":true}"; }
    if (cb) cb(status, msg.c_str(), user);
    return status;
}

} // extern "C"
