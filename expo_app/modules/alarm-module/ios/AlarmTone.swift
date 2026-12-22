import AVFoundation

/// 소리 종류와 크기에 맞는 알람음을 합성한다. iOS는 기기 벨소리에 접근할 수 없어 직접 만든다.
enum AlarmTone {
  static let types = ["alarm", "notification", "ringtone", "siren", "digital", "bell", "marimba"]

  private static let ringtoneNotes = [659.25, 783.99, 987.77, 783.99, 659.25, 523.25]
  private static let marimbaNotes = [
    523.25, 659.25, 783.99, 1046.5, 783.99, 659.25, 587.33, 783.99,
  ]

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

  /// 시작과 끝에서 '틱' 소리가 나지 않게 한다.
  private static func envelope(
    _ position: Double, _ duration: Double, attack: Double = 0.003
  ) -> Double {
    max(0, min(1, min(position / attack, (duration - position) / 0.02)))
  }

  /// -1에서 1 사이의 파형 값. siren부터 marimba까지는 Android의 SynthTone.kt와 같은 소리다.
  /// 끊김 없이 반복되도록 이 네 소리의 주기는 파일 길이(4초, 28초)를 나누어떨어지게 한다.
  private static func wave(type: String, time: Double) -> Double {
    switch type {
    case "siren":
      // 600Hz와 1200Hz 사이를 2초마다 오르내린다.
      let sweep: Double = 300 / Double.pi * sin(Double.pi * time)
      return sin(2 * Double.pi * (900 * time - sweep))
    case "digital":
      // 1초마다 짧게 네 번 울리는 전자시계 소리.
      let phase = time.truncatingRemainder(dividingBy: 1)
      let position = phase.truncatingRemainder(dividingBy: 0.125)
      guard phase < 0.5, position < 0.07 else { return 0 }
      let angle: Double = 2 * Double.pi * 2048 * position
      let tone: Double = sin(angle) + sin(3 * angle) / 3
      return tone * envelope(position, 0.07)
    case "bell":
      // 2초마다 한 번 치고 길게 울리는 종.
      let position = time.truncatingRemainder(dividingBy: 2)
      let angle: Double = 2 * Double.pi * 660 * position
      var ring: Double = 0.5 * sin(angle) * exp(-2 * position)
      ring += 0.25 * sin(2 * angle) * exp(-3 * position)
      ring += 0.15 * sin(2.76 * angle) * exp(-4.5 * position)
      ring += 0.1 * sin(5.4 * angle) * exp(-7 * position)
      return ring * envelope(position, 2)
    case "marimba":
      // 0.25초마다 한 음씩 두드리는 멜로디.
      let phase = time.truncatingRemainder(dividingBy: 2)
      let position = phase.truncatingRemainder(dividingBy: 0.25)
      let note = marimbaNotes[Int(phase / 0.25) % marimbaNotes.count]
      let angle: Double = 2 * Double.pi * note * position
      var tap: Double = 0.8 * sin(angle) * exp(-9 * position)
      tap += 0.2 * sin(4 * angle) * exp(-20 * position)
      return tap * envelope(position, 0.25)
    case "notification":
      let phase = time.truncatingRemainder(dividingBy: 0.5)
      guard phase < 0.14 else { return 0 }
      return sin(2 * Double.pi * 880 * time) * envelope(phase, 0.14, attack: 0.01)
    case "ringtone":
      let phase = time.truncatingRemainder(dividingBy: 1.2)
      let position = phase.truncatingRemainder(dividingBy: 0.2)
      guard position < 0.16 else { return 0 }
      let note = ringtoneNotes[Int(phase / 0.2) % ringtoneNotes.count]
      return sin(2 * Double.pi * note * time) * envelope(position, 0.16, attack: 0.01)
    default:
      let phase = time.truncatingRemainder(dividingBy: 0.8)
      guard phase < 0.3 else { return 0 }
      let position = phase.truncatingRemainder(dividingBy: 0.15)
      let frequency: Double = phase < 0.15 ? 880 : 660
      return sin(2 * Double.pi * frequency * time) * envelope(position, 0.15, attack: 0.01)
    }
  }

  /// 알람음을 Library/Sounds에 WAV로 만든다. AlarmKit과 알림은 이 폴더의 파일을 이름으로 찾는다.
  static func writeFile(name: String, type: String, volume: Int, duration: Int = 4) throws -> URL {
    let sampleRate = 22_050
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

    let amplitude = 0.8 * Double(volume) / 100
    for index in 0..<sampleCount {
      let time = Double(index) / Double(sampleRate)
      let value = wave(type: type, time: time) * amplitude
      let sample = Int16((value * Double(Int16.max)).rounded())
      appendUInt16(UInt16(bitPattern: sample), to: &data)
    }

    let library = try FileManager.default.url(
      for: .libraryDirectory, in: .userDomainMask, appropriateFor: nil, create: true
    )
    let sounds = library.appendingPathComponent("Sounds", isDirectory: true)
    try FileManager.default.createDirectory(at: sounds, withIntermediateDirectories: true)
    let fileURL = sounds.appendingPathComponent("\(name).wav")
    try data.write(to: fileURL, options: .atomic)
    return fileURL
  }

  static func makePlayer(type: String, volume: Int, loops: Bool) throws -> AVAudioPlayer {
    guard types.contains(type), (0...100).contains(volume) else {
      throw AlarmError.invalidSound
    }
    let file = try writeFile(name: "learning-alarm-in-app", type: type, volume: volume)
    let player = try AVAudioPlayer(contentsOf: file)
    player.numberOfLoops = loops ? -1 : 0
    guard player.prepareToPlay() else { throw AlarmError.playbackFailed }
    return player
  }
}
