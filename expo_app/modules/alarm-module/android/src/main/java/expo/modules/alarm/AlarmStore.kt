package expo.modules.alarm

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import org.json.JSONArray
import org.json.JSONObject
import java.util.Calendar
import java.util.UUID

private const val RESUME_DELAY_MS = 3000L

internal val JSONObject.isRinging: Boolean get() = optString("state") == "ringing"
internal val JSONObject.soundVolume: Int get() = optInt("soundVolume", 100).coerceIn(0, 100)
internal val JSONObject.vibrationStrength: Int get() = optInt("vibrationStrength", 100).coerceIn(0, 100)

/** 앱의 언어 설정에 맞춰 예약할 때 함께 저장한 문구. */
internal fun JSONObject.label(key: String, fallback: String): String =
  optJSONObject("labels")?.optString(key)?.takeIf { it.isNotEmpty() } ?: fallback

internal object AlarmStore {
  private const val PREFS = "learning_alarm_native"
  const val CHANGED = "expo.modules.alarm.CHANGED"
  const val ACTION_RESUME = "expo.modules.alarm.RESUME"

  private fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
  private fun read(context: Context): JSONObject = JSONObject(prefs(context).getString("alarms", "{}")!!)
  private fun readOccurrences(context: Context): JSONObject =
    JSONObject(prefs(context).getString("occurrences", "{}")!!)
  private fun write(context: Context, data: JSONObject, occurrences: JSONObject? = null) {
    val editor = prefs(context).edit().putString("alarms", data.toString())
    if (occurrences != null) editor.putString("occurrences", occurrences.toString())
    check(editor.commit()) { "Could not save alarms" }
    context.sendBroadcast(Intent(CHANGED).setPackage(context.packageName))
  }

  @Synchronized fun all(context: Context): List<JSONObject> {
    val data = read(context)
    return data.keys().asSequence().map { data.getJSONObject(it) }.toList()
  }

  @Synchronized fun get(context: Context, id: String): JSONObject? = read(context).optJSONObject(id)

  @Synchronized fun pendingOccurrences(context: Context): List<JSONObject> {
    val data = read(context)
    val occurrences = readOccurrences(context)
    var changed = false
    for (id in data.keys()) {
      val alarm = data.getJSONObject(id)
      if (alarm.optString("state") !in setOf("ringing", "stopped", "failed") && !alarm.optBoolean("pendingStop")) continue
      var occurrenceId = alarm.optString("occurrenceId")
      if (occurrenceId.isEmpty()) {
        occurrenceId = UUID.randomUUID().toString()
        alarm.put("occurrenceId", occurrenceId)
        alarm.put("triggeredAt", System.currentTimeMillis())
        changed = true
      }
      if (!occurrences.has(occurrenceId)) {
        occurrences.put(occurrenceId, JSONObject(alarm.toString()))
        changed = true
      }
    }
    if (changed) write(context, data, occurrences)
    return occurrences.keys().asSequence().map { occurrences.getJSONObject(it) }
      .sortedWith(compareBy({ it.optLong("triggeredAt") }, { it.getString("occurrenceId") })).toList()
  }

  fun ringing(context: Context): JSONObject? = pendingOccurrences(context).firstOrNull { it.isRinging }

