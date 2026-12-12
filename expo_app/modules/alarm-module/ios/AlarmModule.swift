import ExpoModulesCore
import Foundation
import AVFoundation
#if canImport(AlarmKit)
import ActivityKit
import AlarmKit
import AppIntents
import SwiftUI
#endif

private let alarmChanged = Notification.Name("LearningAlarmStateChanged")

private enum AlarmPersistence {
  private static let key = "learningAlarm.nativeAlarms"
  private static let lock = NSLock()

  static func all() -> [[String: Any]] {
    lock.lock()
    defer { lock.unlock() }
    return Array((UserDefaults.standard.dictionary(forKey: key) as? [String: [String: Any]] ?? [:]).values)
  }

  static func change(_ update: (inout [String: [String: Any]]) -> Void) {
    lock.lock()
    var alarms = UserDefaults.standard.dictionary(forKey: key) as? [String: [String: Any]] ?? [:]
    update(&alarms)
    UserDefaults.standard.set(alarms, forKey: key)
    lock.unlock()
    NotificationCenter.default.post(name: alarmChanged, object: nil)
  }

  static func stopped(_ id: String) {
    change { alarms in
      guard var alarm = alarms[id] else { return }
      if alarm["occurrenceId"] == nil {
        alarm["occurrenceId"] = UUID().uuidString.lowercased()
        alarm["triggeredAt"] = Date().timeIntervalSince1970 * 1000
      }

      alarm["state"] = "stopped"
      alarm["pendingStop"] = true
      if (alarm["weekdays"] as? [Int] ?? []).isEmpty { alarm["enabled"] = false }
      alarms[id] = alarm
    }
  }

  static func ensurePendingIDs() {
    let missing = all().contains {
      ($0["state"] as? String == "ringing" || $0["pendingStop"] as? Bool == true) && $0["occurrenceId"] == nil
    }
    if !missing { return }
    change { alarms in
      for (id, var alarm) in alarms {
        if (alarm["state"] as? String == "ringing" || alarm["pendingStop"] as? Bool == true),
           alarm["occurrenceId"] == nil {
          alarm["occurrenceId"] = UUID().uuidString.lowercased()
          alarm["triggeredAt"] = Date().timeIntervalSince1970 * 1000
          alarms[id] = alarm
        }
      }
    }
  }
}

#if canImport(AlarmKit)
@available(iOS 26.0, *)
private struct StudyAlarmMetadata: AlarmMetadata {}

@available(iOS 26.0, *)
struct StudyAlarmStopIntent: LiveActivityIntent {
  static var title: LocalizedStringResource = "학습 알람 끄기"
  static var openAppWhenRun: Bool = true

  @Parameter(title: "Alarm ID")
  var alarmID: String

  init() { alarmID = "" }
  init(alarmID: String) { self.alarmID = alarmID }

  func perform() async throws -> some IntentResult {
    AlarmPersistence.stopped(alarmID.lowercased())
    return .result()
  }
}

@available(iOS 26.0, *)
private enum AlarmKitBridge {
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

  private static func appendUInt16(_ value: UInt16, to data: inout Data) {
    data.append(UInt8(value & 0xff))
    data.append(UInt8((value >> 8) & 0xff))
  }

  private static func appendUInt32(_ value: UInt32, to data: inout Data) {
    data.append(UInt8(value & 0xff))
    data.append(UInt8((value >> 8) & 0xff))
    data.append(UInt8((value >> 16) & 0xff))
    data.append(UInt8((value >> 24) & 0xff))
  }

