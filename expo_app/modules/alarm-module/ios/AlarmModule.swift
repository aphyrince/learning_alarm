import ExpoModulesCore
import AVFoundation
import UIKit
#if canImport(AlarmKit)
import AlarmKit
#endif

public final class AlarmModule: Module {
  private static let previewDuration: TimeInterval = 4

  private var observer: NSObjectProtocol?
  private var terminationObserver: NSObjectProtocol?
  private var ringingID: String?
  private var updates: Task<Void, Never>?
  private var previewTimer: Timer?
  private lazy var ringer = InAppRinger(guardsSystemVolume: true)
  private lazy var previewer = InAppRinger(guardsSystemVolume: false)

  public func definition() -> ModuleDefinition {
    Name("AlarmModule")
    Events("onAlarmStateChanged")

    OnCreate {
      self.observer = NotificationCenter.default.addObserver(
        forName: .alarmStateChanged, object: nil, queue: .main
      ) { [weak self] _ in self?.sendEvent("onAlarmStateChanged", [:]) }
      #if canImport(AlarmKit)
      if #available(iOS 26.0, *) {
        self.terminationObserver = NotificationCenter.default.addObserver(
          forName: UIApplication.willTerminateNotification, object: nil, queue: nil
        ) { [weak self] _ in
          guard let self = self, self.ringer.isActive, let id = self.ringingID else { return }
          AlarmKitBridge.ringAfterTermination(id)
        }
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
      for observer in [self.observer, self.terminationObserver].compactMap({ $0 }) {
        NotificationCenter.default.removeObserver(observer)
      }
      DispatchQueue.main.async {
        self.ringer.stop()
        self.previewer.stop()
      }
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

    // MARK: 소리와 진동

    AsyncFunction("previewSound") { (soundType: String, soundVolume: Int, vibrationStrength: Int) throws in
      self.previewer.stop()
      self.previewTimer?.invalidate()
      try self.previewer.start(RingSettings(
        soundType: soundType, soundVolume: soundVolume, vibrationStrength: vibrationStrength
      ))
      self.previewTimer = Timer.scheduledTimer(
        withTimeInterval: Self.previewDuration, repeats: false
      ) { [weak self] _ in self?.previewer.stop() }
    }.runOnQueue(.main)
    // iOS 25 이하의 로컬 알림에 쓸 소리 파일을 만들고 이름을 돌려준다. 알림음은 30초까지만 재생된다.
    AsyncFunction("prepareNotificationSound") { (soundType: String, soundVolume: Int) throws -> String in
      let sound = RingSettings(soundType: soundType, soundVolume: soundVolume, vibrationStrength: 0)
      return try AlarmTone.writeFile(
        name: "learning-alarm-\(sound.soundType)-\(sound.soundVolume)",
        type: sound.soundType, volume: sound.soundVolume, duration: 28
      ).lastPathComponent
    }
    AsyncFunction("keepRinging") { (id: String, settings: [String: Any]) throws in
      #if canImport(AlarmKit)
      if #available(iOS 26.0, *) {
        guard AlarmPersistence.get(id)?.isPending == true else {
          self.ringer.stop()
          return
        }
        let handOver = { _ = Task { await AlarmKitBridge.handOverToApp(id) } }
        self.ringingID = id
        if !self.ringer.isActive { handOver() }
        try self.ringer.start(RingSettings(settings), onHeartbeat: handOver)
        return
      }
      #endif
      try self.ringer.start(RingSettings(settings))
    }.runOnQueue(.main)
    AsyncFunction("stopInAppRinging") { self.ringer.stop() }.runOnQueue(.main)
    // 문제를 푸는 동안 소리와 진동만 잠시 멈춘다. 시스템 알람의 재알람 미루기는 계속된다.
    AsyncFunction("pauseRinging") { (seconds: Int) in self.ringer.pause(seconds: seconds) }.runOnQueue(.main)
    AsyncFunction("resumeRinging") { self.ringer.resumeFromPause() }.runOnQueue(.main)

    // MARK: 예약

    AsyncFunction("scheduleAlarm") { (alarm: [String: Any]) async throws in
      #if canImport(AlarmKit)
      if #available(iOS 26.0, *) { try await AlarmKitBridge.schedule(alarm); return }
      #endif
      throw AlarmError.alarmKitUnavailable
    }
    AsyncFunction("cancelAlarm") { (id: String) throws in
      #if canImport(AlarmKit)
      if #available(iOS 26.0, *) { try AlarmKitBridge.cancel(id.lowercased()); return }
      #endif
      throw AlarmError.alarmKitUnavailable
    }
    AsyncFunction("cancelMissingAlarms") { (ids: [String]) throws in
      #if canImport(AlarmKit)
      if #available(iOS 26.0, *) {
        try AlarmKitBridge.cancelMissing(keeping: Set(ids.map { $0.lowercased() }))
        return
      }
      #endif
      throw AlarmError.alarmKitUnavailable
    }
    AsyncFunction("syncAlarms") { (alarms: [[String: Any]]) async throws in
      #if canImport(AlarmKit)
      if #available(iOS 26.0, *) { try await AlarmKitBridge.sync(alarms); return }
      #endif
      throw AlarmError.alarmKitUnavailable
    }
    AsyncFunction("getScheduledAlarms") {
      AlarmPersistence.all().filter(\.isEnabled)
    }

    // MARK: 울림 상태

    AsyncFunction("getRingingAlarms") { () throws -> [[String: Any]] in
      #if canImport(AlarmKit)
      if #available(iOS 26.0, *) { try AlarmKitBridge.refreshStates() }
      #endif
      return AlarmPersistence.pending()
    }
    AsyncFunction("stopOccurrence") { (id: String, occurrenceId: String) in
      self.ringer.stop()
      guard AlarmPersistence.get(id)?["occurrenceId"] as? String == occurrenceId else { return }
      #if canImport(AlarmKit)
      if #available(iOS 26.0, *) { AlarmKitBridge.finish(id) }
      #endif
    }.runOnQueue(.main)
    AsyncFunction("acknowledgeOccurrence") { (occurrenceId: String) throws in
      guard let alarm = AlarmPersistence.pending().first(where: { $0["occurrenceId"] as? String == occurrenceId }),
            let id = alarm.alarmID else { return }
      guard alarm["state"] as? String != "ringing" else { throw AlarmError.stillRinging }
      AlarmPersistence.solved(id)
    }
  }
}
