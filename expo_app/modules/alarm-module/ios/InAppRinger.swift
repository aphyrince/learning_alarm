import AVFoundation
import CoreHaptics
import MediaPlayer
import UIKit

struct RingSettings: Equatable {
  let soundType: String
  let soundVolume: Int
  let vibrationStrength: Int

  init(soundType: String, soundVolume: Int, vibrationStrength: Int) {
    self.soundType = AlarmTone.types.contains(soundType) ? soundType : "alarm"
    self.soundVolume = min(max(soundVolume, 0), 100)
    self.vibrationStrength = min(max(vibrationStrength, 0), 100)
  }

  init(_ input: [String: Any]) {
    self.init(
      soundType: input["soundType"] as? String ?? "alarm",
      soundVolume: (input["soundVolume"] as? NSNumber)?.intValue ?? 100,
      vibrationStrength: (input["vibrationStrength"] as? NSNumber)?.intValue ?? 100
    )
  }
}

/// 앱이 열려 있는 동안 소리와 진동을 직접 낸다. 메인 스레드에서만 사용한다.
///
/// 백그라운드 오디오로 재생하므로 앱을 벗어나도 계속 울리고, 앱이 종료되면
/// `onHeartbeat`가 더 이상 재알람을 미루지 못해 예약된 재알람이 울린다.
final class InAppRinger {
  static let heartbeatInterval = 20

  private static let minimumSystemVolume: Float = 0.5

  private let guardsSystemVolume: Bool
  private let haptics = HapticLoop()
  private let volumeView = MPVolumeView(frame: CGRect(x: -2000, y: -2000, width: 1, height: 1))
  private var settings: RingSettings?
  private var player: AVAudioPlayer?
  private var timer: Timer?
  private var elapsedSeconds = 0
  private var systemVolume = InAppRinger.minimumSystemVolume
  private var onHeartbeat: () -> Void = {}
  /// 문제를 푸는 동안 잠시 소리와 진동을 멈춘다. 이 시각이 지나면 다시 울린다. 재알람 미루기(heartbeat)는 계속한다.
  private var pausedUntil: Date?
  private var hapticsRunning = false

  private var isPaused: Bool {
    guard let until = pausedUntil else { return false }
    return until > Date()
  }

  init(guardsSystemVolume: Bool) {
    self.guardsSystemVolume = guardsSystemVolume
  }

  var isActive: Bool { settings != nil }

  func start(_ settings: RingSettings, onHeartbeat: @escaping () -> Void = {}) throws {
    self.onHeartbeat = onHeartbeat
    if self.settings != settings {
      stop()
      if settings.soundVolume > 0 {
        player = try AlarmTone.makePlayer(type: settings.soundType, volume: settings.soundVolume, loops: true)
      }
      self.settings = settings
      self.onHeartbeat = onHeartbeat
      systemVolume = max(AVAudioSession.sharedInstance().outputVolume, Self.minimumSystemVolume)
      startTimer()
    }
    if isPaused { return }
    try resume()
    if !hapticsRunning {
      haptics.start(strength: settings.vibrationStrength)
      hapticsRunning = true
    }
  }

  /// 정한 시간 동안 소리와 진동만 멈춘다. 다시 부르면 멈춤 시간을 연장한다.
  func pause(seconds: Int) {
    guard settings != nil else { return }
    pausedUntil = Date().addingTimeInterval(TimeInterval(max(1, seconds)))
    player?.pause()
    haptics.stop()
    hapticsRunning = false
  }

  /// 멈춤을 풀고 바로 다시 울린다.
  func resumeFromPause() {
    guard pausedUntil != nil else { return }
    pausedUntil = nil
    restartIfNeeded()
  }

  private func restartIfNeeded() {
    guard let settings = settings, !isPaused else { return }
    try? resume()
    if !hapticsRunning {
      haptics.start(strength: settings.vibrationStrength)
      hapticsRunning = true
    }
  }

  func stop() {
    timer?.invalidate()
    timer = nil
    pausedUntil = nil
    hapticsRunning = false
    haptics.stop()
    player?.stop()
    if player != nil {
      try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }
    player = nil
    settings = nil
    onHeartbeat = {}
    volumeView.removeFromSuperview()
  }

  private func startTimer() {
    elapsedSeconds = 0
    let timer = Timer(timeInterval: 1, repeats: true) { [weak self] _ in self?.tick() }
    RunLoop.main.add(timer, forMode: .common)
    self.timer = timer
  }

  private func tick() {
    elapsedSeconds += 1
    if pausedUntil != nil && !isPaused { pausedUntil = nil }
    if !isPaused {
      restartIfNeeded()
      if guardsSystemVolume { restoreSystemVolume() }
    }
    if elapsedSeconds % Self.heartbeatInterval == 0 { onHeartbeat() }
  }

  /// 전화나 시스템 알람으로 재생이 끊겼으면 이어서 재생한다.
  private func resume() throws {
    guard let player = player, !player.isPlaying else { return }
    let session = AVAudioSession.sharedInstance()
    try session.setCategory(.playback, mode: .default)
    try session.setActive(true)
    guard player.play() else { throw AlarmError.playbackFailed }
  }

  /// 음량 버튼으로 소리를 줄이면 되돌린다. 시스템 음량을 바꾸는 공개 API가 없어 MPVolumeView를 사용한다.
  private func restoreSystemVolume() {
    guard player != nil, AVAudioSession.sharedInstance().outputVolume < systemVolume else { return }
    if volumeView.superview == nil { Self.keyWindow?.addSubview(volumeView) }
    let slider = volumeView.subviews.compactMap { $0 as? UISlider }.first
    slider?.setValue(systemVolume, animated: false)
    slider?.sendActions(for: .valueChanged)
  }

  private static var keyWindow: UIWindow? {
    UIApplication.shared.connectedScenes
      .compactMap { $0 as? UIWindowScene }
      .flatMap { $0.windows }
      .first { $0.isKeyWindow }
  }
}

/// 정한 세기의 진동을 반복한다. Core Haptics는 앱이 화면에 있을 때만 동작한다.
final class HapticLoop {
  private var engine: CHHapticEngine?
  private var player: CHHapticAdvancedPatternPlayer?

  func start(strength: Int) {
    stop()
    guard strength > 0, CHHapticEngine.capabilitiesForHardware().supportsHaptics else { return }
    do {
      let engine = try CHHapticEngine()
      engine.playsHapticsOnly = true
      let player = try engine.makeAdvancedPlayer(with: Self.pattern(strength: strength))
      player.loopEnabled = true
      player.loopEnd = 1.2
      try engine.start()
      try player.start(atTime: CHHapticTimeImmediate)
      self.engine = engine
      self.player = player
    } catch {
      NSLog("LearningAlarm: could not start haptics: %@", String(describing: error))
    }
  }

  func stop() {
    try? player?.stop(atTime: CHHapticTimeImmediate)
    engine?.stop()
    player = nil
    engine = nil
  }

  private static func pattern(strength: Int) throws -> CHHapticPattern {
    let vibration = CHHapticEvent(
      eventType: .hapticContinuous,
      parameters: [
        CHHapticEventParameter(parameterID: .hapticIntensity, value: Float(strength) / 100),
        CHHapticEventParameter(parameterID: .hapticSharpness, value: 0.5),
      ],
      relativeTime: 0,
      duration: 0.7
    )
    return try CHHapticPattern(events: [vibration], parameters: [])
  }
}
