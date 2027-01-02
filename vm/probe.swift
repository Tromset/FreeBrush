import Cocoa
setvbuf(stdout, nil, _IONBF, 0)
func ms(_ n: Int) { usleep(useconds_t(n * 1000)) }
func attr(_ e: AXUIElement, _ a: String) -> CFTypeRef? { var v: CFTypeRef?; return AXUIElementCopyAttributeValue(e, a as CFString, &v) == .success ? v : nil }
func rect(_ e: AXUIElement) -> CGRect { var p = CGPoint(x: -9999, y: -9999), s = CGSize.zero; if let v = attr(e, "AXPosition") { AXValueGetValue(v as! AXValue, .cgPoint, &p) }; if let v = attr(e, "AXSize") { AXValueGetValue(v as! AXValue, .cgSize, &s) }; return CGRect(origin: p, size: s) }
func role(_ e: AXUIElement) -> String { attr(e, "AXRole") as? String ?? "?" }
func wins(_ pid: pid_t) -> [(Int, CGRect)] {
  let l = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as! [[String: Any]]
  return l.filter { ($0["kCGWindowOwnerPID"] as! Int) == Int(pid) && ($0["kCGWindowLayer"] as! Int) == 0 }.map { ($0["kCGWindowNumber"] as! Int, CGRect(dictionaryRepresentation: $0["kCGWindowBounds"] as! CFDictionary)!) }.filter { $0.1.height > 100 }
}
let hid = CGEventSource(stateID: .hidSystemState)
func mouse(_ t: CGEventType, _ p: CGPoint) { CGEvent(mouseEventSource: hid, mouseType: t, mouseCursorPosition: p, mouseButton: .left)!.post(tap: .cghidEventTap) }
func drag(_ a: CGPoint, _ b: CGPoint) { mouse(.mouseMoved, a); ms(120); mouse(.leftMouseDown, a); ms(40); for i in 1...15 { let k = CGFloat(i) / 15; mouse(.leftMouseDragged, CGPoint(x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k)); ms(15) }; mouse(.leftMouseUp, b); ms(60) }
func pad(_ n: Int, _ dy: Int32) { for i in 0...n { let g = CGEvent(scrollWheelEvent2Source: hid, units: .pixel, wheelCount: 1, wheel1: i == n ? 0 : dy, wheel2: 0, wheel3: 0)!
  g.setIntegerValueField(.scrollWheelEventIsContinuous, value: 1); g.setIntegerValueField(.scrollWheelEventScrollPhase, value: i == 0 ? 1 : (i == n ? 4 : 2)); g.post(tap: .cghidEventTap); ms(16) } }