  private static func writeSoundFile(id: String, type: String, volume: Int) throws -> URL {
    let sampleRate = 22_050
    let duration = 4
    let sampleCount = sampleRate * duration
    let sampleDataSize = sampleCount * 2
    var data = Data(capacity: 44 + sampleDataSize)
    data.append(contentsOf: "RIFF".utf8)
    appendUInt32(UInt32(36 + sampleDataSize), to: &data)
    data.append(contentsOf: "WAVEfmt ".utf8)
    appendUInt32(16, to: &data)
    appendUInt16(1, to: &data)
    appendUInt16(1, to: &data)
    appendUInt32(UInt32(sampleRate), to: &data)
    appendUInt32(UInt32(sampleRate * 2), to: &data)
    appendUInt16(2, to: &data)
    appendUInt16(16, to: &data)
    data.append(contentsOf: "data".utf8)
    appendUInt32(UInt32(sampleDataSize), to: &data)

    let notes = [659.25, 783.99, 987.77, 783.99, 659.25, 523.25]
    let amplitude = 0.8 * Double(volume) / 100
    for index in 0..<sampleCount {
      let time = Double(index) / Double(sampleRate)
      var frequency = 0.0
      var tonePosition = 0.0
      var toneDuration = 0.0

      switch type {
      case "notification":
        let phase = time.truncatingRemainder(dividingBy: 0.5)
        if phase < 0.14 {
          frequency = 880
          tonePosition = phase
          toneDuration = 0.14
        }
      case "ringtone":
        let phase = time.truncatingRemainder(dividingBy: 1.2)
        let notePosition = phase.truncatingRemainder(dividingBy: 0.2)
        if notePosition < 0.16 {
          frequency = notes[Int(phase / 0.2) % notes.count]
          tonePosition = notePosition
          toneDuration = 0.16
        }
      default:
        let phase = time.truncatingRemainder(dividingBy: 0.8)
        if phase < 0.3 {
          frequency = phase < 0.15 ? 880 : 660
          tonePosition = phase.truncatingRemainder(dividingBy: 0.15)
          toneDuration = 0.15
        }
      }

      var envelope = 0.0
      if frequency > 0 {
        envelope = min(1, min(tonePosition / 0.01, (toneDuration - tonePosition) / 0.02))
      }
      let value = sin(2 * Double.pi * frequency * time) * amplitude * envelope
      let sample = Int16((value * Double(Int16.max)).rounded())
      appendUInt16(UInt16(bitPattern: sample), to: &data)
    }

    let name = "learning-alarm-\(id).wav"
    let library = try FileManager.default.url(
      for: .libraryDirectory, in: .userDomainMask, appropriateFor: nil, create: true
    )
    let sounds = library.appendingPathComponent("Sounds", isDirectory: true)
    try FileManager.default.createDirectory(at: sounds, withIntermediateDirectories: true)
    let fileURL = sounds.appendingPathComponent(name)
    try data.write(to: fileURL, options: .atomic)
    return fileURL
  }

  static func makePreviewPlayer(type: String, volume: Int) throws -> AVAudioPlayer {
    guard ["alarm", "notification", "ringtone"].contains(type), (0...100).contains(volume) else {
      throw NSError(domain: "AlarmModule", code: 1, userInfo: [NSLocalizedDescriptionKey: "Invalid preview settings"])
    }
    let fileURL = try writeSoundFile(id: "preview", type: type, volume: volume)
    let player = try AVAudioPlayer(contentsOf: fileURL)
    guard player.prepareToPlay() else {
      throw NSError(domain: "AlarmModule", code: 2, userInfo: [NSLocalizedDescriptionKey: "Could not prepare sound preview"])
    }
    return player
  }

