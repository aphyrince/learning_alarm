package expo.modules.alarm

import android.content.Context
import android.media.AudioAttributes
import android.media.MediaPlayer
import android.media.RingtoneManager
import android.net.Uri
import android.util.Log

/** 알람음을 고르고 재생기를 만든다. 실제 알람과 미리듣기가 함께 쓴다. */
internal object AlarmSound {
  val types = setOf("alarm", "notification", "ringtone") + SynthTone.types

  val attributes: AudioAttributes = AudioAttributes.Builder()
    .setUsage(AudioAttributes.USAGE_ALARM)
    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
    .build()

  /** 고른 소리를 먼저 시도하고, 재생할 수 없으면 나머지 기본음으로 대체한다. */
  fun createPlayer(context: Context, type: String, volume: Int, looping: Boolean): MediaPlayer? =
    candidates(context, type).firstNotNullOfOrNull { uri -> tryCreatePlayer(context, uri, volume, looping) }

  private fun candidates(context: Context, type: String): List<Uri> {
    val alarm = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM)
    val notification = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)
    val ringtone = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE)
    return when (type) {
      "notification" -> listOfNotNull(notification, alarm, ringtone)
      "ringtone" -> listOfNotNull(ringtone, alarm, notification)
      in SynthTone.types -> listOfNotNull(synthesized(context, type), alarm, notification, ringtone)
      else -> listOfNotNull(alarm, notification, ringtone)
    }.distinct()
  }

  private fun synthesized(context: Context, type: String): Uri? = try {
    SynthTone.uri(context, type)
  } catch (error: Exception) {
    Log.e("LearningAlarm", "Could not synthesize alarm sound $type", error)
    null
  }

  private fun tryCreatePlayer(context: Context, uri: Uri, volume: Int, looping: Boolean): MediaPlayer? {
    val player = MediaPlayer()
    return try {
      player.setAudioAttributes(attributes)
      player.setDataSource(context, uri)
      player.isLooping = looping
      player.setVolume(volume / 100f, volume / 100f)
      player.prepare()
      player
    } catch (error: Exception) {
      Log.e("LearningAlarm", "Could not prepare alarm sound $uri", error)
      player.release()
      null
    }
  }
}
