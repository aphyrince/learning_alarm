package expo.modules.alarm

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.MediaPlayer
import android.media.RingtoneManager
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.util.Log
import androidx.core.app.NotificationCompat

class AlarmService : Service() {
  private var player: MediaPlayer? = null
  private var resourcesStarted = false
  private val handler = Handler(Looper.getMainLooper())
  private val retrySound = Runnable { startSound() }
  private val focusListener = AudioManager.OnAudioFocusChangeListener { change ->
    if (change == AudioManager.AUDIOFOCUS_GAIN) {
      handler.removeCallbacks(retrySound)
      startSound()
    } else if (change == AudioManager.AUDIOFOCUS_LOSS ||
      change == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT) {
      player?.release()
      player = null
      soundFailed("Audio focus lost")
    }
  }
  private var focus: AudioFocusRequest? = null
  private var wakeLock: PowerManager.WakeLock? = null
  private val audio by lazy { getSystemService(AudioManager::class.java) }
  private val vibrator: Vibrator by lazy {
    if (Build.VERSION.SDK_INT >= 31) getSystemService(VibratorManager::class.java).defaultVibrator
    else {
      @Suppress("DEPRECATION")
      getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
    }
  }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val ringing = AlarmStore.pendingOccurrences(this).firstOrNull { it.optString("state") == "ringing" }
    if (ringing == null) {
      AlarmWakeLock.release()
      stopSelf()
      return START_NOT_STICKY
    }
    try {
      startForeground(781042, notification(
        ringing.getString("id"), ringing.getString("occurrenceId"), ringing.getString("title"),
        ringing.optString("audioError").isNotEmpty()
      ))
      if (!resourcesStarted) {
        resourcesStarted = true
        startResources()
        startSound()
      }
    } catch (error: Exception) {
      Log.e("LearningAlarm", "Could not start alarm service", error)
      try {
        AlarmStore.pendingOccurrences(this).filter { it.optString("state") == "ringing" }
          .forEach { AlarmStore.startFailed(this, it.getString("id"), it.getString("occurrenceId")) }
      } catch (storageError: Exception) {
        Log.e("LearningAlarm", "Could not save alarm service failure", storageError)
      }
      AlarmWakeLock.release()
      stopSelf()
      return START_NOT_STICKY
    }
    AlarmWakeLock.release()
    return START_STICKY
  }

  private fun notification(id: String, occurrenceId: String, title: String, audioError: Boolean = false): Notification {
    val manager = getSystemService(NotificationManager::class.java)
    if (Build.VERSION.SDK_INT >= 26) {
      val channel = NotificationChannel("native_alarm", "학습 알람", NotificationManager.IMPORTANCE_HIGH)
      channel.setSound(null, null)
      channel.enableVibration(false)
      manager.createNotificationChannel(channel)
    }
    fun activity(action: String): PendingIntent {
      val intent = Intent(this, AlarmActivity::class.java)
        .setAction(action).setData(Uri.parse("learning-alarm://$action/$id/$occurrenceId"))
        .putExtra("alarmId", id)
        .putExtra("occurrenceId", occurrenceId)
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
      return PendingIntent.getActivity(this, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    }
    return NotificationCompat.Builder(this, "native_alarm")
      .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
      .setContentTitle(title).setContentText(if (audioError) "알람 소리 재생 실패: 다시 시도 중" else "알람이 울리고 있습니다")
      .setCategory(NotificationCompat.CATEGORY_ALARM).setPriority(NotificationCompat.PRIORITY_MAX)
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC).setOngoing(true)
      .setContentIntent(activity("show"))
      .setFullScreenIntent(activity("show"), true)
      .addAction(0, "알람 끄기", activity("stop"))
      .build()
  }

  private fun startSound() {
    if (player != null || !resourcesStarted) return
    val ringing = AlarmStore.pendingOccurrences(this).firstOrNull { it.optString("state") == "ringing" } ?: return
    val volume = ringing.optInt("soundVolume", 100).coerceIn(0, 100)
    // 소리 크기를 0으로 정한 알람은 진동만 사용한다.
    if (volume == 0) {
      AlarmStore.setAudioError(this, null)
      return
    }
    val attributes = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM)
      .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build()
    val focusResult = if (Build.VERSION.SDK_INT >= 26) {
      if (focus == null) {
        focus = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
          .setAudioAttributes(attributes)
          .setOnAudioFocusChangeListener(focusListener, handler).build()
      }
      audio.requestAudioFocus(focus!!)
    } else {
      @Suppress("DEPRECATION")
      audio.requestAudioFocus(focusListener, AudioManager.STREAM_ALARM, AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
    }
    if (focusResult != AudioManager.AUDIOFOCUS_REQUEST_GRANTED) {
      soundFailed("Audio focus request failed")
      return
    }
    val alarmUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM)
    val notificationUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)
    val ringtoneUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE)
    // 고른 소리를 먼저 시도하고, 재생할 수 없으면 나머지 기본음으로 대체한다.
    val uris = when (ringing.optString("soundType", "alarm")) {
      "notification" -> listOfNotNull(notificationUri, alarmUri, ringtoneUri)
      "ringtone" -> listOfNotNull(ringtoneUri, alarmUri, notificationUri)
      else -> listOfNotNull(alarmUri, notificationUri, ringtoneUri)
    }.distinct()
    for (uri in uris) {
      val mediaPlayer = try {
        MediaPlayer()
      } catch (error: Exception) {
        Log.e("LearningAlarm", "Could not initialize alarm player", error)
        continue
      }
      try {
        mediaPlayer.apply {
          setAudioAttributes(attributes)
          setDataSource(this@AlarmService, uri)
          isLooping = true
          setVolume(volume / 100f, volume / 100f)
          setOnErrorListener { failed, what, extra ->
            if (player === failed) {
              player = null
              failed.release()
              soundFailed("Playback error ($what, $extra)")
            }
            true
          }
          prepare()
          start()
        }
      } catch (error: Exception) {
        mediaPlayer.release()
        Log.e("LearningAlarm", "Could not play alarm sound $uri", error)
        continue
      }
      player = mediaPlayer
      AlarmStore.setAudioError(this, null)
      updateNotification(false)
      return
    }
    soundFailed("Alarm audio could not start")
  }

  private fun soundFailed(message: String) {
    Log.e("LearningAlarm", message)
    AlarmStore.setAudioError(this, message)
    updateNotification(true)
    handler.removeCallbacks(retrySound)
    if (resourcesStarted) handler.postDelayed(retrySound, 5000)
  }

  private fun updateNotification(audioError: Boolean) {
    val alarm = AlarmStore.pendingOccurrences(this).firstOrNull { it.optString("state") == "ringing" } ?: return
    getSystemService(NotificationManager::class.java).notify(
      781042, notification(alarm.getString("id"), alarm.getString("occurrenceId"), alarm.getString("title"), audioError)
    )
  }

  private fun startResources() {
    val strength = AlarmStore.pendingOccurrences(this).firstOrNull { it.optString("state") == "ringing" }
      ?.optInt("vibrationStrength", 100)?.coerceIn(0, 100) ?: 100
    if (strength > 0) {
      val pattern = longArrayOf(0, 700, 500)
      if (Build.VERSION.SDK_INT >= 26) {
        val effect = if (vibrator.hasAmplitudeControl()) {
          val amplitude = (strength * 255 / 100).coerceAtLeast(1)
          VibrationEffect.createWaveform(pattern, intArrayOf(0, amplitude, 0), 0)
        } else {
          VibrationEffect.createWaveform(pattern, 0)
        }
        vibrator.vibrate(effect)
      } else {
        @Suppress("DEPRECATION")
        vibrator.vibrate(pattern, 0)
      }
    }
    wakeLock = getSystemService(PowerManager::class.java)
      .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "learningalarm:ringing").also { it.acquire() }
  }

  override fun onDestroy() {
    resourcesStarted = false
    handler.removeCallbacks(retrySound)
    player?.release()
    player = null
    vibrator.cancel()
    if (Build.VERSION.SDK_INT >= 26) focus?.let { audio.abandonAudioFocusRequest(it) }
    else {
      @Suppress("DEPRECATION")
      audio.abandonAudioFocus(focusListener)
    }
    wakeLock?.let { if (it.isHeld) it.release() }
    wakeLock = null
    super.onDestroy()
  }

  companion object {
    fun stopAlarm(context: Context, id: String, occurrenceId: String? = null) {
      check(Looper.myLooper() == Looper.getMainLooper()) { "Alarm stop must run on the main thread" }
      AlarmStore.stopped(context, id, occurrenceId)
      val ringing = AlarmStore.pendingOccurrences(context).any { it.optString("state") == "ringing" }
      if (ringing) {
        val intent = Intent(context, AlarmService::class.java)
        if (Build.VERSION.SDK_INT >= 26) context.startForegroundService(intent) else context.startService(intent)
      } else {
        context.stopService(Intent(context, AlarmService::class.java))
      }
    }
  }
}