  private fun pending(context: Context, id: String, triggerAt: Long = 0): PendingIntent {
    val intent = Intent(context, AlarmReceiver::class.java)
      .setData(Uri.parse("learning-alarm://alarm/$id"))
      .putExtra("alarmId", id)
      .putExtra("triggerAt", triggerAt)
    return PendingIntent.getBroadcast(context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  }

  fun canSchedule(context: Context): Boolean {
    val manager = context.getSystemService(AlarmManager::class.java)
    return Build.VERSION.SDK_INT < 31 || manager.canScheduleExactAlarms()
  }

  /** 아직 문제를 풀지 않은 알람이 있으면 잠시 뒤 다시 울리게 한다. 다시 부르면 그 시각으로 미뤄진다. */
  fun scheduleResume(context: Context, delayMs: Long = RESUME_DELAY_MS) {
    val unsolved = pendingOccurrences(context).any { it.isRinging || it.optString("state") == "failed" }
    if (!unsolved || !canSchedule(context)) return
    val intent = Intent(context, AlarmReceiver::class.java).setAction(ACTION_RESUME)
    val resume = PendingIntent.getBroadcast(
      context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
    context.getSystemService(AlarmManager::class.java).setExactAndAllowWhileIdle(
      AlarmManager.RTC_WAKEUP, System.currentTimeMillis() + delayMs, resume
    )
  }

  private fun next(alarm: JSONObject, now: Long): Long {
    val days = alarm.getJSONArray("weekdays")
    val calendar = Calendar.getInstance()
    calendar.timeInMillis = now
    calendar.set(Calendar.HOUR_OF_DAY, alarm.getInt("hour"))
    calendar.set(Calendar.MINUTE, alarm.getInt("minute"))
    calendar.set(Calendar.SECOND, 0)
    calendar.set(Calendar.MILLISECOND, 0)
    if (calendar.timeInMillis <= now) calendar.add(Calendar.DAY_OF_YEAR, 1)
    if (days.length() > 0) {
      val weekdays = (0 until days.length()).map { days.getInt(it) }.toSet()
      while ((calendar.get(Calendar.DAY_OF_WEEK) - 1) !in weekdays) calendar.add(Calendar.DAY_OF_YEAR, 1)
    }
    return calendar.timeInMillis
  }

  private fun register(context: Context, alarm: JSONObject) {
    check(canSchedule(context)) { "Exact alarm permission is not granted" }
    val id = alarm.getString("id")
    val trigger = alarm.getLong("triggerAt")
    val show = Intent(context, AlarmActivity::class.java).putExtra("alarmId", id)
      .setData(Uri.parse("learning-alarm://show/$id"))
    val showIntent = PendingIntent.getActivity(context, 0, show, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    context.getSystemService(AlarmManager::class.java).setAlarmClock(
      AlarmManager.AlarmClockInfo(trigger, showIntent), pending(context, id, trigger)
    )
  }

  private fun sameLabels(old: JSONObject?, new: JSONObject): Boolean =
    old != null && old.length() == new.length() &&
      new.keys().asSequence().all { old.optString(it) == new.optString(it) }

  @Synchronized fun schedule(context: Context, input: Map<String, Any>) {
    val id = input["id"] as? String ?: error("Missing alarm ID")
    UUID.fromString(id)
    val hour = (input["hour"] as? Number)?.toInt() ?: error("Missing hour")
    val minute = (input["minute"] as? Number)?.toInt() ?: error("Missing minute")
    val days = (input["weekdays"] as? List<*>)?.map { (it as Number).toInt() } ?: error("Missing weekdays")
    require(hour in 0..23 && minute in 0..59 && days.all { it in 0..6 } && days.distinct().size == days.size)
    val data = read(context)
    val old = data.optJSONObject(id)
    val title = input["title"] as? String ?: "학습 알람"
    val soundType = (input["soundType"] as? String)?.takeIf { it in AlarmSound.types } ?: "alarm"
    val soundVolume = ((input["soundVolume"] as? Number)?.toInt() ?: 100).coerceIn(0, 100)
    val vibrationStrength = ((input["vibrationStrength"] as? Number)?.toInt() ?: 100).coerceIn(0, 100)
    val labels = JSONObject(input["labels"] as? Map<*, *> ?: emptyMap<String, String>())
    val unchanged = old != null &&
      old.optInt("hour") == hour && old.optInt("minute") == minute &&
      old.optString("title") == title && old.optJSONArray("weekdays")?.toString() == JSONArray(days).toString() &&
      old.optString("soundType", "alarm") == soundType && old.optInt("soundVolume", 100) == soundVolume &&
      old.optInt("vibrationStrength", 100) == vibrationStrength &&
      sameLabels(old.optJSONObject("labels"), labels)
    if (unchanged && ((old!!.optBoolean("enabled") && old.optBoolean("registered", true)) ||
        (!old.optBoolean("enabled") && (old.optString("state") in setOf("ringing", "failed") || old.optBoolean("pendingStop"))))) return
    check(canSchedule(context)) { "Exact alarm permission is not granted" }
    val alarm = JSONObject()
      .put("id", id).put("title", title).put("hour", hour).put("minute", minute)
      .put("weekdays", JSONArray(days)).put("enabled", true)
      .put("soundType", soundType).put("soundVolume", soundVolume).put("vibrationStrength", vibrationStrength)
      .put("labels", labels)
      .put("state", old?.optString("state", "scheduled") ?: "scheduled")
      .put("pendingStop", old?.optBoolean("pendingStop", false) ?: false)
    if (old?.has("occurrenceId") == true) alarm.put("occurrenceId", old.getString("occurrenceId"))
    if (old?.has("triggeredAt") == true) alarm.put("triggeredAt", old.getLong("triggeredAt"))
    if (old?.has("audioError") == true) alarm.put("audioError", old.getString("audioError"))
    alarm.put("triggerAt", next(alarm, System.currentTimeMillis()))
    try {
      register(context, alarm)
      alarm.put("registered", true)
    } catch (error: Exception) {
      alarm.put("registered", false)
      data.put(id, alarm)
      write(context, data)
      throw error
    }
    data.put(id, alarm)
    write(context, data)
  }

  @Synchronized fun cancel(context: Context, id: String) {
    context.getSystemService(AlarmManager::class.java).cancel(pending(context, id))
    val data = read(context)
    val alarm = data.optJSONObject(id) ?: return
    alarm.put("enabled", false)
    if (alarm.optString("state") == "scheduled") data.remove(id)
    write(context, data)
  }

  @Synchronized fun fired(context: Context, id: String, triggerAt: Long): Boolean {
    pendingOccurrences(context)
    val data = read(context)
    val occurrences = readOccurrences(context)
    val alarm = data.optJSONObject(id) ?: return false
    if (!alarm.optBoolean("enabled") || alarm.optLong("triggerAt") != triggerAt) return false
    alarm.put("state", "ringing").put("pendingStop", false)
      .put("occurrenceId", UUID.randomUUID().toString()).put("triggeredAt", System.currentTimeMillis())
    if (alarm.getJSONArray("weekdays").length() == 0) {
      alarm.put("enabled", false).put("registered", false)
    } else {
      alarm.put("triggerAt", next(alarm, System.currentTimeMillis()))
      try {
        register(context, alarm)
        alarm.put("registered", true)
      } catch (error: Exception) {
        alarm.put("registered", false)
        android.util.Log.e("LearningAlarm", "Could not reschedule repeating alarm", error)
      }
    }
    occurrences.put(alarm.getString("occurrenceId"), JSONObject(alarm.toString()))
    write(context, data, occurrences)
    return true
  }

  @Synchronized fun stopped(context: Context, id: String, occurrenceId: String) =
    transition(context, id, occurrenceId, from = "ringing", to = "stopped")

  @Synchronized fun startFailed(context: Context, id: String, occurrenceId: String? = null) {
    val target = occurrenceId ?: get(context, id)?.optString("occurrenceId") ?: return
    transition(context, id, target, from = "ringing", to = "failed")
  }

  /** 서비스를 시작하지 못했던 알람을 다시 울릴 수 있는 상태로 되돌린다. */
  @Synchronized fun reviveFailed(context: Context) {
    pendingOccurrences(context).filter { it.optString("state") == "failed" }.forEach {
      transition(context, it.getString("id"), it.getString("occurrenceId"), from = "failed", to = "ringing")
    }
  }

  private fun transition(context: Context, id: String, occurrenceId: String, from: String, to: String) {
    pendingOccurrences(context)
    val data = read(context)
    val occurrences = readOccurrences(context)
    val occurrence = occurrences.optJSONObject(occurrenceId) ?: return
    if (occurrence.optString("id") != id || occurrence.optString("state") != from) return
    val current = data.optJSONObject(id)?.takeIf { it.optString("occurrenceId") == occurrenceId }
    listOfNotNull(occurrence, current).forEach {
      it.put("state", to).put("pendingStop", to == "stopped")
    }
    write(context, data, occurrences)
  }

  @Synchronized fun setAudioError(context: Context, message: String?) {
    val data = read(context)
    val occurrences = readOccurrences(context)
    var changed = false
    for (id in occurrences.keys()) {
      val alarm = occurrences.getJSONObject(id)
      if (alarm.optString("state") != "ringing") continue
      if (alarm.optString("audioError") == (message ?: "")) continue
      if (message == null) alarm.remove("audioError") else alarm.put("audioError", message)
      val current = data.optJSONObject(alarm.optString("id"))
      if (current != null && current.optString("occurrenceId") == id) {
        if (message == null) current.remove("audioError") else current.put("audioError", message)
      }
      changed = true
    }
    if (changed) write(context, data, occurrences)
  }

  @Synchronized fun acknowledgeOccurrence(context: Context, occurrenceId: String) {
    val data = read(context)
    val occurrences = readOccurrences(context)
    val occurrence = occurrences.optJSONObject(occurrenceId) ?: return
    check(occurrence.optString("state") != "ringing") { "Cannot acknowledge a ringing occurrence" }
    val id = occurrence.getString("id")
    occurrences.remove(occurrenceId)
    val alarm = data.optJSONObject(id)
    if (alarm?.optString("occurrenceId") == occurrenceId) {
      alarm.put("pendingStop", false)
      alarm.remove("occurrenceId")
      alarm.remove("triggeredAt")
      if (alarm.optBoolean("enabled")) alarm.put("state", "scheduled") else data.remove(id)
    }
    write(context, data, occurrences)
  }

  @Synchronized fun restore(context: Context) {
    val data = read(context)
    for (id in data.keys()) {
      val alarm = data.getJSONObject(id)
      if (!alarm.optBoolean("enabled")) continue
      if (!canSchedule(context)) continue
      alarm.put("triggerAt", next(alarm, System.currentTimeMillis()))
      try {
        register(context, alarm)
        alarm.put("registered", true)
      } catch (error: Exception) {
        alarm.put("registered", false)
        android.util.Log.e("LearningAlarm", "Could not restore alarm", error)
      }
    }
    write(context, data)
  }

  fun asMap(alarm: JSONObject): Map<String, Any> = mapOf(
    "id" to alarm.getString("id"), "title" to alarm.getString("title"),
    "hour" to alarm.getInt("hour"), "minute" to alarm.getInt("minute"),
    "weekdays" to (0 until alarm.getJSONArray("weekdays").length()).map { alarm.getJSONArray("weekdays").getInt(it) },
    "enabled" to alarm.optBoolean("enabled"), "state" to alarm.optString("state", "scheduled"),
    "pendingStop" to alarm.optBoolean("pendingStop"),
    "registered" to alarm.optBoolean("registered", true),
    "audioError" to alarm.optString("audioError"),
    "occurrenceId" to alarm.optString("occurrenceId"),
    "triggeredAt" to alarm.optLong("triggeredAt")
  )
}
