// SPDX-License-Identifier: Apache-2.0
// Handing a photo to the rest of the computer: open it in another app, show it in the file manager, copy it, and on
// a Mac the system share sheet. Every function takes files that exist on this computer and nothing else: no address
// is ever opened, so nothing here can reach the network. On Ubuntu Touch sharing goes through Content Hub (QML).
#pragma once
#include <QObject>
#include <QStringList>

namespace fotoz {

class SystemActions : public QObject {
    Q_OBJECT
    Q_PROPERTY(bool canOpenWith READ canOpenWith CONSTANT)
    Q_PROPERTY(bool canShareSheet READ canShareSheet CONSTANT)
public:
    explicit SystemActions(bool desktop, QObject *parent = nullptr) : QObject(parent), m_desktop(desktop) {}
    bool canOpenWith() const { return m_desktop; }
    bool canShareSheet() const;

    Q_INVOKABLE bool isHere(const QString &path) const;   // false: only a placeholder is, and the file is in the cloud
    Q_INVOKABLE bool openWith(const QString &path);
    Q_INVOKABLE bool showInFolder(const QString &path);
    // Puts the files on the clipboard, and the picture itself when there is just one, so it pastes into a chat too.
    Q_INVOKABLE bool copy(const QStringList &paths);
    Q_INVOKABLE bool share(const QStringList &paths);
private:
    static QStringList existing(const QStringList &paths);
    bool m_desktop;
};

} // namespace fotoz
