import Foundation

extension Notification.Name {
  static let alarmStateChanged = Notification.Name("LearningAlarmStateChanged")
}

typealias AlarmRecord = [String: Any]

extension Dictionary where Key == String, Value == Any {
  var alarmID: String? { self["id"] as? String }
  var isEnabled: Bool { self["enabled"] as? Bool == true }
  /// 울렸지만 아직 문제를 풀지 않은 상태.
  var isPending: Bool { self["occurrenceId"] != nil }
  /// 문제를 풀었지만 앱이 아직 확인 처리하지 않은 상태. 재알람을 더 예약하지 않는다.
  var isFinished: Bool { self["finished"] as? Bool == true }
  var followUps: [String] { self["followUps"] as? [String] ?? [] }
  var weekdays: [Int] { self["weekdays"] as? [Int] ?? [] }
  func date(_ key: String) -> Date? {
    (self[key] as? NSNumber).map { Date(timeIntervalSince1970: $0.doubleValue / 1000) }
  }
}

extension Date {
  var milliseconds: Double { timeIntervalSince1970 * 1000 }
}

/// 예약한 알람과 울림 상태를 UserDefaults에 보관한다.
enum AlarmPersistence {
  private static let key = "learningAlarm.nativeAlarms"
  private static let lock = NSLock()
  /// 문제를 푼 직후 뒤늦게 실행된 정지 동작이 새 울림으로 기록되지 않게 하는 시간.
  private static let solvedGracePeriod: TimeInterval = 60
  /// 울린 뒤 이 시간 안에 앱을 열면 아직 풀지 않은 알람으로 본다.
  private static let missedAlarmWindow: TimeInterval = 60 * 60

  static func all() -> [AlarmRecord] {
    lock.lock()
    defer { lock.unlock() }
    return Array(read().values)
  }

  static func get(_ id: String) -> AlarmRecord? {
    all().first { $0.alarmID == id }
  }

  static func change(_ update: (inout [String: AlarmRecord]) -> Void) {
    lock.lock()
    var alarms = read()
    update(&alarms)
    UserDefaults.standard.set(alarms, forKey: key)
    lock.unlock()
    NotificationCenter.default.post(name: .alarmStateChanged, object: nil)
  }

  static func update(_ id: String, _ update: (inout AlarmRecord) -> Void) {
    change { alarms in
      guard var alarm = alarms[id] else { return }
      update(&alarm)
      alarms[id] = alarm
    }
  }

  static func pending() -> [AlarmRecord] {
    all().filter(\.isPending).sorted {
      let left = $0.date("triggeredAt") ?? .distantPast
      let right = $1.date("triggeredAt") ?? .distantPast
      return left == right ? ($0.alarmID ?? "") < ($1.alarmID ?? "") : left < right
    }
  }

  /// 시스템 알람이 멈췄음을 기록한다. 문제를 풀어 확인 처리할 때까지는 풀지 않은 상태로 남는다.
  static func stopped(_ id: String) {
    update(id) { alarm in
      if let solvedAt = alarm.date("solvedAt"), !alarm.isPending,
         Date().timeIntervalSince(solvedAt) < solvedGracePeriod { return }
      beginOccurrence(&alarm, at: Date(), state: "stopped")
    }
  }

  static func ringing(_ id: String) {
    guard let alarm = get(id), !alarm.isPending else { return }
    update(id) { beginOccurrence(&$0, at: Date(), state: "ringing") }
  }

  /// 전원 버튼 등으로 멈추면 정지 동작이 실행되지 않으므로, 울렸어야 할 시각으로 놓친 울림을 찾는다.
  static func recoverMissedOccurrences(now: Date = Date()) {
    for alarm in all() where alarm.isEnabled && !alarm.isPending {
      guard let id = alarm.alarmID, let firedAt = alarm.date("nextFireAt"), firedAt <= now else { continue }
      if now.timeIntervalSince(firedAt) < missedAlarmWindow {
        update(id) { beginOccurrence(&$0, at: firedAt, state: "stopped") }
      } else {
        update(id) { $0["nextFireAt"] = nextFireDate(of: $0, after: now)?.milliseconds }
      }
    }
  }

  /// 문제를 푼 알람을 다음 울림을 기다리는 상태로 되돌린다. 더 울리지 않을 알람은 지운다.
  static func solved(_ id: String) {
    change { alarms in
      guard var alarm = alarms[id] else { return }
      guard alarm.isEnabled else {
        alarms.removeValue(forKey: id)
        return
      }
      for key in ["occurrenceId", "triggeredAt", "followUps", "followUpsAt", "finished"] { alarm.removeValue(forKey: key) }
      alarm["state"] = "scheduled"
      alarm["pendingStop"] = false
      alarm["solvedAt"] = Date().milliseconds
      alarm["nextFireAt"] = nextFireDate(of: alarm)?.milliseconds
      alarms[id] = alarm
    }
  }

  static func nextFireDate(of alarm: AlarmRecord, after date: Date = Date()) -> Date? {
    guard let hour = alarm["hour"] as? Int, let minute = alarm["minute"] as? Int else { return nil }
    // JS 요일은 0(일)~6(토), Calendar 요일은 1(일)~7(토)이다.
    let candidates: [Int?] = alarm.weekdays.isEmpty ? [nil] : alarm.weekdays.map { $0 + 1 }
    return candidates.compactMap { weekday in
      Calendar.current.nextDate(
        after: date,
        matching: DateComponents(hour: hour, minute: minute, second: 0, weekday: weekday),
        matchingPolicy: .nextTime
      )
    }.min()
  }

  private static func beginOccurrence(_ alarm: inout AlarmRecord, at date: Date, state: String) {
    if !alarm.isPending {
      alarm["occurrenceId"] = UUID().uuidString.lowercased()
      alarm["triggeredAt"] = date.milliseconds
    }
    alarm["state"] = state
    alarm["pendingStop"] = state == "stopped"
    if alarm.weekdays.isEmpty { alarm["enabled"] = false }
  }

  private static func read() -> [String: AlarmRecord] {
    UserDefaults.standard.dictionary(forKey: key) as? [String: AlarmRecord] ?? [:]
  }
}
