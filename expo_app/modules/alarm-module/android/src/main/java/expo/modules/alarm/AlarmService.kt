package expo.modules.alarm

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.MediaPlayer
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.util.Log
import androidx.core.app.NotificationCompat
import org.json.JSONObject

private const val NOTIFICATION_ID = 781042
private const val CHANNEL_ID = "native_alarm"
private const val SOUND_RETRY_MS = 5000L
private const val START_RETRY_MS = 10_000L
private const val WATCHDOG_REFRESH_MS = 30_000L
/** 울리는 동안 계속 미루므로 WATCHDOG_REFRESH_MS보다 길어야 한다. */
private const val WATCHDOG_DELAY_MS = 60_000L

/**
 * 울리는 알람의 소리와 진동을 담당한다. 앱 화면과 무관하게 동작하며,
 * 문제를 풀어 앱이 stopAlarm을 호출할 때까지 멈추지 않는다.
 */
class AlarmService : Service() {
  private var player: MediaPlayer? = null
  private var ringingOccurrenceId: String? = null
  private var focus: AudioFocusRequest? = null
  private var wakeLock: PowerManager.WakeLock? = null
  private val handler = Handler(Looper.getMainLooper())
  private val retrySound = Runnable { startSound() }
  private val endPause = Runnable { resumeFromPause() }
  /** 프로세스가 갑자기 죽어 더 미루지 못하면, 예약해 둔 시각에 다시 울린다. */
  private val watchdog = object : Runnable {
    override fun run() {
      scheduleResume(WATCHDOG_DELAY_MS)
      handler.postDelayed(this, WATCHDOG_REFRESH_MS)
    }
  }
  private val audio by lazy { getSystemService(AudioManager::class.java) }
  private val vibrator by lazy { AlarmVibrator(this) }
  private val volumeGuard by lazy { AlarmVolumeGuard(this) }
  private val focusListener = AudioManager.OnAudioFocusChangeListener { change ->
    when (change) {
      AudioManager.AUDIOFOCUS_GAIN -> {
        handler.removeCallbacks(retrySound)
        startSound()
      }
      AudioManager.AUDIOFOCUS_LOSS, AudioManager.AUDIOFOCUS_LOSS_TRANSIENT -> {
        releasePlayer()
        if (!isPaused) soundFailed("Audio focus lost")
      }
    }
  }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val alarm = AlarmStore.ringing(this)
    if (alarm == null) {
      AlarmWakeLock.release()
      stopSelf()
      return START_NOT_STICKY
    }
    return try {
      startForeground(NOTIFICATION_ID, notification(alarm))
      startRinging(alarm)
      when (intent?.action) {
        ACTION_PAUSE -> pause(intent.getLongExtra(EXTRA_DURATION_MS, DEFAULT_PAUSE_MS))
        ACTION_RESUME -> resumeFromPause()
      }
      START_STICKY
    } catch (error: Exception) {
      Log.e("LearningAlarm", "Could not start alarm service", error)
      markStartFailed()
      // 백그라운드에서 되살아난 서비스는 시작이 거부될 수 있어, 허용되는 정확한 알람으로 다시 시작한다.
      scheduleResume(START_RETRY_MS)
      stopSelf()
      START_NOT_STICKY
    } finally {
      AlarmWakeLock.release()
    }
  }

  /** 최근 앱에서 앱을 지우면 기기에 따라 서비스까지 종료되므로, 곧바로 다시 울리도록 예약한다. */
  override fun onTaskRemoved(rootIntent: Intent?) {
    super.onTaskRemoved(rootIntent)
    resumeFromPause()
    scheduleResume()
  }

  private fun scheduleResume(delayMs: Long? = null) {
    try {
      if (delayMs == null) AlarmStore.scheduleResume(this) else AlarmStore.scheduleResume(this, delayMs)
    } catch (error: Exception) {
      Log.e("LearningAlarm", "Could not schedule alarm resume", error)
    }
  }

  override fun onDestroy() {
    stopRinging()
    super.onDestroy()
  }

  /** 여러 알람이 겹치면 먼저 울린 알람의 설정을 쓰고, 그 문제를 풀면 다음 알람의 설정으로 바꾼다. */
  private fun startRinging(alarm: JSONObject) {
    val occurrenceId = alarm.getString("occurrenceId")
    if (ringingOccurrenceId == occurrenceId) return
    stopRinging()
    ringingOccurrenceId = occurrenceId
    isActive = true
    wakeLock = getSystemService(PowerManager::class.java)
      .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "learningalarm:ringing").also { it.acquire() }
    vibrator.start(alarm.vibrationStrength)
    if (alarm.soundVolume > 0) volumeGuard.start()
    startSound()
    watchdog.run()
  }

  /**
   * 문제를 푸는 동안 소리와 진동만 잠시 멈춘다. 알림과 서비스는 그대로 두며,
   * 앱이 멈춤을 연장하지 않으면(화면을 벗어나는 등) 정해진 시간 뒤 다시 울린다.
   */
  private fun pause(durationMs: Long) {
    if (ringingOccurrenceId == null) return
    pausedUntil = System.currentTimeMillis() + durationMs.coerceIn(1000L, MAX_PAUSE_MS)
    handler.removeCallbacks(retrySound)
    handler.removeCallbacks(endPause)
    releasePlayer()
    vibrator.stop()
    volumeGuard.stop()
    abandonAudioFocus()
    handler.postDelayed(endPause, pausedUntil - System.currentTimeMillis())
  }

  private fun resumeFromPause() {
    handler.removeCallbacks(endPause)
    if (pausedUntil == 0L) return
    pausedUntil = 0L
    val alarm = AlarmStore.ringing(this) ?: return
    if (ringingOccurrenceId == null) return
    vibrator.start(alarm.vibrationStrength)
    if (alarm.soundVolume > 0) volumeGuard.start()
    startSound()
  }

  private fun stopRinging() {
    isActive = false
    ringingOccurrenceId = null
    pausedUntil = 0L
    handler.removeCallbacks(watchdog)
    handler.removeCallbacks(endPause)
    handler.removeCallbacks(retrySound)
    releasePlayer()
    vibrator.stop()
    volumeGuard.stop()
    abandonAudioFocus()
    wakeLock?.let { if (it.isHeld) it.release() }
    wakeLock = null
  }

  private fun startSound() {
    if (player != null || ringingOccurrenceId == null || isPaused) return
    val alarm = AlarmStore.ringing(this) ?: return
    // 소리 크기를 0으로 정한 알람은 진동만 사용한다.
    if (alarm.soundVolume == 0) {
      AlarmStore.setAudioError(this, null)
      return
    }
    if (!requestAudioFocus()) {
      soundFailed("Audio focus request failed")
      return
    }
    val created = AlarmSound.createPlayer(
      this, alarm.optString("soundType", "alarm"), alarm.soundVolume, looping = true
    )
    if (created == null) {
      soundFailed("Alarm audio could not start")
      return
    }
    created.setOnErrorListener { failed, what, extra ->
      if (player === failed) {
        releasePlayer()
        soundFailed("Playback error ($what, $extra)")
      }
      true
    }
    created.start()
    player = created
    AlarmStore.setAudioError(this, null)
    updateNotification()
  }

  private fun releasePlayer() {
    player?.release()
    player = null
  }

  private fun soundFailed(message: String) {
    Log.e("LearningAlarm", message)
    AlarmStore.setAudioError(this, message)
    updateNotification()
    handler.removeCallbacks(retrySound)
    if (ringingOccurrenceId != null) handler.postDelayed(retrySound, SOUND_RETRY_MS)
  }

  private fun requestAudioFocus(): Boolean {
    val result = if (Build.VERSION.SDK_INT >= 26) {
      val request = focus ?: AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
        .setAudioAttributes(AlarmSound.attributes)
        .setOnAudioFocusChangeListener(focusListener, handler)
        .build()
        .also { focus = it }
      audio.requestAudioFocus(request)
    } else {
      @Suppress("DEPRECATION")
      audio.requestAudioFocus(focusListener, AudioManager.STREAM_ALARM, AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
    }
    return result == AudioManager.AUDIOFOCUS_REQUEST_GRANTED
  }

  private fun abandonAudioFocus() {
    if (Build.VERSION.SDK_INT >= 26) {
      focus?.let(audio::abandonAudioFocusRequest)
    } else {
      @Suppress("DEPRECATION")
      audio.abandonAudioFocus(focusListener)
    }
  }

  private fun updateNotification() {
    val alarm = AlarmStore.ringing(this) ?: return
    getSystemService(NotificationManager::class.java).notify(NOTIFICATION_ID, notification(alarm))
  }

  /** 알림에는 끄기 버튼을 두지 않는다. 눌러서 앱을 열고 문제를 풀어야 한다. */
  private fun notification(alarm: JSONObject): Notification {
    createChannel(alarm.label("channel", "Study alarm"))
    val text = if (alarm.optString("audioError").isEmpty()) {
      alarm.label("ringing", "Solve the question to turn off the alarm")
    } else {
      alarm.label("audioError", "Retrying the alarm sound")
    }
    val openAlarm = openAlarmIntent(alarm)
    return NotificationCompat.Builder(this, CHANNEL_ID)
      .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
      .setContentTitle(alarm.getString("title"))
      .setContentText(text)
      .setCategory(NotificationCompat.CATEGORY_ALARM)
      .setPriority(NotificationCompat.PRIORITY_MAX)
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setContentIntent(openAlarm)
      .setFullScreenIntent(openAlarm, true)
      .setDeleteIntent(repostIntent())
      .addAction(0, alarm.label("solve", "Solve"), openAlarm)
      .build()
  }

  private fun createChannel(name: String) {
    if (Build.VERSION.SDK_INT < 26) return
    val channel = NotificationChannel(CHANNEL_ID, name, NotificationManager.IMPORTANCE_HIGH)
    channel.setSound(null, null)
    channel.enableVibration(false)
    getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
  }

  private fun openAlarmIntent(alarm: JSONObject): PendingIntent {
    val id = alarm.getString("id")
    val occurrenceId = alarm.getString("occurrenceId")
    val intent = Intent(this, AlarmActivity::class.java)
      .setData(Uri.parse("learning-alarm://show/$id/$occurrenceId"))
      .putExtra("occurrenceId", occurrenceId)
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
    return PendingIntent.getActivity(this, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  }

  /** Android 14부터는 진행 중 알림도 밀어서 지울 수 있으므로, 지우면 다시 띄운다. */
  private fun repostIntent(): PendingIntent = PendingIntent.getService(
    this, 0, Intent(this, AlarmService::class.java),
    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
  )

  private fun markStartFailed() {
    try {
      AlarmStore.pendingOccurrences(this).filter { it.isRinging }
        .forEach { AlarmStore.startFailed(this, it.getString("id"), it.getString("occurrenceId")) }
    } catch (error: Exception) {
      Log.e("LearningAlarm", "Could not save alarm service failure", error)
    }
  }

  companion object {
    private const val ACTION_PAUSE = "expo.modules.alarm.PAUSE"
    private const val ACTION_RESUME = "expo.modules.alarm.RESUME"
    private const val EXTRA_DURATION_MS = "durationMs"
    private const val DEFAULT_PAUSE_MS = 60_000L
    private const val MAX_PAUSE_MS = 5 * 60_000L

    /** 서비스가 지금 알람을 울리고 있는지. 잠시 멈춘 동안에도 울리는 중으로 본다. */
    @Volatile var isActive = false
      private set

    /** 소리와 진동을 다시 시작할 시각. 0이면 멈추지 않은 상태. */
    @Volatile private var pausedUntil = 0L

    private val isPaused: Boolean get() = pausedUntil > System.currentTimeMillis()

    /** 울리는 알람이 있을 때만 서비스에 멈춤을 요청한다. 없는 알람을 새로 울리지 않는다. */
    fun pause(context: Context, durationMs: Long) {
      if (!isActive) return
      send(context, Intent(context, AlarmService::class.java).setAction(ACTION_PAUSE).putExtra(EXTRA_DURATION_MS, durationMs))
    }

    fun resume(context: Context) {
      if (!isActive) return
      send(context, Intent(context, AlarmService::class.java).setAction(ACTION_RESUME))
    }

    /** 앱이 백그라운드로 가는 중이면 서비스 호출이 거부될 수 있다. 그래도 멈춤 시간이 지나면 다시 울린다. */
    private fun send(context: Context, intent: Intent) {
      try {
        context.startService(intent)
      } catch (error: Exception) {
        Log.w("LearningAlarm", "Could not deliver ${intent.action} to the alarm service", error)
      }
    }

    fun start(context: Context) {
      val intent = Intent(context, AlarmService::class.java)
      if (Build.VERSION.SDK_INT >= 26) context.startForegroundService(intent) else context.startService(intent)
    }

    fun stopAlarm(context: Context, id: String, occurrenceId: String) {
      check(Looper.myLooper() == Looper.getMainLooper()) { "Alarm stop must run on the main thread" }
      AlarmStore.stopped(context, id, occurrenceId)
      if (AlarmStore.ringing(context) != null) start(context)
      else context.stopService(Intent(context, AlarmService::class.java))
    }
  }
}