  static func schedule(_ input: [String: Any], restoring: Bool = false) async throws {
    guard let id = input["id"] as? String, let uuid = UUID(uuidString: id),
          let hour = integer(input["hour"]), (0...23).contains(hour),
          let minute = integer(input["minute"]), (0...59).contains(minute),
          let days = integers(input["weekdays"]), Set(days).count == days.count,
          days.allSatisfy({ (0...6).contains($0) }),
          let title = input["title"] as? String else {
      throw NSError(domain: "AlarmModule", code: 1, userInfo: [NSLocalizedDescriptionKey: "Invalid alarm"])
    }
    let key = id.lowercased()
    let requestedSoundType = input["soundType"] as? String ?? "alarm"
    let soundType = ["alarm", "notification", "ringtone"].contains(requestedSoundType)
      ? requestedSoundType
      : "alarm"
    let soundVolume = min(max(integer(input["soundVolume"]) ?? 100, 0), 100)
    let previous = AlarmPersistence.all().first { $0["id"] as? String == key }
    let same = (previous?["hour"] as? Int) == hour &&
      (previous?["minute"] as? Int) == minute &&
      (previous?["weekdays"] as? [Int]) == days &&
      (previous?["title"] as? String) == title &&
      ((previous?["soundType"] as? String) ?? "alarm") == soundType &&
      ((previous?["soundVolume"] as? Int) ?? 100) == soundVolume &&
      (previous?["soundFileVersion"] as? Int) == 1
    if !restoring && same && ((previous?["pendingStop"] as? Bool) == true ||
                (previous?["state"] as? String) == "ringing") { return }
    let existing = try AlarmManager.shared.alarms.first { $0.id == uuid }
    if existing?.state == .alerting { return }
    if same && existing != nil { return }
    let soundFileURL = try writeSoundFile(id: key, type: soundType, volume: soundVolume)
    let soundFileName = soundFileURL.lastPathComponent
    if existing != nil { try AlarmManager.shared.cancel(id: uuid) }

    let weekdays: [Locale.Weekday] = days.map { day in
      switch day {
      case 0: return .sunday
      case 1: return .monday
      case 2: return .tuesday
      case 3: return .wednesday
      case 4: return .thursday
      case 5: return .friday
      default: return .saturday
      }
    }
    let time = Alarm.Schedule.Relative.Time(hour: hour, minute: minute)
    let schedule = Alarm.Schedule.relative(.init(
      time: time, repeats: weekdays.isEmpty ? .never : .weekly(weekdays)
    ))
    let label = LocalizedStringResource(stringLiteral: title)
    let alert: AlarmPresentation.Alert
    if #available(iOS 26.1, *) {
      alert = AlarmPresentation.Alert(title: label)
    } else {
      alert = AlarmPresentation.Alert(
        title: label,
        stopButton: AlarmButton(text: "알람 끄기", textColor: .white, systemImageName: "stop.fill")
      )
    }
    let attributes = AlarmAttributes(
      presentation: AlarmPresentation(alert: alert),
      metadata: StudyAlarmMetadata(),
      tintColor: .blue
    )
    let configuration = AlarmManager.AlarmConfiguration.alarm(
      schedule: schedule,
      attributes: attributes,
      stopIntent: StudyAlarmStopIntent(alarmID: key),
      sound: .named(soundFileName)
    )
    do {
      _ = try await AlarmManager.shared.schedule(id: uuid, configuration: configuration)
    } catch {
      let schedulingError = error
      if existing != nil, let previous = previous {
        do {
          try await Self.schedule(previous, restoring: true)
        } catch {
          NSLog("LearningAlarm: could not restore the previous alarm after scheduling failed: %@", String(describing: error))
          AlarmPersistence.change { alarms in
            var failed = previous
            failed["registered"] = false
            alarms[key] = failed
          }
        }
      } else {
        AlarmPersistence.change { alarms in
          alarms[key] = [
            "id": key, "title": title, "hour": hour, "minute": minute,
            "weekdays": days, "enabled": true, "state": "scheduled",
            "pendingStop": false, "registered": false,
            "soundType": soundType, "soundVolume": soundVolume, "soundFileVersion": 1
          ]
        }
      }
      throw schedulingError
    }
    AlarmPersistence.change { alarms in
      alarms[key] = [
        "id": key, "title": title, "hour": hour, "minute": minute,
        "weekdays": days, "enabled": true,
        "state": previous?["state"] as? String ?? "scheduled",
        "pendingStop": previous?["pendingStop"] as? Bool ?? false,
        "registered": true, "soundType": soundType, "soundVolume": soundVolume,
        "soundFileVersion": 1
      ]
    }
  }

  static func cancel(_ id: String) throws {
    guard let uuid = UUID(uuidString: id) else {
      throw NSError(domain: "AlarmModule", code: 1, userInfo: [NSLocalizedDescriptionKey: "Invalid alarm ID"])
    }
    let existing = try AlarmManager.shared.alarms.first { $0.id == uuid }
    if existing?.state == .alerting {
      AlarmPersistence.change { alarms in
        guard var alarm = alarms[id.lowercased()] else { return }
        alarm["enabled"] = false
        alarm["cancelAfterStop"] = true
        alarms[id.lowercased()] = alarm
      }
      try AlarmManager.shared.stop(id: uuid)
      if try AlarmManager.shared.alarms.contains(where: { $0.id == uuid }) {
        try AlarmManager.shared.cancel(id: uuid)
      }
      AlarmPersistence.change { alarms in _ = alarms.removeValue(forKey: id.lowercased()) }
      return
    }
    if existing != nil {
      try AlarmManager.shared.cancel(id: uuid)
    }
    AlarmPersistence.change { alarms in
      guard var alarm = alarms[id.lowercased()] else { return }
      alarm["enabled"] = false
      if alarm["cancelAfterStop"] as? Bool == true || alarm["state"] as? String == "scheduled" {
        alarms.removeValue(forKey: id.lowercased())
      }
      else { alarms[id.lowercased()] = alarm }
    }
  }

  static func stop(_ id: String) throws {
    guard let uuid = UUID(uuidString: id) else {
      throw NSError(domain: "AlarmModule", code: 1, userInfo: [NSLocalizedDescriptionKey: "Invalid alarm ID"])
    }
    let alerting = try AlarmManager.shared.alarms.contains { $0.id == uuid && $0.state == .alerting }
    if alerting {
      try AlarmManager.shared.stop(id: uuid)
    }
    if alerting || AlarmPersistence.all().contains(where: {
      $0["id"] as? String == id.lowercased() && $0["state"] as? String == "ringing"
    }) {
      AlarmPersistence.stopped(id.lowercased())
    }
  }

  static func updateStates(_ current: [Alarm]) {
    let alerting = Set(current.filter { $0.state == .alerting }.map { $0.id.uuidString.lowercased() })
    let needsUpdate = AlarmPersistence.all().contains {
      guard let id = $0["id"] as? String else { return false }
      return alerting.contains(id) && $0["state"] as? String != "ringing" && $0["pendingStop"] as? Bool != true
    }
    if !needsUpdate { return }
    AlarmPersistence.change { alarms in
      for id in alerting {
        guard var alarm = alarms[id], alarm["pendingStop"] as? Bool != true else { continue }
        if alarm["occurrenceId"] == nil {
          alarm["occurrenceId"] = UUID().uuidString.lowercased()
          alarm["triggeredAt"] = Date().timeIntervalSince1970 * 1000
        }
        alarm["state"] = "ringing"
        alarms[id] = alarm
      }
    }
  }
}
#endif

