package expo.modules.alarm

import android.app.Activity
import android.app.KeyguardManager
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.view.Gravity
import android.view.KeyEvent
import android.view.ViewGroup
import android.view.WindowManager
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import org.json.JSONObject

private val BACKGROUND_COLOR = Color.parseColor("#171827")
private val VOLUME_KEYS = setOf(
  KeyEvent.KEYCODE_VOLUME_UP, KeyEvent.KEYCODE_VOLUME_DOWN, KeyEvent.KEYCODE_VOLUME_MUTE
)

/** 잠금 화면 위에 뜨는 알람 화면. 알람을 끌 수는 없고, 앱을 열어 문제를 풀게 한다. */
class AlarmActivity : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    showOverLockScreen()
    val alarm = findRingingAlarm()
    if (alarm == null) openApp() else setContentView(createLayout(alarm))
  }

  override fun onKeyDown(keyCode: Int, event: KeyEvent): Boolean =
    keyCode in VOLUME_KEYS || super.onKeyDown(keyCode, event)

  private fun findRingingAlarm(): JSONObject? {
    val occurrenceId = intent.getStringExtra("occurrenceId")
    return AlarmStore.pendingOccurrences(this)
      .firstOrNull { it.isRinging && it.optString("occurrenceId") == occurrenceId }
      ?: AlarmStore.ringing(this)
  }

  private fun createLayout(alarm: JSONObject) = LinearLayout(this).apply {
    orientation = LinearLayout.VERTICAL
    gravity = Gravity.CENTER
    setPadding(64, 64, 64, 64)
    setBackgroundColor(BACKGROUND_COLOR)
    addView(createText("%02d:%02d".format(alarm.getInt("hour"), alarm.getInt("minute")), 72f))
    addView(createText(alarm.getString("title"), 24f))
    addView(createText(alarm.label("ringing", "Solve the question to turn off the alarm"), 16f))
    addView(Button(context).apply {
      text = alarm.label("solve", "Solve")
      textSize = 20f
      setOnClickListener { unlockAndOpenApp() }
    }, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
  }

  private fun createText(value: String, size: Float) = TextView(this).apply {
    text = value
    textSize = size
    gravity = Gravity.CENTER
    setTextColor(Color.WHITE)
    setPadding(0, 0, 0, 48)
  }

  private fun showOverLockScreen() {
    if (Build.VERSION.SDK_INT >= 27) {
      setShowWhenLocked(true)
      setTurnScreenOn(true)
    } else {
      @Suppress("DEPRECATION")
      window.addFlags(
        WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
      )
    }
    window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
  }

  private fun unlockAndOpenApp() {
    val keyguard = getSystemService(KeyguardManager::class.java)
    if (Build.VERSION.SDK_INT < 26 || !keyguard.isKeyguardLocked) {
      openApp()
      return
    }
    keyguard.requestDismissKeyguard(this, object : KeyguardManager.KeyguardDismissCallback() {
      override fun onDismissSucceeded() = openApp()
    })
  }

  private fun openApp() {
    packageManager.getLaunchIntentForPackage(packageName)?.let(::startActivity)
    finish()
  }
}
