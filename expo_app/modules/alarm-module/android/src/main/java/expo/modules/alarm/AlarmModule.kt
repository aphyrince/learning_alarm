package expo.modules.alarm

import android.app.NotificationManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.media.AudioAttributes
import android.media.MediaPlayer
import android.media.RingtoneManager
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import androidx.core.app.NotificationManagerCompat
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class AlarmModule : Module() {
  private var receiver: BroadcastReceiver? = null
  private var previewPlayer: MediaPlayer? = null
  private val previewHandler = Handler(Looper.getMainLooper())
  private val stopPreview = Runnable { stopSoundPreview() }
  private val context: Context get() = appContext.reactContext ?: error("React context unavailable")

  private fun stopSoundPreview() {
    previewHandler.removeCallbacks(stopPreview)
    previewPlayer?.release()
    previewPlayer = null
  }

  private fun previewSound(soundType: String, soundVolume: Double) {
    require(soundType in setOf("alarm", "notification", "ringtone")) { "Invalid sound type" }
    require(soundVolume in 0.0..100.0) { "Invalid sound volume" }
    stopSoundPreview()

    val soundUri = when (soundType) {
      "notification" -> RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)
      "ringtone" -> RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE)
      else -> RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM)
    } ?: error("No sound is available for preview")
    val player = MediaPlayer()
    try {
      player.setAudioAttributes(
        AudioAttributes.Builder()
          .setUsage(AudioAttributes.USAGE_ALARM)
          .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
          .build()
      )
      player.setDataSource(context, soundUri)
      player.isLooping = false
      val volume = (soundVolume / 100.0).toFloat()
      player.setVolume(volume, volume)
      player.setOnCompletionListener { completed ->
        if (previewPlayer === completed) {
          previewPlayer = null
          previewHandler.removeCallbacks(stopPreview)
          completed.release()
        }
      }
      player.prepare()
      player.start()
      previewPlayer = player
      previewHandler.postDelayed(stopPreview, 4000)
    } catch (error: Exception) {
      player.release()
      throw error
    }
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
    AsyncFunction("previewSound") { soundType: String, soundVolume: Double ->
      previewSound(soundType, soundVolume)
    }.runOnQueue(Queues.MAIN)
    AsyncFunction("scheduleAlarm") { alarm: Map<String, Any> -> AlarmStore.schedule(context, alarm) }
    AsyncFunction("cancelAlarm") { id: String -> AlarmStore.cancel(context, id) }
    AsyncFunction("stopRinging") { id: String -> AlarmService.stopAlarm(context, id) }.runOnQueue(Queues.MAIN)
    AsyncFunction("stopOccurrence") { id: String, occurrenceId: String ->
      AlarmService.stopAlarm(context, id, occurrenceId)
    }.runOnQueue(Queues.MAIN)
    AsyncFunction("acknowledgeStop") { id: String -> AlarmStore.acknowledge(context, id) }
    AsyncFunction("acknowledgeOccurrence") { occurrenceId: String -> AlarmStore.acknowledgeOccurrence(context, occurrenceId) }
    AsyncFunction("getScheduledAlarms") {
      AlarmStore.all(context).filter { it.optBoolean("enabled") }.map(AlarmStore::asMap)
    }
    AsyncFunction("getRingingAlarm") {
      AlarmStore.pendingOccurrences(context).firstOrNull()
        ?.let(AlarmStore::asMap)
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
