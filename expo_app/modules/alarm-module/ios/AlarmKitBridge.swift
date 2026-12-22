import Foundation
#if canImport(AlarmKit)
import ActivityKit
import AlarmKit
import AppIntents
import SwiftUI

@available(iOS 26.0, *)
struct StudyAlarmMetadata: AlarmMetadata {}

/// 시스템 알람의 정지 버튼. 알람을 끝내지 않고 앱을 열며, 문제를 풀지 않으면 다시 울리게 한다.
@available(iOS 26.0, *)
struct StudyAlarmStopIntent: LiveActivityIntent {
  static var title: LocalizedStringResource = "Solve"
  static var openAppWhenRun: Bool = true

  @Parameter(title: "Alarm ID")
  var alarmID: String

  init() { alarmID = "" }
  init(alarmID: String) { self.alarmID = alarmID }

  func perform() async throws -> some IntentResult {
    AlarmPersistence.stopped(alarmID)
    if AlarmPersistence.get(alarmID)?.isPending == true {
      await AlarmKitBridge.postponeFollowUps(alarmID)
    }
    return .result()
  }
}

/// AlarmKit 예약을 관리한다.
///
/// iOS에서는 시스템 알람의 정지를 막을 수 없고, 전원·음량 버튼으로 멈추면 앱에 알려 주지도 않는다.
/// 그래서 재알람(follow-up)을 미리 예약해 두고 문제를 풀었을 때만 취소한다.
@available(iOS 26.0, *)
enum AlarmKitBridge {
  private static let followUpCount = 5
  private static let followUpInterval: TimeInterval = 60
  /// 앱이 살아 있는 동안 계속 미루므로 InAppRinger.heartbeatInterval보다 길어야 한다.
  private static let followUpDelay: TimeInterval = 30
  /// 앱을 종료한 뒤 다시 울리기까지의 시간. 예약이 끝나기 전에 지나지 않을 만큼만 둔다.
  private static let terminationDelay: TimeInterval = 5
  private static let terminationTimeout: TimeInterval = 3

  // JS 숫자는 Expo에서 Double로 전달될 수 있어 정수 값으로 변환한다.
  static func integer(_ value: Any?) -> Int? {
    if let value = value as? Int { return value }
    if let number = value as? NSNumber, CFGetTypeID(number) != CFBooleanGetTypeID() {
      let double = number.doubleValue
      return double.rounded() == double && abs(double) < 1_000_000 ? Int(double) : nil
    }
    if let double = value as? Double, double.rounded() == double, abs(double) < 1_000_000 {
      return Int(double)
    }
    return nil
  }

  static func integers(_ value: Any?) -> [Int]? {
    guard let items = value as? [Any] else { return nil }
    let result = items.compactMap { integer($0) }
    return result.count == items.count ? result : nil
  }

  // MARK: - 예약

  static func sync(_ alarms: [[String: Any]]) async throws {
    let ids = Set(alarms.compactMap { ($0["id"] as? String)?.lowercased() })
    guard ids.count == alarms.count else { throw AlarmError.invalidAlarm }
    AlarmPersistence.recoverMissedOccurrences()
    try cancelMissing(keeping: ids)
    for alarm in alarms { try await schedule(alarm) }
    await scheduleNextFollowUps()
  }

  static func cancelMissing(keeping ids: Set<String>) throws {
    for alarm in AlarmPersistence.all() where alarm.isEnabled {
      if let id = alarm.alarmID, !ids.contains(id) { try cancel(id) }
    }
  }

  static func schedule(_ input: [String: Any], restoring: Bool = false) async throws {
    guard let id = (input["id"] as? String)?.lowercased(), let uuid = UUID(uuidString: id),
          let hour = integer(input["hour"]), (0...23).contains(hour),
          let minute = integer(input["minute"]), (0...59).contains(minute),
          let days = integers(input["weekdays"]), Set(days).count == days.count,
          days.allSatisfy({ (0...6).contains($0) }),
          let title = input["title"] as? String else { throw AlarmError.invalidAlarm }
    let sound = RingSettings(input)
    let requested: AlarmRecord = [
      "id": id, "title": title, "hour": hour, "minute": minute, "weekdays": days,
      "soundType": sound.soundType, "soundVolume": sound.soundVolume,
      "vibrationStrength": sound.vibrationStrength,
      "labels": input["labels"] as? [String: String] ?? [:],
    ]
    let previous = AlarmPersistence.get(id)
    let unchanged = previous.map { previous in
      requested.allSatisfy { key, value in (previous[key] as? NSObject) == (value as? NSObject) }
    } ?? false
    if !restoring && unchanged && previous?.isPending == true { return }

    let existing = try AlarmManager.shared.alarms.first { $0.id == uuid }
    if existing?.state == .alerting || (unchanged && existing != nil) { return }
    if existing != nil { try AlarmManager.shared.cancel(id: uuid) }

    var record = (previous ?? ["state": "scheduled", "pendingStop": false])
      .merging(requested) { _, new in new }
    record["enabled"] = true
    record["nextFireAt"] = nextFireMilliseconds(of: record)
    do {
      let time = Alarm.Schedule.Relative.Time(hour: hour, minute: minute)
      let repeats: Alarm.Schedule.Relative.Recurrence = days.isEmpty ? .never : .weekly(days.map(weekday))
      try await register(uuid, for: record, schedule: .relative(.init(time: time, repeats: repeats)))
      record["registered"] = true
      AlarmPersistence.change { $0[id] = record }
    } catch {
      if existing != nil, let previous = previous, !restoring {
        await restore(previous)
      } else {
        record["registered"] = false
        AlarmPersistence.change { $0[id] = record }
      }
      throw error
    }
  }

