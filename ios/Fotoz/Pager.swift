import SwiftUI
import AVFoundation
import Photos
import UIKit
import FotozKit

/// The swiping itself, in UIKit: a page controller whose pages are zooming scroll views, which is what makes a drag pan a
/// zoomed photo and turn the page at its edge.
struct Pager: UIViewControllerRepresentable {
    let ids: [String]
    @Binding var current: String
    let store: LibraryStore
    let video: VideoControl
    let tapped: () -> Void, left: () -> Void, binned: () -> Void

    func makeCoordinator() -> Coordinator { Coordinator(self) }

    func makeUIViewController(context: Context) -> Pages {
        let pages = Pages(transitionStyle: .scroll, navigationOrientation: .horizontal, options: [.interPageSpacing: 24])
        pages.dataSource = context.coordinator
        pages.delegate = context.coordinator
        pages.step = { [weak coordinator = context.coordinator] by in coordinator?.step(by) }
        pages.leave = { [weak coordinator = context.coordinator] in coordinator?.parent.left() }
        pages.bin = { [weak coordinator = context.coordinator] in coordinator?.parent.binned() }
        context.coordinator.pages = pages
        return pages
    }

    func updateUIViewController(_ pages: Pages, context: Context) {
        context.coordinator.update(self)
        // The keys work again once whatever was over the photo has gone.
        DispatchQueue.main.async { if pages.view.window != nil, pages.presentedViewController == nil { pages.becomeFirstResponder() } }
    }

    static func dismantleUIViewController(_ pages: Pages, coordinator: Coordinator) { coordinator.parent.video.show(nil) }

    @MainActor
    final class Coordinator: NSObject, UIPageViewControllerDataSource, UIPageViewControllerDelegate {
        var parent: Pager
        weak var pages: Pages?
        private var places: [String: Int] = [:]
        private var ids: [String] = []

        init(_ parent: Pager) { self.parent = parent }

        private var shown: PhotoPage? { pages?.viewControllers?.first as? PhotoPage }

        func update(_ new: Pager) {
            parent = new
            let changed = new.ids != ids
            if changed {
                ids = new.ids
                places = Dictionary(ids.enumerated().map { ($1, $0) }, uniquingKeysWith: { a, _ in a })
            }
            guard places[new.current] != nil else { return }
            if shown?.id != new.current {
                show(new.current, .forward, animated: false)
            } else if changed, let shown {
                // Neighbours the page controller fetched earlier may be gone: setting the same page again drops them.
                pages?.setViewControllers([shown], direction: .forward, animated: false)
            }
        }

        private func show(_ id: String, _ way: UIPageViewController.NavigationDirection, animated: Bool) {
            let next = page(id)
            pages?.setViewControllers([next], direction: way, animated: animated)
            DispatchQueue.main.async { next.becameCurrent() }     // not while SwiftUI is still drawing
        }

        func step(_ by: Int) {
            guard let at = places[parent.current], ids.indices.contains(at + by) else { return }
            show(ids[at + by], by > 0 ? .forward : .reverse, animated: false)
            parent.current = ids[at + by]
        }

        private func page(_ id: String) -> PhotoPage {
            let p = PhotoPage(id: id, isVideo: parent.store.phAssets[id]?.mediaType == .video, asset: parent.store.phAssets[id], video: parent.video)
            p.tapped = { [weak self] in self?.parent.tapped() }
            p.left = { [weak self] in self?.parent.left() }
            return p
        }

        private func neighbour(of controller: UIViewController, _ by: Int) -> UIViewController? {
            guard let id = (controller as? PhotoPage)?.id, let at = places[id], ids.indices.contains(at + by) else { return nil }
            return page(ids[at + by])
        }
        func pageViewController(_ p: UIPageViewController, viewControllerBefore c: UIViewController) -> UIViewController? { neighbour(of: c, -1) }
        func pageViewController(_ p: UIPageViewController, viewControllerAfter c: UIViewController) -> UIViewController? { neighbour(of: c, 1) }

        func pageViewController(_ p: UIPageViewController, didFinishAnimating finished: Bool, previousViewControllers: [UIViewController], transitionCompleted: Bool) {
            guard transitionCompleted, let shown else { return }
            shown.becameCurrent()
            parent.current = shown.id
        }
    }
}

