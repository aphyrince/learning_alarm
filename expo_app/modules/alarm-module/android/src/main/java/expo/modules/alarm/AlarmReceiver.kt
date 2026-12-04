package expo.modules.alarm

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.PowerManager
import android.util.Log

class AlarmReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val id = intent.getStringExtra("alarmId") ?: return
    val triggerAt = intent.getLongExtra("triggerAt", 0)
    var fired = false
    try {
      if (!AlarmStore.fired(context, id, triggerAt)) return
      fired = true
      AlarmWakeLock.acquire(context)
      val service = Intent(context, AlarmService::class.java)
      if (Build.VERSION.SDK_INT >= 26) context.startForegroundService(service) else context.startService(service)
    } catch (error: Exception) {
      AlarmWakeLock.release()
      Log.e("LearningAlarm", "Failed to start alarm", error)
      if (fired) {
        try {
          AlarmStore.startFailed(context, id)
        } catch (storageError: Exception) {
          Log.e("LearningAlarm", "Could not save alarm start failure", storageError)
        }
      }
    }
  }
}

internal object AlarmWakeLock {
  private var lock: PowerManager.WakeLock? = null
  @Synchronized fun acquire(context: Context) {
    if (lock?.isHeld == true) return
    lock = context.getSystemService(PowerManager::class.java)
      .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "learningalarm:launch").also { it.acquire(15000) }
  }
  @Synchronized fun release() {
    lock?.let { if (it.isHeld) it.release() }
    lock = null
  }
}

class AlarmRestoreReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action !in setOf(
        Intent.ACTION_BOOT_COMPLETED, Intent.ACTION_MY_PACKAGE_REPLACED,
        Intent.ACTION_TIME_CHANGED, Intent.ACTION_TIMEZONE_CHANGED,
        "android.app.action.SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED"
      )) return
    try {
      AlarmStore.restore(context)
    } catch (error: Exception) {
      Log.e("LearningAlarm", "Failed to restore alarms", error)
    }
  }
}
