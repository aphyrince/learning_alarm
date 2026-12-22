package expo.modules.alarm

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.PowerManager
import android.util.Log

class AlarmReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action == AlarmStore.ACTION_RESUME) resume(context) else fire(context, intent)
  }

  /** 재부팅이나 앱 종료로 끊긴 울림을 이어 간다. 이미 울리고 있으면 서비스가 그대로 둔다. */
  private fun resume(context: Context) {
    try {
      AlarmStore.reviveFailed(context)
      if (AlarmStore.ringing(context) == null) return
      AlarmWakeLock.acquire(context)
      AlarmService.start(context)
    } catch (error: Exception) {
      AlarmWakeLock.release()
      Log.e("LearningAlarm", "Failed to resume alarm", error)
    }
  }

  private fun fire(context: Context, intent: Intent) {
    val id = intent.getStringExtra("alarmId") ?: return
    val triggerAt = intent.getLongExtra("triggerAt", 0)
    var fired = false
    try {
      if (!AlarmStore.fired(context, id, triggerAt)) return
      fired = true
      AlarmWakeLock.acquire(context)
      AlarmService.start(context)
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
      // Android 15부터 BOOT_COMPLETED에서 재생 서비스를 직접 시작할 수 없어 정확한 알람을 거친다.
      AlarmStore.scheduleResume(context)
    } catch (error: Exception) {
      Log.e("LearningAlarm", "Failed to restore alarms", error)
    }
  }
}
