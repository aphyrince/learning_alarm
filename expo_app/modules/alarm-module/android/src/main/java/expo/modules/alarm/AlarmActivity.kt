package expo.modules.alarm

import android.app.Activity
import android.os.Build
import android.os.Bundle
import android.view.Gravity
import android.view.WindowManager
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView

class AlarmActivity : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    if (Build.VERSION.SDK_INT >= 27) {
      setShowWhenLocked(true)
      setTurnScreenOn(true)
    } else {
      @Suppress("DEPRECATION")
      window.addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON)
    }
    val id = intent.getStringExtra("alarmId")
    val occurrenceId = intent.getStringExtra("occurrenceId")
    val alarm = occurrenceId?.let { occurrence ->
      AlarmStore.pendingOccurrences(this).firstOrNull { it.optString("occurrenceId") == occurrence }
    } ?: id?.let { AlarmStore.get(this, it) }
    if (id == null || alarm == null) {
      openApp()
      return
    }
    if (intent.action == "stop") {
      AlarmService.stopAlarm(this, id, occurrenceId)
      openApp()
      return
    }
    val layout = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      gravity = Gravity.CENTER
      setPadding(32, 32, 32, 32)
    }
    layout.addView(TextView(this).apply {
      text = alarm.optString("title", "학습 알람")
      textSize = 28f
      gravity = Gravity.CENTER
    })
    layout.addView(Button(this).apply {
      text = if (alarm.optString("state") == "ringing") "알람 끄기" else "앱 열기"
      setOnClickListener {
        if (alarm.optString("state") == "ringing") AlarmService.stopAlarm(this@AlarmActivity, id, occurrenceId)
        openApp()
      }
    })
    setContentView(layout)
  }

  private fun openApp() {
    packageManager.getLaunchIntentForPackage(packageName)?.let { startActivity(it) }
    finish()
  }
}