/// Adds the keys an iPad keyboard has.
final class Pages: UIPageViewController {
    var step: ((Int) -> Void)?, leave: (() -> Void)?, bin: (() -> Void)?
    override var canBecomeFirstResponder: Bool { true }
    override func viewDidAppear(_ animated: Bool) { super.viewDidAppear(animated); becomeFirstResponder() }
    override var keyCommands: [UIKeyCommand]? {
        let keys = [
            UIKeyCommand(input: UIKeyCommand.inputLeftArrow, modifierFlags: [], action: #selector(back)),
            UIKeyCommand(input: UIKeyCommand.inputRightArrow, modifierFlags: [], action: #selector(forward)),
            UIKeyCommand(input: UIKeyCommand.inputEscape, modifierFlags: [], action: #selector(close)),
            UIKeyCommand(input: UIKeyCommand.inputDelete, modifierFlags: [], action: #selector(remove)),
        ]
        keys.forEach { $0.wantsPriorityOverSystemBehavior = true }
        return keys
    }
    @objc private func back() { step?(-1) }
    @objc private func forward() { step?(1) }
    @objc private func close() { leave?() }
    @objc private func remove() { bin?() }
}

/// One photo, or a video's picture with the video over it once it is the current page.
final class PhotoPage: UIViewController, UIScrollViewDelegate, UIGestureRecognizerDelegate {
    let id: String
    var tapped: (() -> Void)?, left: (() -> Void)?
    private let isVideo: Bool
    private let asset: PHAsset?
    private let video: VideoControl
    private let scroll = UIScrollView()
    private let picture = UIImageView()
    private let missing = UILabel()
    private var player: PlayerView?
    private var request: PHImageRequestID?
    private var sharpened = false
    private var laid = CGSize.zero

    init(id: String, isVideo: Bool, asset: PHAsset?, video: VideoControl) {
        self.id = id; self.isVideo = isVideo; self.asset = asset; self.video = video
        super.init(nibName: nil, bundle: nil)
    }
    required init?(coder: NSCoder) { fatalError("not used") }
    deinit { if let request { PHImageManager.default().cancelImageRequest(request) } }

    override func viewDidLoad() {
        super.viewDidLoad()
        scroll.frame = view.bounds
        scroll.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        scroll.delegate = self
        scroll.maximumZoomScale = isVideo ? 1 : 8
        scroll.showsVerticalScrollIndicator = false
        scroll.showsHorizontalScrollIndicator = false
        scroll.contentInsetAdjustmentBehavior = .never
        picture.contentMode = .scaleAspectFit
        picture.isAccessibilityElement = true
        picture.accessibilityIdentifier = "page"
        picture.accessibilityLabel = (isVideo ? "Video, " : "Photo, ") + (asset?.creationDate?.formatted(date: .long, time: .shortened) ?? "")
        scroll.addSubview(picture)
        view.addSubview(scroll)

        missing.text = "Only in iCloud"
        missing.textColor = .lightGray
        missing.isHidden = true
        missing.textAlignment = .center
        missing.frame = view.bounds
        missing.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.addSubview(missing)

        let once = UITapGestureRecognizer(target: self, action: #selector(tap))
        let twice = UITapGestureRecognizer(target: self, action: #selector(zoom))
        twice.numberOfTapsRequired = 2
        view.addGestureRecognizer(once)
        if !isVideo { view.addGestureRecognizer(twice); once.require(toFail: twice) }
        let pull = UIPanGestureRecognizer(target: self, action: #selector(pulled))
        pull.delegate = self
        view.addGestureRecognizer(pull)

        load(sharp: false)
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        guard scroll.bounds.size != laid else { return }
        laid = scroll.bounds.size
        if scroll.zoomScale != 1 { scroll.zoomScale = 1 }      // turned or resized while zoomed in: start from the whole picture
        picture.frame = CGRect(origin: .zero, size: laid)
        scroll.contentSize = laid
        player?.frame = picture.bounds
    }

    func becameCurrent() {
        loadViewIfNeeded()
        guard isVideo, let asset else { video.show(nil); return }
        let v = PlayerView(frame: picture.bounds)
        v.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        player?.removeFromSuperview()
        player = v
        picture.addSubview(v)
        video.show(asset, in: v, missing: { [weak self] in self?.missing.isHidden = false })
    }

    override func viewDidDisappear(_ animated: Bool) {
        super.viewDidDisappear(animated)
        player?.removeFromSuperview()
        player = nil
        if !isVideo { scroll.setZoomScale(1, animated: false) }
    }

    /// Screen-sized first; every pixel once someone zooms in.
    private func load(sharp: Bool) {
        guard let asset else { missing.isHidden = false; return }
        let options = PHImageRequestOptions()
        options.isNetworkAccessAllowed = false     // offline identity: never reach iCloud
        options.deliveryMode = sharp ? .highQualityFormat : .opportunistic
        options.resizeMode = sharp ? .none : .fast
        let scale = UITraitCollection.current.displayScale
        let side = max(view.bounds.width, view.bounds.height) * scale
        let size = sharp ? PHImageManagerMaximumSize : CGSize(width: side, height: side)
        request = PHImageManager.default().requestImage(for: asset, targetSize: size, contentMode: .aspectFit, options: options) { [weak self] image, info in
            guard let self else { return }
            if let image { self.picture.image = image; self.missing.isHidden = true }
            else if !sharp, self.picture.image == nil, (info?[PHImageCancelledKey] as? Bool) != true { self.missing.isHidden = false }
        }
    }

    // MARK: zoom

    func viewForZooming(in scrollView: UIScrollView) -> UIView? { picture }

    func scrollViewDidZoom(_ s: UIScrollView) {
        // Keep the picture itself, not the empty bands beside it, against the edges.
        guard let image = picture.image, image.size.width > 0, image.size.height > 0 else { return }
        let box = picture.bounds.size, z = s.zoomScale
        let fit = min(box.width / image.size.width, box.height / image.size.height)
        let w = image.size.width * fit * z, h = image.size.height * fit * z
        let bandX = (box.width * z - w) / 2, bandY = (box.height * z - h) / 2
        let x = w > s.bounds.width ? -bandX : (s.bounds.width - box.width * z) / 2
        let y = h > s.bounds.height ? -bandY : (s.bounds.height - box.height * z) / 2
        s.contentInset = z <= 1 ? .zero : UIEdgeInsets(top: y, left: x, bottom: y, right: x)
        if z > 1.3, !sharpened { sharpened = true; load(sharp: true) }
    }

    @objc private func tap() { tapped?() }

    @objc private func zoom(_ g: UITapGestureRecognizer) {
        if scroll.zoomScale > 1.01 { scroll.setZoomScale(1, animated: true); return }
        let p = g.location(in: picture), z: CGFloat = 3
        let size = CGSize(width: scroll.bounds.width / z, height: scroll.bounds.height / z)
        scroll.zoom(to: CGRect(x: p.x - size.width / 2, y: p.y - size.height / 2, width: size.width, height: size.height), animated: true)
    }

    // MARK: pull down to leave

    func gestureRecognizerShouldBegin(_ g: UIGestureRecognizer) -> Bool {
        guard let pan = g as? UIPanGestureRecognizer else { return true }
        let v = pan.velocity(in: view)
        return scroll.zoomScale <= 1.01 && v.y > 0 && v.y > abs(v.x) * 1.3
    }

    @objc private func pulled(_ g: UIPanGestureRecognizer) {
        let y = max(0, g.translation(in: view).y)
        switch g.state {
        case .changed:
            let s = max(0.7, 1 - y / 1400)
            scroll.transform = CGAffineTransform(translationX: 0, y: y).scaledBy(x: s, y: s)
        case .ended where y > 120 || g.velocity(in: view).y > 900: left?()
        case .ended, .cancelled, .failed: UIView.animate(withDuration: 0.2) { self.scroll.transform = .identity }
        default: break
        }
    }
}

final class PlayerView: UIView {
    override class var layerClass: AnyClass { AVPlayerLayer.self }
    var layerPlayer: AVPlayerLayer { layer as! AVPlayerLayer }   // layerClass above makes this true
}

/// The one video that is on screen, and where it is.
@MainActor
final class VideoControl: ObservableObject {
    @Published private(set) var playing = false
    @Published private(set) var at: Double = 0
    @Published private(set) var length: Double = 0
    private var player: AVPlayer?
    private var watcher: Any?, ended: NSObjectProtocol?, state: NSKeyValueObservation?
    private var showing: String?

    func show(_ asset: PHAsset?, in view: PlayerView? = nil, missing: @escaping () -> Void = {}) {
        stop()
        guard let asset, let view else { return }
        let id = asset.localIdentifier
        showing = id
        length = asset.duration
        let options = PHVideoRequestOptions()
        options.isNetworkAccessAllowed = false     // offline identity: never reach iCloud
        options.deliveryMode = .highQualityFormat
        PHImageManager.default().requestPlayerItem(forVideo: asset, options: options) { [weak self, weak view] item, _ in
            Task { @MainActor in
                guard let self, let view, self.showing == id else { return }
                guard let item else { missing(); return }
                self.attach(AVPlayer(playerItem: item), to: view)
            }
        }
    }

    private func attach(_ p: AVPlayer, to view: PlayerView) {
        player = p
        view.layerPlayer.player = p
        watcher = p.addPeriodicTimeObserver(forInterval: CMTime(value: 1, timescale: 10), queue: .main) { [weak self] time in
            MainActor.assumeIsolated { self?.at = time.seconds }
        }
        ended = NotificationCenter.default.addObserver(forName: .AVPlayerItemDidPlayToEndTime, object: p.currentItem, queue: .main) { [weak self] _ in
            MainActor.assumeIsolated { self?.playing = false; self?.seek(0) }
        }
        state = p.observe(\.timeControlStatus) { [weak self] p, _ in
            let on = p.timeControlStatus != .paused
            Task { @MainActor in self?.playing = on }
        }
    }

    func toggle() {
        guard let player else { return }
        if player.timeControlStatus == .paused {
            // A video someone pressed Play on is heard even with the ring switch on silent.
            try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .moviePlayback)
            player.play()
        } else { player.pause() }
    }
    func pause() { player?.pause() }
    func seek(_ seconds: Double) {
        at = seconds
        player?.seek(to: CMTime(seconds: seconds, preferredTimescale: 600), toleranceBefore: .zero, toleranceAfter: .zero)
    }

    private func stop() {
        player?.pause()
        if let watcher { player?.removeTimeObserver(watcher) }
        if let ended { NotificationCenter.default.removeObserver(ended) }
        state?.invalidate()
        player = nil; watcher = nil; ended = nil; state = nil; showing = nil
        playing = false; at = 0; length = 0
    }
}
