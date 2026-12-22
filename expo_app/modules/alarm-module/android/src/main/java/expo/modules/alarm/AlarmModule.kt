package expo.modules.alarm

import android.app.NotificationManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.media.MediaPlayer
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import androidx.core.app.NotificationManagerCompat
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

private const val PREVIEW_MS = 4000L

class AlarmModule : Module() {
  private var receiver: BroadcastReceiver? = null
  private var previewPlayer: MediaPlayer? = null
  private var previewVibrator: AlarmVibrator? = null
  private val previewHandler = Handler(Looper.getMainLooper())
  private val stopPreview = Runnable { stopSoundPreview() }
  private val context: Context get() = appContext.reactContext ?: error("React context unavailable")

  private fun stopSoundPreview() {
    previewHandler.removeCallbacks(stopPreview)
    previewPlayer?.release()
    previewPlayer = null
    previewVibrator?.stop()
    previewVibrator = null
  }

  private fun previewSound(soundType: String, soundVolume: Int, vibrationStrength: Int) {
    require(soundType in AlarmSound.types) { "Invalid sound type" }
    require(soundVolume in 0..100 && vibrationStrength in 0..100) { "Invalid preview level" }
    stopSoundPreview()

    previewVibrator = AlarmVibrator(context).also { it.vibrateOnce(vibrationStrength) }
    if (soundVolume > 0) {
      previewPlayer = AlarmSound.createPlayer(context, soundType, soundVolume, looping = false)
        ?.also { it.start() }
        ?: error("No sound is available for preview")
    }
    previewHandler.postDelayed(stopPreview, PREVIEW_MS)
  }

  override fun definition() = ModuleDefinition {
    Name("AlarmModule")
    Events("onAlarmStateChanged")

    OnDestroy {
      stopSoundPreview()
    }
    OnStartObserving {
      if (receiver == null) {
        val listener = object : BroadcastReceiver() {
          override fun onReceive(context: Context, intent: Intent) {
            sendEvent("onAlarmStateChanged", emptyMap<String, Any>())
          }
        }
        if (Build.VERSION.SDK_INT >= 33) {
          context.registerReceiver(listener, IntentFilter(AlarmStore.CHANGED), Context.RECEIVER_NOT_EXPORTED)
        } else {
          @Suppress("DEPRECATION", "UnspecifiedRegisterReceiverFlag")
          context.registerReceiver(listener, IntentFilter(AlarmStore.CHANGED))
        }
        receiver = listener
      }
    }
    OnStopObserving {
      receiver?.let { context.unregisterReceiver(it) }
      receiver = null
    }

    AsyncFunction("getPermissions") {
      val manager = context.getSystemService(NotificationManager::class.java)
      mapOf(
        "supported" to true,
        "exactAlarm" to AlarmStore.canSchedule(context),
        "notifications" to NotificationManagerCompat.from(context).areNotificationsEnabled(),
        "fullScreen" to (Build.VERSION.SDK_INT < 34 || manager.canUseFullScreenIntent())
      )
    }
    AsyncFunction("requestPermissions") {
      val activity = appContext.currentActivity ?: error("Activity unavailable")
      if (!AlarmStore.canSchedule(context) && Build.VERSION.SDK_INT >= 31) {
        activity.startActivity(Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, Uri.parse("package:${context.packageName}")))
      }
    }.runOnQueue(Queues.MAIN)
    AsyncFunction("openFullScreenSettings") {
      if (Build.VERSION.SDK_INT >= 34) {
        val activity = appContext.currentActivity ?: error("Activity unavailable")
        activity.startActivity(Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, Uri.parse("package:${context.packageName}")))
      }
    }.runOnQueue(Queues.MAIN)
    AsyncFunction("previewSound") { soundType: String, soundVolume: Int, vibrationStrength: Int ->
      previewSound(soundType, soundVolume, vibrationStrength)
    }.runOnQueue(Queues.MAIN)
    AsyncFunction("scheduleAlarm") { alarm: Map<String, Any> -> AlarmStore.schedule(context, alarm) }
    AsyncFunction("cancelAlarm") { id: String -> AlarmStore.cancel(context, id) }
    // 소리와 진동은 서비스가 맡으므로, 서비스가 죽었거나 시작하지 못했을 때만 다시 시작된다.
    AsyncFunction("keepRinging") { _: String, _: Map<String, Any> ->
      AlarmStore.reviveFailed(context)
      if (!AlarmService.isActive && AlarmStore.ringing(context) != null) AlarmService.start(context)
    }.runOnQueue(Queues.MAIN)
    AsyncFunction("stopInAppRinging") { }
    // 문제를 푸는 동안 소리와 진동만 잠시 멈춘다. 앱이 연장하지 않으면 시간이 지나 다시 울린다.
    AsyncFunction("pauseRinging") { seconds: Int ->
      AlarmService.pause(context, seconds * 1000L)
    }.runOnQueue(Queues.MAIN)
    AsyncFunction("resumeRinging") {
      AlarmService.resume(context)
    }.runOnQueue(Queues.MAIN)
    AsyncFunction("stopOccurrence") { id: String, occurrenceId: String ->
      AlarmService.stopAlarm(context, id, occurrenceId)
    }.runOnQueue(Queues.MAIN)
    AsyncFunction("acknowledgeOccurrence") { occurrenceId: String -> AlarmStore.acknowledgeOccurrence(context, occurrenceId) }
    AsyncFunction("getScheduledAlarms") {
      AlarmStore.all(context).filter { it.optBoolean("enabled") }.map(AlarmStore::asMap)
    }
    AsyncFunction("getRingingAlarms") {
      AlarmStore.pendingOccurrences(context)
        .map(AlarmStore::asMap)
    }
    AsyncFunction("cancelMissingAlarms") { ids: List<String> ->
      val desired = ids.toSet()
      AlarmStore.all(context).filter { it.optBoolean("enabled") && it.getString("id") !in desired }
        .forEach { AlarmStore.cancel(context, it.getString("id")) }
    }
    AsyncFunction("syncAlarms") { alarms: List<Map<String, Any>> ->
      val desired = alarms.map { it["id"] as? String ?: error("Missing alarm ID") }.toSet()
      AlarmStore.all(context).filter { it.optBoolean("enabled") && it.getString("id") !in desired }
        .forEach { AlarmStore.cancel(context, it.getString("id")) }
      alarms.forEach { AlarmStore.schedule(context, it) }
    }
  }
}
