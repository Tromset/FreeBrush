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
func wheel(_ pid: pid_t, _ wid: Int, _ p: CGPoint, _ dy: Int32, _ mode: String) {
  let e = CGEvent(scrollWheelEvent2Source: src, units: .pixel, wheelCount: 2, wheel1: dy, wheel2: 0, wheel3: 0)!
  e.location = p
  e.setIntegerValueField(.scrollWheelEventIsContinuous, value: 1)
  if mode.contains("win") { e.setIntegerValueField(.mouseEventWindowUnderMousePointer, value: Int64(wid)); e.setIntegerValueField(.mouseEventWindowUnderMousePointerThatCanHandleThisEvent, value: Int64(wid)) }
  if mode.contains("pid") { e.postToPid(pid) } else { e.post(tap: .cgSessionEventTap) }
}
func js(_ app: String) -> String {
  let s = app == "Safari" ? "tell application \"Safari\" to do JavaScript \"''+scrollY\" in current tab of front window" : "tell application \"Google Chrome\" to execute active tab of front window javascript \"''+scrollY\""
  var err: NSDictionary?; return NSAppleScript(source: s)?.executeAndReturnError(&err).stringValue ?? "js?"
}
let args = CommandLine.arguments
let app = NSApplication.shared; app.setActivationPolicy(.accessory)
let scr = NSScreen.screens[0].frame
let w = NSWindow(contentRect: scr, styleMask: .borderless, backing: .buffered, defer: false)
w.level = .screenSaver; w.isOpaque = false; w.backgroundColor = NSColor(white: 0.5, alpha: 0.02); w.ignoresMouseEvents = false
w.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
DispatchQueue.global().async {
  for (name, bundle) in [("Google Chrome", "com.google.Chrome"), ("Safari", "com.apple.Safari"), ("TextEdit", "com.apple.TextEdit"), ("Finder", "com.apple.finder"), ("Code", "com.microsoft.VSCode")] {
    guard let ra = NSRunningApplication.runningApplications(withBundleIdentifier: bundle).first else { print("=== \(name) absent"); continue }
    ra.activate(options: []); ms(900)
    let pid = ra.processIdentifier, ax = AXUIElementCreateApplication(pid)
    guard let (wid, r) = wins(pid).first else { print("=== \(name) sans fenêtre"); continue }
    print("=== \(name) pid \(pid) win \(wid) \(r)")
    DispatchQueue.main.sync { w.orderFrontRegardless() }
    DispatchQueue.main.sync { NSApp.activate(ignoringOtherApps: true) }
    ms(300)
    let p = CGPoint(x: r.midX - 40, y: r.midY)
    AXUIElementSetMessagingTimeout(ax, 1)
    if let e = at(ax, p) { print("  avant réveil:", chain(e).map(desc).joined(separator: " < ")) }
    print("  manual", AXUIElementSetAttributeValue(ax, "AXManualAccessibility" as CFString, kCFBooleanTrue).rawValue)
    ms(1200)
    if let e = at(ax, p) { print("  +manual:", chain(e).prefix(4).map(desc).joined(separator: " < ")) }
    if name == "Google Chrome" || name == "Code" { print("  enhanced", AXUIElementSetAttributeValue(ax, "AXEnhancedUserInterface" as CFString, kCFBooleanTrue).rawValue); ms(1500) }
    guard let e = at(ax, p) else { continue }
    let ch = chain(e); print("  final:", ch.map(desc).joined(separator: " < "))
    let t0 = now(); for _ in 0..<50 { _ = pos(e) }; print("  lecture AX:", (now() - t0) / 50, "ms")
    for mode in ["pid", "pid+win"] {
      let a = ch.map { pos($0)?.y ?? .nan }; let ja = bundle.hasPrefix("com.apple.S") || name == "Google Chrome" ? js(name) : ""
      for _ in 0..<5 { wheel(pid, wid, p, -20, mode); ms(16) }
      ms(900)
      let b = ch.map { pos($0)?.y ?? .nan }; let jb = ja.isEmpty ? "" : js(name)
      print("  [\(mode)] 5×-20:", zip(a, b).map { "\($1 - $0)" }.joined(separator: " "), "js", ja, jb)
    }
    // retard : position lue toutes les ~5 ms pendant 30 crans de 8 px
    var log: [String] = []; let y0 = pos(e)?.y ?? 0, s0 = now(); var sent = 0, last = Double.nan
    DispatchQueue.global().async { for _ in 0..<30 { wheel(pid, wid, p, -8, "pid+win"); sent += 8; ms(16) } }
    while now() - s0 < 1100 { let y = Double((pos(e)?.y ?? 0) - y0); if y != last { log.append("\(Int(now() - s0))ms:\(Int(-y))/\(sent)"); last = y }; ms(4) }
    print("  retard (lu/envoyé):", log.joined(separator: " "))
    // fond vide et autres points
    for q in [CGPoint(x: r.maxX - 60, y: r.midY + 7), CGPoint(x: r.midX, y: r.maxY - 30), CGPoint(x: r.midX, y: r.minY + 20)] { if let e = at(ax, q) { print("  point \(Int(q.x)),\(Int(q.y)):", chain(e).prefix(5).map(desc).joined(separator: " < ")) } }
    DispatchQueue.main.sync { w.orderOut(nil) }
  }
  exit(0)
}
app.run()
