import AVFoundation

/// 소리 종류와 크기에 맞는 알람음을 합성한다. iOS는 기기 벨소리에 접근할 수 없어 직접 만든다.
enum AlarmTone {
  static let types = ["alarm", "notification", "ringtone"]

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
