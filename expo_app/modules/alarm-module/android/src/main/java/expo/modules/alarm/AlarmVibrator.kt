package expo.modules.alarm

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.Build
import android.os.VibrationAttributes
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager

private val PATTERN = longArrayOf(0, 700, 500)
private const val REPEAT_FROM_START = 0
private const val NO_REPEAT = -1

/** 정한 세기로 진동한다. 전원 버튼으로 화면이 꺼지면 시스템이 진동을 멈출 수 있어 다시 시작한다. */
internal class AlarmVibrator(private val context: Context) {
  private val vibrator: Vibrator =
    if (Build.VERSION.SDK_INT >= 31) {
      context.getSystemService(VibratorManager::class.java).defaultVibrator
    } else {
      @Suppress("DEPRECATION")
      context.getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
    }

  private var screenOffReceiver: BroadcastReceiver? = null

  fun start(strength: Int) {
    stop()
    if (strength <= 0) return
    vibrate(strength, REPEAT_FROM_START)
    screenOffReceiver = object : BroadcastReceiver() {
      override fun onReceive(context: Context, intent: Intent) = vibrate(strength, REPEAT_FROM_START)
    }.also { context.registerReceiver(it, IntentFilter(Intent.ACTION_SCREEN_OFF)) }
  }

  fun vibrateOnce(strength: Int) {
    if (strength > 0) vibrate(strength, NO_REPEAT)
  }

  fun stop() {
    screenOffReceiver?.let(context::unregisterReceiver)
    screenOffReceiver = null
    vibrator.cancel()
  }

  private fun vibrate(strength: Int, repeat: Int) {
    if (Build.VERSION.SDK_INT < 26) {
      @Suppress("DEPRECATION")
      vibrator.vibrate(PATTERN, repeat, AlarmSound.attributes)
      return
    }
    val effect = if (vibrator.hasAmplitudeControl()) {
      val amplitude = (strength * 255 / 100).coerceIn(1, 255)
      VibrationEffect.createWaveform(PATTERN, intArrayOf(0, amplitude, 0), repeat)
    } else {
      VibrationEffect.createWaveform(PATTERN, repeat)
    }
    if (Build.VERSION.SDK_INT >= 33) {
      vibrator.vibrate(effect, VibrationAttributes.createForUsage(VibrationAttributes.USAGE_ALARM))
    } else {
      @Suppress("DEPRECATION")
      vibrator.vibrate(effect, AlarmSound.attributes)
    }
  }
}