func notch(_ n: Int, _ l: Int32) { for _ in 0..<n { CGEvent(scrollWheelEvent2Source: hid, units: .line, wheelCount: 1, wheel1: l, wheel2: 0, wheel3: 0)!.post(tap: .cghidEventTap); ms(70) } }
var atShot: () -> Int = { 0 }; var during = (0, 0)
let out = CommandLine.arguments[1], fb = CommandLine.arguments[2]
func sh(_ c: String, _ a: [String]) { let p = Process(); p.executableURL = URL(fileURLWithPath: c); p.arguments = a; p.standardOutput = FileHandle.nullDevice; p.standardError = FileHandle.nullDevice; try? p.run(); p.waitUntilExit() }
// Haut et bas du trait bleu (#2563eb) dans une bande de l'écran.
func stroke(_ name: String, _ band: CGRect) -> String {
  let f = "\(out)/\(name).png"; let a = atShot(); sh("/usr/sbin/screencapture", ["-x", f]); during = (a, atShot())
  guard let d = try? Data(contentsOf: URL(fileURLWithPath: f)), let b = NSBitmapImageRep(data: d) else { return "pas d'image" }
  let k = CGFloat(b.pixelsWide) / NSScreen.screens[0].frame.width; var lo = Int.max, hi = -1
  let cg = b.cgImage!; let W = cg.width, H = cg.height; var px = [UInt8](repeating: 0, count: W * H * 4)
  CGContext(data: &px, width: W, height: H, bitsPerComponent: 8, bytesPerRow: W * 4, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)!.draw(cg, in: CGRect(x: 0, y: 0, width: W, height: H))
  for y in Int(band.minY * k)..<min(H, Int(band.maxY * k)) { var n = 0; for x in Int(band.minX * k)..<Int(band.maxX * k) { let i = (y * W + x) * 4; if abs(Int(px[i]) - 0x25) < 34 && abs(Int(px[i+1]) - 0x63) < 34 && Int(px[i+2]) > 200 { n += 1 } }; if n > 20 { lo = min(lo, y); hi = max(hi, y) } }
  return hi < 0 ? "absent" : "\(Int(CGFloat(lo + hi) / 2 / k))"
}
let apps: [(String, String, String)] = [("Google Chrome", "com.google.Chrome", "/tmp/essai.html"), ("TextEdit", "com.apple.TextEdit", "/tmp/essai.txt"), ("Safari", "com.apple.Safari", "/tmp/essai.html")]
_ = NSApplication.shared
for (name, bundle, file) in apps {
  for (_, b, _) in apps where b != bundle { NSRunningApplication.runningApplications(withBundleIdentifier: b).first?.hide() }
  if !file.isEmpty { sh("/usr/bin/open", ["-a", name, file]) }
  var ra: NSRunningApplication?; for _ in 0..<60 { ra = NSRunningApplication.runningApplications(withBundleIdentifier: bundle).first; ra?.unhide(); if let r = ra, !wins(r.processIdentifier).isEmpty { break }; ms(400) }
  guard let ra, let (_, r) = wins(ra.processIdentifier).first else { print("=== \(name) sans fenêtre"); continue }
  ra.activate(options: [.activateIgnoringOtherApps]); ms(1500)
  print("=== \(name) \(r)")
  sh(fb, ["draw"]); ms(2500)
  let y = r.midY + r.height * 0.2, x0 = r.midX - 20, x1 = r.midX + 160, band = CGRect(x: x0 + 20, y: r.minY + 4, width: 130, height: r.height - 8)
  drag(CGPoint(x: x0, y: y), CGPoint(x: x1, y: y)); ms(3000)
  let ax = AXUIElementCreateApplication(ra.processIdentifier); var hit: AXUIElement?
  for _ in 0..<5 { AXUIElementCopyElementAtPosition(ax, Float(x0 + 90), Float(y), &hit); ms(100) }
  guard var e = hit else { print("  rien sous le trait"); continue }
  if name == "Finder" { while role(e) != "AXList", let p = attr(e, "AXParent") { e = p as! AXUIElement } }
  let y0 = rect(e).minY
  atShot = { Int(rect(e).minY - y0) }
  func say(_ l: String, _ shot: String) { let t = { Int(Date().timeIntervalSince1970 * 1000) % 1000000 }; let t0 = t(); let s = stroke("\(name.prefix(6))-\(shot)", band); let c = Int(rect(e).minY - y0); let v = Int(s).map { "trait \($0 - Int(y))  écart \($0 - Int(y) - c)" } ?? "trait \(s)"; print("  \(t0)-\(t()) \(l): contenu \(c) [pendant la capture \(during.0) à \(during.1)]  \(v)") }
  print("  élément", role(e), rect(e)); say("posé", "1")
  DispatchQueue.global().async { pad(60, -3) }; ms(300); say("trackpad, en route", "2"); ms(1500); say("trackpad -160, fini", "3")
  mouse(.mouseMoved, CGPoint(x: x0 + 30, y: y - 60)); ms(200); mouse(.mouseMoved, CGPoint(x: x0 + 80, y: y - 60)); ms(500)
  notch(2, 1); ms(1500); say("2 crans vers le haut", "4")
  sh(fb, ["draw"]); ms(1000); say("sorti du mode dessin", "5")
  pad(10, -7); ms(1500); say("app normale, trackpad", "6")
  pad(40, -40); ms(1500); say("très loin", "7"); pad(40, 40); ms(1500); say("revenu", "8")
  sh(fb, ["clear"]); ms(600); print("  effacé:", stroke("\(name.prefix(6))-9", band))
}