private final class AlarmPreviewPlayerDelegate: NSObject, AVAudioPlayerDelegate {
  private let onFinish: (AVAudioPlayer, Bool) -> Void

  init(onFinish: @escaping (AVAudioPlayer, Bool) -> Void) {
    self.onFinish = onFinish
  }

  func audioPlayerDidFinishPlaying(_ player: AVAudioPlayer, successfully flag: Bool) {
    onFinish(player, flag)
  }
}

public final class AlarmModule: Module {
  private var observer: NSObjectProtocol?
  private var updates: Task<Void, Never>?
  private var previewPlayer: AVAudioPlayer?
  private lazy var previewPlayerDelegate = AlarmPreviewPlayerDelegate { [weak self] player, flag in
    self?.audioPlayerDidFinishPlaying(player, successfully: flag)
  }
  private var previousPreviewAudioSession: (
    category: AVAudioSession.Category,
    mode: AVAudioSession.Mode,
    options: AVAudioSession.CategoryOptions
  )?

  private func stopSoundPreview() {
    previewPlayer?.stop()
    previewPlayer = nil
    guard let previous = previousPreviewAudioSession else { return }
    previousPreviewAudioSession = nil

    let session = AVAudioSession.sharedInstance()
    do {
      try session.setActive(false, options: .notifyOthersOnDeactivation)
      try session.setCategory(previous.category, mode: previous.mode, options: previous.options)
    } catch {
      NSLog("LearningAlarm: could not restore the audio session after preview: %@", String(describing: error))
    }
  }

  public func audioPlayerDidFinishPlaying(_ player: AVAudioPlayer, successfully flag: Bool) {
    guard previewPlayer === player else { return }
    stopSoundPreview()
  }

  public func definition() -> ModuleDefinition {
    Name("AlarmModule")
    Events("onAlarmStateChanged")

    OnCreate {
      self.observer = NotificationCenter.default.addObserver(
        forName: alarmChanged, object: nil, queue: .main
      ) { [weak self] _ in self?.sendEvent("onAlarmStateChanged", [:]) }
      #if canImport(AlarmKit)
      if #available(iOS 26.0, *) {
        self.updates = Task {
          for await alarms in AlarmManager.shared.alarmUpdates {
            if Task.isCancelled { break }
            AlarmKitBridge.updateStates(alarms)
          }
        }
      }
      #endif
    }
    OnDestroy {
      self.updates?.cancel()
      self.stopSoundPreview()
      if let observer = self.observer { NotificationCenter.default.removeObserver(observer) }
    }