  /// 아직 풀지 않은 알람은 반복만 멈추고, 울림은 문제를 풀 때까지 유지한다.
  static func cancel(_ id: String) throws {
    guard let uuid = UUID(uuidString: id) else { throw AlarmError.invalidAlarm }
    if try AlarmManager.shared.alarms.contains(where: { $0.id == uuid }) {
      try AlarmManager.shared.cancel(id: uuid)
    }
    if AlarmPersistence.get(id)?.isPending == true {
      AlarmPersistence.update(id) { $0["enabled"] = false }
      return
    }
    cancelFollowUps(id)
    AlarmPersistence.change { _ = $0.removeValue(forKey: id) }
  }

  private static func restore(_ previous: AlarmRecord) async {
    do {
      try await schedule(previous, restoring: true)
    } catch {
      NSLog("LearningAlarm: could not restore the previous alarm: %@", String(describing: error))
    }
  }

  private static func register(_ uuid: UUID, for alarm: AlarmRecord, schedule: Alarm.Schedule) async throws {
    guard let id = alarm.alarmID else { throw AlarmError.invalidAlarm }
    let sound = RingSettings(alarm)
    let file = try AlarmTone.writeFile(
      name: "learning-alarm-\(id)", type: sound.soundType, volume: sound.soundVolume
    )
    let configuration = AlarmManager.AlarmConfiguration.alarm(
      schedule: schedule,
      attributes: AlarmAttributes(
        presentation: AlarmPresentation(alert: makeAlert(for: alarm)),
        metadata: StudyAlarmMetadata(),
        tintColor: .blue
      ),
      stopIntent: StudyAlarmStopIntent(alarmID: id),
      sound: .named(file.lastPathComponent)
    )
    _ = try await AlarmManager.shared.schedule(id: uuid, configuration: configuration)
  }

  private static func makeAlert(for alarm: AlarmRecord) -> AlarmPresentation.Alert {
    let title = LocalizedStringResource(stringLiteral: alarm["title"] as? String ?? "")
    if #available(iOS 26.1, *) { return AlarmPresentation.Alert(title: title) }
    let solve = (alarm["labels"] as? [String: String])?["solve"] ?? "Solve"
    return AlarmPresentation.Alert(
      title: title,
      stopButton: AlarmButton(
        text: LocalizedStringResource(stringLiteral: solve), textColor: .white, systemImageName: "pencil"
      )
    )
  }

  private static func weekday(_ day: Int) -> Locale.Weekday {
    let weekdays: [Locale.Weekday] = [.sunday, .monday, .tuesday, .wednesday, .thursday, .friday, .saturday]
    return weekdays[day]
  }

  private static func nextFireMilliseconds(of alarm: AlarmRecord) -> Double? {
    AlarmPersistence.nextFireDate(of: alarm)?.milliseconds
  }

  // MARK: - 재알람

  /// 예약 개수에 제한이 있어 가장 먼저 울릴 알람에만 재알람을 걸어 둔다.
  /// 알람이 울리면 앱을 열어야 하므로, 그때마다 다음 알람으로 옮겨진다.
  private static func scheduleNextFollowUps() async {
    let waiting = AlarmPersistence.all().filter { $0.isEnabled && !$0.isPending }
    let next = waiting.min {
      ($0.date("nextFireAt") ?? .distantFuture) < ($1.date("nextFireAt") ?? .distantFuture)
    }
    for alarm in waiting where alarm.alarmID != next?.alarmID {
      if let id = alarm.alarmID { cancelFollowUps(id) }
    }
    guard let next = next, let id = next.alarmID, let fireDate = next.date("nextFireAt") else { return }
    let firstFollowUp = fireDate.addingTimeInterval(followUpInterval)
    if next.date("followUpsAt") == firstFollowUp { return }
    await scheduleFollowUps(id, from: firstFollowUp)
  }

