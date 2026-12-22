// SPDX-License-Identifier: Apache-2.0
// Loads the QML shell the way main.cpp does, and keeps every warning it prints.
#pragma once
#include "LibraryController.h"
#include "PhotoImageProvider.h"
#include "SystemActions.h"
#include <QFontDatabase>
#include <QQmlApplicationEngine>
#include <QQmlContext>
#include <QQuickItem>
#include <QQuickStyle>
#include <QQuickWindow>
#include <QtTest>

struct Shell {
    fotoz::SystemActions system;
    QQmlApplicationEngine engine;
    QStringList warnings;
    QQuickWindow *win = nullptr;

    Shell(fotoz::LibraryController &library, const QString &tiles) : system(library.desktop())
    {
#if QT_VERSION >= QT_VERSION_CHECK(6, 0, 0)
        QQuickStyle::setStyle("Basic");
#else
        QQuickStyle::setStyle("Default");
#endif
        for (const char *weight : {"regular", "medium"}) QFontDatabase::addApplicationFont(QStringLiteral(":/fonts/hyle_grotesk_%1.ttf").arg(weight));
        QObject::connect(&engine, &QQmlApplicationEngine::warnings, [this](const QList<QQmlError> &w) { for (const auto &e : w) warnings << e.toString(); });
        auto *pictures = new fotoz::PhotoImageProvider(library.core(), tiles);
        engine.addImageProvider("photo", pictures);
        library.setTileKeeper([pictures](const QString &p, const QString &r, const QImage &f) { return pictures->reader().keepTile(p, r, f); });
        engine.rootContext()->setContextProperty("Library", &library);
        engine.rootContext()->setContextProperty("System", &system);
        engine.rootContext()->setContextProperty("AppVersion", QStringLiteral(FOTOZ_VERSION));
        engine.load(QUrl("qrc:/qml/Main.qml"));
        if (!engine.rootObjects().isEmpty()) win = qobject_cast<QQuickWindow *>(engine.rootObjects().first());
        if (!win) return;
        win->show();
        (void)QTest::qWaitForWindowExposed(win);
        QTest::qWait(100);
    }
    // The one that is on screen (a narrow window has the rail twice, once in its room). Walks what is drawn, because
    // things made by a Repeater or a popup are not in the window's QObject tree.
    QQuickItem *item(const char *name) const { return find(win->contentItem(), QLatin1String(name)); }
    static QQuickItem *find(QQuickItem *from, const QString &name)
    {
        if (!from || !from->isVisible()) return nullptr;
        if (from->objectName() == name) return from;
        for (QQuickItem *child : from->childItems())
            if (QQuickItem *found = find(child, name)) return found;
        return nullptr;
    }
    bool shows(const char *name) const { return item(name) != nullptr; }
    bool click(const char *name) const
    {
        QQuickItem *i = item(name);
        return i && i->isEnabled() && QMetaObject::invokeMethod(i, "clicked");
    }
};