    AsyncFunction("getPermissions") { () -> [String: Bool] in
      #if canImport(AlarmKit)
      if #available(iOS 26.0, *) {
        let allowed = AlarmManager.shared.authorizationState == .authorized
        return ["supported": true, "exactAlarm": allowed, "notifications": allowed, "fullScreen": allowed]
      }
      #endif
      return ["supported": false, "exactAlarm": false, "notifications": false, "fullScreen": false]
    }
    AsyncFunction("requestPermissions") { () async throws in
      #if canImport(AlarmKit)
      if #available(iOS 26.0, *) { _ = try await AlarmManager.shared.requestAuthorization() }
      #endif
    }
    AsyncFunction("openFullScreenSettings") { }
    AsyncFunction("previewSound") { (soundType: String, soundVolume: Int) throws in
      #if canImport(AlarmKit)
      if #available(iOS 26.0, *) {
        self.stopSoundPreview()
        let session = AVAudioSession.sharedInstance()
        self.previousPreviewAudioSession = (
          session.category, session.mode, session.categoryOptions
        )
        do {
          try session.setCategory(.playback, mode: .default, options: [.mixWithOthers])
          try session.setActive(true)
          let player = try AlarmKitBridge.makePreviewPlayer(type: soundType, volume: soundVolume)
          player.delegate = self.previewPlayerDelegate
          guard player.play() else {
            throw NSError(domain: "AlarmModule", code: 2, userInfo: [NSLocalizedDescriptionKey: "Could not play sound preview"])
          }
          self.previewPlayer = player
          return
        } catch {
          self.stopSoundPreview()
          throw error
        }
      }
      #endif
      throw NSError(domain: "AlarmModule", code: 2, userInfo: [NSLocalizedDescriptionKey: "AlarmKit unavailable"])
    }
    AsyncFunction("scheduleAlarm") { (alarm: [String: Any]) async throws in
      #if canImport(AlarmKit)
      if #available(iOS 26.0, *) { try await AlarmKitBridge.schedule(alarm); return }
      #endif
      throw NSError(domain: "AlarmModule", code: 2, userInfo: [NSLocalizedDescriptionKey: "AlarmKit unavailable"])
    }
    AsyncFunction("cancelAlarm") { (id: String) throws in
      #if canImport(AlarmKit)
      if #available(iOS 26.0, *) { try AlarmKitBridge.cancel(id); return }
      #endif
      throw NSError(domain: "AlarmModule", code: 2, userInfo: [NSLocalizedDescriptionKey: "AlarmKit unavailable"])
    }
    AsyncFunction("stopRinging") { (id: String) throws in
      #if canImport(AlarmKit)
      if #available(iOS 26.0, *) { try AlarmKitBridge.stop(id); return }
      #endif
      throw NSError(domain: "AlarmModule", code: 2, userInfo: [NSLocalizedDescriptionKey: "AlarmKit unavailable"])
    }
    AsyncFunction("stopOccurrence") { (id: String, occurrenceId: String) throws in
      #if canImport(AlarmKit)
      if #available(iOS 26.0, *) {
        AlarmPersistence.ensurePendingIDs()
        guard let alarm = AlarmPersistence.all().first(where: { $0["id"] as? String == id.lowercased() }),
              alarm["occurrenceId"] as? String == occurrenceId else {
          throw NSError(domain: "AlarmModule", code: 3, userInfo: [NSLocalizedDescriptionKey: "Alarm occurrence is no longer active"])
        }
        try AlarmKitBridge.stop(id)
        return
      }
      #endif
      throw NSError(domain: "AlarmModule", code: 2, userInfo: [NSLocalizedDescriptionKey: "AlarmKit unavailable"])
    }
    AsyncFunction("acknowledgeStop") { (id: String) throws in
      #if canImport(AlarmKit)
      if #available(iOS 26.0, *),
         AlarmPersistence.all().first(where: { $0["id"] as? String == id.lowercased() })?["cancelAfterStop"] as? Bool == true {
        try AlarmKitBridge.cancel(id)
      }
      #endif
      AlarmPersistence.change { alarms in
        let key = id.lowercased()
        guard var alarm = alarms[key] else { return }
        alarm["pendingStop"] = false
        alarm.removeValue(forKey: "occurrenceId")
        alarm.removeValue(forKey: "triggeredAt")
        if alarm["enabled"] as? Bool == true { alarm["state"] = "scheduled"; alarms[key] = alarm }
        else { alarms.removeValue(forKey: key) }
      }
    }
    AsyncFunction("getScheduledAlarms") {
      AlarmPersistence.all().filter { $0["enabled"] as? Bool == true }
    }
    AsyncFunction("getRingingAlarm") { () throws -> [String: Any]? in
      #if canImport(AlarmKit)
      if #available(iOS 26.0, *) { AlarmKitBridge.updateStates(try AlarmManager.shared.alarms) }
      #endif
      return AlarmPersistence.all().first {
        $0["state"] as? String == "ringing" || $0["pendingStop"] as? Bool == true
      }
    }
    AsyncFunction("getRingingAlarms") { () throws -> [[String: Any]] in
      #if canImport(AlarmKit)
      if #available(iOS 26.0, *) { AlarmKitBridge.updateStates(try AlarmManager.shared.alarms) }
      #endif
      AlarmPersistence.ensurePendingIDs()
      return AlarmPersistence.all().filter {
        $0["state"] as? String == "ringing" || $0["pendingStop"] as? Bool == true
      }.sorted {
        let left = ($0["triggeredAt"] as? NSNumber)?.doubleValue ?? 0
        let right = ($1["triggeredAt"] as? NSNumber)?.doubleValue ?? 0
        return left == right ? ($0["id"] as? String ?? "") < ($1["id"] as? String ?? "") : left < right
      }
    }
    AsyncFunction("acknowledgeOccurrence") { (occurrenceId: String) throws in
      guard let alarm = AlarmPersistence.all().first(where: { $0["occurrenceId"] as? String == occurrenceId }),
            let id = alarm["id"] as? String else { return }
      guard alarm["state"] as? String != "ringing" else {
        throw NSError(domain: "AlarmModule", code: 4, userInfo: [NSLocalizedDescriptionKey: "Alarm is still ringing"])
      }
      #if canImport(AlarmKit)
      if #available(iOS 26.0, *), alarm["cancelAfterStop"] as? Bool == true {
        try AlarmKitBridge.cancel(id)
      }
      #endif
      AlarmPersistence.change { alarms in
        guard var current = alarms[id], current["occurrenceId"] as? String == occurrenceId else { return }
        current["pendingStop"] = false
        current.removeValue(forKey: "occurrenceId")
        current.removeValue(forKey: "triggeredAt")
        if current["enabled"] as? Bool == true { current["state"] = "scheduled"; alarms[id] = current }
        else { alarms.removeValue(forKey: id) }
      }
    }
    AsyncFunction("cancelMissingAlarms") { (ids: [String]) throws in
      #if canImport(AlarmKit)
      if #available(iOS 26.0, *) {
        let desired = Set(ids.map { $0.lowercased() })
        for alarm in AlarmPersistence.all() {
          if let id = alarm["id"] as? String,
             alarm["cancelAfterStop"] as? Bool == true ||
              (alarm["enabled"] as? Bool == true && !desired.contains(id)) {
            try AlarmKitBridge.cancel(id)
          }
        }
        return
      }
      #endif
      throw NSError(domain: "AlarmModule", code: 2, userInfo: [NSLocalizedDescriptionKey: "AlarmKit unavailable"])
    }
    AsyncFunction("syncAlarms") { (alarms: [[String: Any]]) async throws in
      #if canImport(AlarmKit)
      if #available(iOS 26.0, *) {
        let ids = Set(alarms.compactMap { ($0["id"] as? String)?.lowercased() })
        guard ids.count == alarms.count else {
          throw NSError(domain: "AlarmModule", code: 1, userInfo: [NSLocalizedDescriptionKey: "Invalid alarm IDs"])
        }
        for alarm in AlarmPersistence.all() {
          if let id = alarm["id"] as? String,
             alarm["cancelAfterStop"] as? Bool == true ||
              (alarm["enabled"] as? Bool == true && !ids.contains(id)) {
            try AlarmKitBridge.cancel(id)
          }
        }
        for alarm in alarms { try await AlarmKitBridge.schedule(alarm) }
        return
      }
      #endif
      throw NSError(domain: "AlarmModule", code: 2, userInfo: [NSLocalizedDescriptionKey: "AlarmKit unavailable"])
    }
  }
}