  /// 재알람을 지금부터 잠시 뒤로 미룬다. 앱이 종료되어 더 미루지 못하면 그때 울린다.
  static func postponeFollowUps(_ id: String) async {
    guard let alarm = AlarmPersistence.get(id), alarm.isPending, !alarm.isFinished else { return }
    await scheduleFollowUps(id, from: Date().addingTimeInterval(followUpDelay))
  }

  /// 앱이 종료되기 직전에 메인 스레드에서 부른다. 앱 안의 울림이 끊기므로 시스템 알람을 곧바로 울린다.
  /// 이미 예약한 재알람은 이 예약이 실패할 때를 위해 그대로 둔다.
  static func ringAfterTermination(_ id: String) {
    guard let alarm = AlarmPersistence.get(id), alarm.isPending, !alarm.isFinished else { return }
    let uuid = UUID()
    // 저장 알림은 메인 큐를 기다리므로, 메인 스레드를 막기 전에 저장을 마쳐야 한다.
    AlarmPersistence.update(id) { $0["followUps"] = $0.followUps + [uuid.uuidString.lowercased()] }
    let done = DispatchSemaphore(value: 0)
    Task.detached {
      defer { done.signal() }
      guard let alarm = AlarmPersistence.get(id) else { return }
      do {
        try await register(uuid, for: alarm, schedule: .fixed(Date().addingTimeInterval(terminationDelay)))
      } catch {
        NSLog("LearningAlarm: could not schedule the termination alarm: %@", String(describing: error))
      }
    }
    // 예약을 마치기 전에 프로세스가 끝나지 않도록 잠시 기다린다.
    _ = done.wait(timeout: .now() + terminationTimeout)
  }

  private static func scheduleFollowUps(_ id: String, from date: Date) async {
    cancelFollowUps(id)
    guard let alarm = AlarmPersistence.get(id) else { return }
    let uuids = (0..<followUpCount).map { _ in UUID() }
    // 예약하는 도중에 문제를 풀어도 취소할 수 있도록 ID를 먼저 저장한다.
    AlarmPersistence.update(id) {
      $0["followUps"] = uuids.map { $0.uuidString.lowercased() }
      $0["followUpsAt"] = date.milliseconds
    }
    for (index, uuid) in uuids.enumerated() {
      let fireDate = date.addingTimeInterval(Double(index) * followUpInterval)
      do {
        try await register(uuid, for: alarm, schedule: .fixed(fireDate))
      } catch {
        NSLog("LearningAlarm: could not schedule a follow-up: %@", String(describing: error))
        return
      }
      let stillNeeded = AlarmPersistence.get(id)?.followUps.contains(uuid.uuidString.lowercased()) == true
      if !stillNeeded {
        try? AlarmManager.shared.cancel(id: uuid)
        return
      }
    }
  }

  private static func cancelFollowUps(_ id: String) {
    guard let followUps = AlarmPersistence.get(id)?.followUps, !followUps.isEmpty else { return }
    for uuid in followUps.compactMap(UUID.init(uuidString:)) {
      try? AlarmManager.shared.cancel(id: uuid)
    }
    AlarmPersistence.update(id) {
      $0.removeValue(forKey: "followUps")
      $0.removeValue(forKey: "followUpsAt")
    }
  }

  // MARK: - 울림

  /// 시스템 알람을 멈추고 앱 안의 울림에 넘긴다.
  static func handOverToApp(_ id: String) async {
    stopAlerting(id)
    await postponeFollowUps(id)
  }

  /// 문제를 풀었을 때만 호출한다.
  static func finish(_ id: String) {
    stopAlerting(id)
    AlarmPersistence.stopped(id)
    AlarmPersistence.update(id) { $0["finished"] = true }
    cancelFollowUps(id)
  }

  static func updateStates(_ current: [Alarm]) {
    let alerting = Set(current.filter { $0.state == .alerting }.map { $0.id.uuidString.lowercased() })
    if alerting.isEmpty { return }
    for alarm in AlarmPersistence.all() {
      guard let id = alarm.alarmID else { continue }
      if alerting.contains(id) || !alerting.isDisjoint(with: alarm.followUps) { AlarmPersistence.ringing(id) }
    }
  }

  static func refreshStates() throws {
    updateStates(try AlarmManager.shared.alarms)
    AlarmPersistence.recoverMissedOccurrences()
  }

  private static func stopAlerting(_ id: String) {
    let ids = Set([id] + (AlarmPersistence.get(id)?.followUps ?? []))
    let alarms = (try? AlarmManager.shared.alarms) ?? []
    for alarm in alarms where alarm.state == .alerting && ids.contains(alarm.id.uuidString.lowercased()) {
      try? AlarmManager.shared.stop(id: alarm.id)
    }
  }
}
#endif
