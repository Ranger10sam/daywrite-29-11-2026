package expo.modules.daywritewidgets

import android.speech.SpeechRecognizer

internal class VoiceTranscript {
  private var partial: String? = null

  fun update(text: String?) {
    text?.trim()?.takeIf { it.isNotEmpty() }?.let { partial = it }
  }

  fun finish(text: String?): String? = text?.trim()?.takeIf { it.isNotEmpty() } ?: partial

  fun recover(error: Int): String? =
    if (error == SpeechRecognizer.ERROR_NO_MATCH || error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT) partial else null
}

internal fun voiceErrorMessage(error: Int): String = when (error) {
  SpeechRecognizer.ERROR_NO_MATCH, SpeechRecognizer.ERROR_SPEECH_TIMEOUT ->
    "No speech was recognized. Try again, speak clearly after tapping Speak, and check your device's speech language. Your draft is safe."
  SpeechRecognizer.ERROR_NETWORK, SpeechRecognizer.ERROR_NETWORK_TIMEOUT ->
    "Speech recognition could not connect. Check your internet connection and try again. Your draft is safe."
  SpeechRecognizer.ERROR_AUDIO ->
    "The microphone could not capture audio. Check that no other app is using it and try again. Your draft is safe."
  SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS ->
    "Microphone access is unavailable. Enable microphone permission in Android settings. Your draft is safe."
  SpeechRecognizer.ERROR_RECOGNIZER_BUSY ->
    "The speech recognizer is busy. Close other voice apps and try again. Your draft is safe."
  else -> "Speech recognition could not finish (code $error). Your draft is safe; retry or type instead."
}
