import Foundation

public enum Wording {
    /// 7 -> "0:07", 3725 -> "1:02:05"
    public static func clock(_ seconds: Double) -> String {
        let s = seconds.isFinite ? max(0, Int(seconds.rounded())) : 0
        let tail = String(format: "%02d", s % 60)
        return s < 3600 ? "\(s / 60):\(tail)" : "\(s / 3600):\(String(format: "%02d", s / 60 % 60)):\(tail)"
    }

    /// "f/1.8   1/120 s   ISO 64", with what is missing left out.
    public static func exposure(aperture: Double?, seconds: Double?, iso: Int?) -> String {
        var out: [String] = []
        if let a = aperture, a > 0 { out.append("f/" + plain(a)) }
        if let s = seconds, s > 0 { out.append(s < 0.5 ? "1/\(Int((1 / s).rounded())) s" : plain(s) + " s") }
        if let iso, iso > 0 { out.append("ISO \(iso)") }
        return out.joined(separator: "   ")
    }
    private static func plain(_ d: Double) -> String {
        let r = (d * 10).rounded() / 10
        return r == r.rounded() ? "\(Int(r))" : "\(r)"
    }

    /// Camera makers repeat themselves: ("Canon", "Canon EOS R6") -> "Canon EOS R6".
    public static func camera(make: String?, model: String?) -> String {
        let make = (make ?? "").trimmingCharacters(in: .whitespaces), model = (model ?? "").trimmingCharacters(in: .whitespaces)
        if make.isEmpty || model.lowercased().hasPrefix(make.lowercased()) { return model }
        return model.isEmpty ? make : "\(make) \(model)"
    }

    /// File names for copies that are about to be shared together: no folders in them, and no two alike.
    public static func shareNames(_ names: [String]) -> [String] {
        var taken = Set<String>()
        return names.map { raw in
            var name = raw.replacingOccurrences(of: "/", with: "-").replacingOccurrences(of: ":", with: "-")
            while name.hasPrefix(".") { name.removeFirst() }
            if name.isEmpty { name = "Photo" }
            let ns = name as NSString
            var out = name, n = 2
            while !taken.insert(out.lowercased()).inserted {
                out = ns.pathExtension.isEmpty ? "\(name) \(n)" : "\(ns.deletingPathExtension) \(n).\(ns.pathExtension)"
                n += 1
            }
            return out
        }
    }
}
