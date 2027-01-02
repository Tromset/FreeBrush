import Cocoa
setvbuf(stdout, nil, _IONBF, 0)
func ms(_ n: Int) { usleep(useconds_t(n * 1000)) }
func now() -> Double { Double(DispatchTime.now().uptimeNanoseconds) / 1e6 }
func attr(_ e: AXUIElement, _ a: String) -> CFTypeRef? { var v: CFTypeRef?; return AXUIElementCopyAttributeValue(e, a as CFString, &v) == .success ? v : nil }
func pos(_ e: AXUIElement) -> CGPoint? { guard let v = attr(e, "AXPosition") else { return nil }; var p = CGPoint.zero; AXValueGetValue(v as! AXValue, .cgPoint, &p); return p }
func size(_ e: AXUIElement) -> CGSize? { guard let v = attr(e, "AXSize") else { return nil }; var p = CGSize.zero; AXValueGetValue(v as! AXValue, .cgSize, &p); return p }
func role(_ e: AXUIElement) -> String { attr(e, "AXRole") as? String ?? "?" }
func at(_ app: AXUIElement, _ p: CGPoint) -> AXUIElement? { var e: AXUIElement?; let r = AXUIElementCopyElementAtPosition(app, Float(p.x), Float(p.y), &e); if r != .success { print("  hit err", r.rawValue) }; return e }
func chain(_ e: AXUIElement) -> [AXUIElement] { var out = [e]; var c = e; while let p = attr(c, "AXParent"), out.count < 40 { c = p as! AXUIElement; out.append(c) }; return out }
func desc(_ e: AXUIElement) -> String { let p = pos(e), s = size(e); return "\(role(e))(\(Int(p?.x ?? -1)),\(Int(p?.y ?? -1)) \(Int(s?.width ?? -1))x\(Int(s?.height ?? -1)))" }
func wins(_ pid: pid_t) -> [(Int, CGRect)] {
  let l = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as! [[String: Any]]
  return l.filter { ($0["kCGWindowOwnerPID"] as! Int) == Int(pid) && ($0["kCGWindowLayer"] as! Int) == 0 }.map { ($0["kCGWindowNumber"] as! Int, CGRect(dictionaryRepresentation: $0["kCGWindowBounds"] as! CFDictionary)!) }.filter { $0.1.height > 100 }
}
let src = CGEventSource(stateID: .privateState)
let hid = CGEventSource(stateID: .hidSystemState)
func wheel(_ pid: pid_t, _ wid: Int, _ p: CGPoint, _ dy: Int32, _ mode: String) {
  let e = CGEvent(scrollWheelEvent2Source: mode.contains("hid") ? hid : src, units: .pixel, wheelCount: 2, wheel1: dy, wheel2: 0, wheel3: 0)!
  e.location = p
  e.setIntegerValueField(.scrollWheelEventIsContinuous, value: 1)
  e.setIntegerValueField(.mouseEventWindowUnderMousePointer, value: Int64(wid)); e.setIntegerValueField(.mouseEventWindowUnderMousePointerThatCanHandleThisEvent, value: Int64(wid))
  if mode.contains("51") { e.setIntegerValueField(CGEventField(rawValue: 51)!, value: Int64(wid)) }
  if mode.contains("tgt") { e.setIntegerValueField(.eventTargetUnixProcessID, value: Int64(pid)) }
  if mode.contains("pid") { e.postToPid(pid) } else if mode.contains("ann") { e.post(tap: .cgAnnotatedSessionEventTap) } else { e.post(tap: .cgSessionEventTap) }
}
let app = NSApplication.shared; app.setActivationPolicy(.accessory)
let scr = NSScreen.screens[0].frame
let w = NSWindow(contentRect: scr, styleMask: .borderless, backing: .buffered, defer: false)
w.level = .screenSaver; w.isOpaque = false; w.backgroundColor = NSColor(white: 0.5, alpha: 0.02); w.ignoresMouseEvents = false
w.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
var seen = (0.0, 0, 0.0), own = (0.0, 0)
NSEvent.addGlobalMonitorForEvents(matching: .scrollWheel) { e in seen.0 += e.scrollingDeltaY; seen.1 += 1; if e.hasPreciseScrollingDeltas { seen.2 += 1 } }
NSEvent.addLocalMonitorForEvents(matching: .scrollWheel) { e in own.0 += e.scrollingDeltaY; own.1 += 1; return e }
func full(_ e: AXUIElement) -> String { "\(Int(pos(e)?.y ?? -9999))+\(Int(size(e)?.height ?? -1))" }
DispatchQueue.global().async {
  let all = [("Safari", "com.apple.Safari"), ("Google Chrome", "com.google.Chrome"), ("Firefox", "org.mozilla.firefox")]
  for (name, bundle) in all {
    guard let ra = NSRunningApplication.runningApplications(withBundleIdentifier: bundle).first else { print("=== \(name) absent"); continue }
    for (_, b) in all + [("", "com.apple.finder")] where b != bundle { NSRunningApplication.runningApplications(withBundleIdentifier: b).first?.hide() }
    ra.unhide(); ra.activate(options: [.activateIgnoringOtherApps])
    let pid = ra.processIdentifier, ax = AXUIElementCreateApplication(pid)
    for _ in 0..<50 { if wins(pid).isEmpty { ms(400) } }
    ms(800)
    guard let (wid, r) = wins(pid).first else { print("=== \(name) sans fenêtre"); continue }
    print("=== \(name) pid \(pid) win \(wid) \(r)")
    DispatchQueue.main.sync { w.ignoresMouseEvents = false; w.orderFrontRegardless(); NSApp.activate(ignoringOtherApps: true) }
    let p = CGPoint(x: r.midX - 40, y: r.midY)
    CGWarpMouseCursorPosition(p); CGEvent(mouseEventSource: hid, mouseType: .mouseMoved, mouseCursorPosition: p, mouseButton: .left)!.post(tap: .cghidEventTap)
    print("  manual", AXUIElementSetAttributeValue(ax, "AXManualAccessibility" as CFString, kCFBooleanTrue).rawValue)
    let t1 = now(); for _ in 0..<14 { if let e = at(ax, p) { print("  +\(Int(now() - t1))ms", chain(e).prefix(3).map(desc).joined(separator: " < ")) }; ms(120) }
    guard let e = at(ax, p) else { continue }
    print("  url", chain(e).first(where: { role($0) == "AXWebArea" }).flatMap { attr($0, "AXURL") } ?? "nil" as CFString)
    DispatchQueue.main.sync { w.ignoresMouseEvents = true }; ms(60)
    func trace(_ label: String, _ n: Int, _ dy: Int32, _ wait: Double) {
      var log: [String] = []; let y0 = Int(pos(e)?.y ?? 0), s0 = now(); var sent = 0, last = ""; seen = (0, 0, 0)
      DispatchQueue.global().async { for _ in 0..<n { wheel(pid, wid, p, dy, "session"); sent += Int(dy); ms(16) } }
      while now() - s0 < wait { let y = full(e); if y != last { log.append("\(Int(now() - s0)):\(y)|\(y0 + sent)"); last = y }; ms(5) }
      print("  \(label) ms:lu+h|attendu", log.joined(separator: " ")); print("   moniteur", seen)
    }
    trace("lent", 20, -8, 900); trace("loin", 25, -40, 1300); trace("retour", 25, 40, 1300); trace("haut dépassé", 20, 40, 900)
    if let e2 = at(ax, p) { print("  hit après", desc(e2), desc(at(ax, p)!)) }
    // crans de souris
    let b = full(e); seen = (0, 0, 0)
    for _ in 0..<3 { CGEvent(scrollWheelEvent2Source: hid, units: .line, wheelCount: 1, wheel1: -3, wheel2: 0, wheel3: 0)!.post(tap: .cghidEventTap); ms(60) }; ms(900)
    print("  3 crans:", b, "→", full(e), "moniteur", seen)
    // geste de trackpad commencé sur le calque, relayé en pixels pendant que le calque s'efface
    DispatchQueue.main.sync { w.ignoresMouseEvents = false; own = (0, 0) }; ms(150)
    let c = full(e); seen = (0, 0, 0)
    for i in 0...20 {
      let g = CGEvent(scrollWheelEvent2Source: hid, units: .pixel, wheelCount: 1, wheel1: i == 20 ? 0 : -10, wheel2: 0, wheel3: 0)!
      g.setIntegerValueField(.scrollWheelEventIsContinuous, value: 1); g.setIntegerValueField(.scrollWheelEventScrollPhase, value: i == 0 ? 1 : (i == 20 ? 4 : 2)); g.post(tap: .cghidEventTap); ms(8)
      if i == 0 { DispatchQueue.main.sync { w.ignoresMouseEvents = true }; ms(40) }
      if i < 20 { wheel(pid, wid, p, -10, "session") }; ms(8)
    }
    ms(900); print("  trackpad+relais (200 voulus):", c, "→", full(e), "calque a reçu", own, "moniteur", seen)
    DispatchQueue.main.sync { w.orderOut(nil) }
  }
  exit(0)
}
app.run()
