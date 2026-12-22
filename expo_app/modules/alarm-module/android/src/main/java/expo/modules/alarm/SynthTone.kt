package expo.modules.alarm

import android.content.Context
import android.net.Uri
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.PI
import kotlin.math.exp
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sin

/**
 * 기기 기본음에 없는 알람음을 직접 합성한다. 소리는 iOS의 AlarmTone.swift와 같다.
 * 끊김 없이 반복되도록 모든 패턴의 주기는 [DURATION_SECONDS]를 나누어떨어지게 한다.
 */
internal object SynthTone {
  val types = setOf("siren", "digital", "bell", "marimba")

  private const val SAMPLE_RATE = 22_050
  private const val DURATION_SECONDS = 4
  private const val AMPLITUDE = 0.8

  // 소리를 바꾸면 이미 만들어 둔 파일을 다시 쓰지 않도록 올린다.
  private const val VERSION = 1

  private val marimbaNotes =
    doubleArrayOf(523.25, 659.25, 783.99, 1046.5, 783.99, 659.25, 587.33, 783.99)

  /** 합성한 WAV 파일의 주소. 잠금을 풀기 전에도 울릴 수 있게 기기 보호 저장소에 둔다. */
  @Synchronized
  fun uri(context: Context, type: String): Uri {
    require(type in types) { "Unknown synthesized sound $type" }
    val directory = context.createDeviceProtectedStorageContext().cacheDir
    val file = File(directory, "alarm-tone-v$VERSION-$type.wav")
    if (!file.exists()) {
      val temporary = File(directory, "${file.name}.tmp")
      temporary.writeBytes(createWav(type))
      check(temporary.renameTo(file)) { "Could not save synthesized sound $type" }
    }
    return Uri.fromFile(file)
  }

  private fun createWav(type: String): ByteArray {
    val sampleCount = SAMPLE_RATE * DURATION_SECONDS
    val dataSize = sampleCount * 2
    val buffer = ByteBuffer.allocate(44 + dataSize).order(ByteOrder.LITTLE_ENDIAN)
    buffer.put("RIFF".toByteArray(Charsets.US_ASCII))
    buffer.putInt(36 + dataSize)
    buffer.put("WAVEfmt ".toByteArray(Charsets.US_ASCII))
    buffer.putInt(16)
    buffer.putShort(1)
    buffer.putShort(1)
    buffer.putInt(SAMPLE_RATE)
    buffer.putInt(SAMPLE_RATE * 2)
    buffer.putShort(2)
    buffer.putShort(16)
    buffer.put("data".toByteArray(Charsets.US_ASCII))
    buffer.putInt(dataSize)
    for (index in 0 until sampleCount) {
      val value = wave(type, index.toDouble() / SAMPLE_RATE) * AMPLITUDE
      buffer.putShort((value * Short.MAX_VALUE).roundToInt().toShort())
    }
    return buffer.array()
  }

  /** -1에서 1 사이의 파형 값. */
  private fun wave(type: String, time: Double): Double = when (type) {
    // 600Hz와 1200Hz 사이를 2초마다 오르내린다.
    "siren" -> sin(2 * PI * (900 * time - 300 / PI * sin(PI * time)))
    // 1초마다 짧게 네 번 울리는 전자시계 소리.
    "digital" -> {
      val phase = time % 1.0
      val position = phase % 0.125
      if (phase < 0.5 && position < 0.07) {
        val angle = 2 * PI * 2048 * position
        (sin(angle) + sin(3 * angle) / 3) * envelope(position, 0.07)
      } else {
        0.0
      }
    }
    // 2초마다 한 번 치고 길게 울리는 종.
    "bell" -> {
      val position = time % 2.0
      val angle = 2 * PI * 660 * position
      val ring = 0.5 * sin(angle) * exp(-2.0 * position) +
        0.25 * sin(2 * angle) * exp(-3.0 * position) +
        0.15 * sin(2.76 * angle) * exp(-4.5 * position) +
        0.1 * sin(5.4 * angle) * exp(-7.0 * position)
      ring * envelope(position, 2.0)
    }
    // 0.25초마다 한 음씩 두드리는 멜로디.
    else -> {
      val phase = time % 2.0
      val position = phase % 0.25
      val angle = 2 * PI * marimbaNotes[(phase / 0.25).toInt() % marimbaNotes.size] * position
      val tap = 0.8 * sin(angle) * exp(-9.0 * position) +
        0.2 * sin(4 * angle) * exp(-20.0 * position)
      tap * envelope(position, 0.25)
    }
  }

  /** 시작과 끝에서 '틱' 소리가 나지 않게 한다. */
  private fun envelope(position: Double, duration: Double): Double =
    min(1.0, min(position / 0.003, (duration - position) / 0.02)).coerceAtLeast(0.0)
}
