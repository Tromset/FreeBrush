import Cocoa
let a = CommandLine.arguments
let src = CGEventSource(stateID: .hidSystemState)
func p(_ i: Int) -> CGPoint { CGPoint(x: Double(a[i])!, y: Double(a[i+1])!) }
func mouse(_ t: CGEventType, _ at: CGPoint) { CGEvent(mouseEventSource: src, mouseType: t, mouseCursorPosition: at, mouseButton: .left)!.post(tap: .cghidEventTap) }
func ms(_ n: Int) { usleep(useconds_t(n * 1000)) }
switch a[1] {
case "access": print("postevent", CGPreflightPostEventAccess(), "ax", AXIsProcessTrusted(), "screen", CGPreflightScreenCaptureAccess())
case "move": let e = p(2); let s = NSEvent.mouseLocation; let H = NSScreen.screens[0].frame.height
  for i in 1...10 { let k = Double(i)/10; mouse(.mouseMoved, CGPoint(x: s.x+(e.x-s.x)*k, y: (H-s.y)+(e.y-(H-s.y))*k)); ms(15) }
case "drag": let s = p(2), e = p(4); mouse(.mouseMoved, s); ms(60); mouse(.leftMouseDown, s); ms(30)
  for i in 1...20 { let k = Double(i)/20; mouse(.leftMouseDragged, CGPoint(x: s.x+(e.x-s.x)*k, y: s.y+(e.y-s.y)*k)); ms(12) }
  mouse(.leftMouseUp, e); ms(50)
case "wheel": // crans d'une souris : nombre, écart
  for _ in 0..<Int(a[2])! { CGEvent(scrollWheelEvent2Source: src, units: .line, wheelCount: 1, wheel1: -3, wheel2: 0, wheel3: 0)!.post(tap: .cghidEventTap); ms(Int(a[3])!) }
case "pad": // geste de trackpad, avec phases : nombre d'événements
  let n = Int(a[2])!
  for i in 0...n { let e = CGEvent(scrollWheelEvent2Source: src, units: .pixel, wheelCount: 1, wheel1: i == n ? 0 : -12, wheel2: 0, wheel3: 0)!
    e.setIntegerValueField(.scrollWheelEventIsContinuous, value: 1)
    e.setIntegerValueField(.scrollWheelEventScrollPhase, value: i == 0 ? 1 : (i == n ? 4 : 2)); e.post(tap: .cghidEventTap); ms(16) }
case "wins": let l = CGWindowListCopyWindowInfo([.optionOnScreenOnly], kCGNullWindowID) as! [[String: Any]]
  for w in l.prefix(14) { print(w["kCGWindowOwnerName"] ?? "", w["kCGWindowLayer"] ?? "", w["kCGWindowBounds"] ?? "") }
default: break }
