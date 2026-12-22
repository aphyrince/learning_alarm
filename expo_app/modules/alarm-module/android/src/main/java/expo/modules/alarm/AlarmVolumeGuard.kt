package expo.modules.alarm

import android.content.Context
import android.media.AudioManager
import android.os.Handler
import android.os.Looper
import android.util.Log

private const val CHECK_INTERVAL_MS = 1000L
private const val PREFS = "learning_alarm_volume"
private const val ORIGINAL_VOLUME = "original"

/**
 * 알람이 울리는 동안 음량 버튼으로 소리를 줄이지 못하게 기기의 알람 음량을 최대로 유지한다.
 * 실제로 들리는 크기는 알람별 소리 크기(재생기 음량)로 정하고, 끝나면 원래 음량으로 되돌린다.
 */
internal class AlarmVolumeGuard(context: Context) {
  private val audio = context.getSystemService(AudioManager::class.java)
  // 울리는 도중 프로세스가 종료돼도 원래 음량을 잃지 않도록 저장해 둔다.
  private val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
  private val handler = Handler(Looper.getMainLooper())
  private val enforce = object : Runnable {
    override fun run() {
      setVolume(audio.getStreamMaxVolume(AudioManager.STREAM_ALARM))
      handler.postDelayed(this, CHECK_INTERVAL_MS)
    }
  }

  fun start() {
    if (!prefs.contains(ORIGINAL_VOLUME)) {
      prefs.edit().putInt(ORIGINAL_VOLUME, audio.getStreamVolume(AudioManager.STREAM_ALARM)).apply()
    }
    handler.removeCallbacks(enforce)
    enforce.run()
  }

  fun stop() {
    handler.removeCallbacks(enforce)
    if (!prefs.contains(ORIGINAL_VOLUME)) return
    setVolume(prefs.getInt(ORIGINAL_VOLUME, 0))
    prefs.edit().remove(ORIGINAL_VOLUME).apply()
  }

  private fun setVolume(volume: Int) {
    if (audio.getStreamVolume(AudioManager.STREAM_ALARM) == volume) return
    try {
      audio.setStreamVolume(AudioManager.STREAM_ALARM, volume, 0)
    } catch (error: SecurityException) {
      Log.w("LearningAlarm", "Could not change the alarm volume", error)
    }
  }
}
