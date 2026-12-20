import Foundation

enum AlarmError: LocalizedError {
  case invalidAlarm
  case invalidSound
  case playbackFailed
  case alarmKitUnavailable
  case stillRinging

  var errorDescription: String? {
    switch self {
    case .invalidAlarm: return "Invalid alarm"
    case .invalidSound: return "Invalid sound settings"
    case .playbackFailed: return "Could not play the alarm sound"
    case .alarmKitUnavailable: return "AlarmKit unavailable"
    case .stillRinging: return "Alarm is still ringing"
    }
  }
}
