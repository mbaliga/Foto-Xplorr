// SPDX-License-Identifier: Apache-2.0
// The Mac's own share sheet (AirDrop, Messages, Mail...). Where a photo goes from there is the person's choice in it.
#include <QGuiApplication>
#include <QStringList>
#include <QWindow>
#import <AppKit/AppKit.h>

namespace fotoz {

bool macShare(const QStringList &paths)
{
    QWindow *window = QGuiApplication::focusWindow();
    if (!window) return false;
    NSView *view = reinterpret_cast<NSView *>(window->winId());
    if (!view) return false;
    @autoreleasepool {
        NSMutableArray<NSURL *> *items = [NSMutableArray array];
        for (const QString &p : paths) [items addObject:[NSURL fileURLWithPath:p.toNSString()]];
        NSSharingServicePicker *picker = [[NSSharingServicePicker alloc] initWithItems:items];
        const NSPoint mouse = [view convertPoint:[[view window] mouseLocationOutsideOfEventStream] fromView:nil];
        [picker showRelativeToRect:NSMakeRect(mouse.x, mouse.y, 1, 1) ofView:view preferredEdge:NSMinYEdge];
    }
    return true;
}

} // namespace fotoz
