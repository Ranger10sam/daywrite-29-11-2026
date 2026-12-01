package expo.modules.daywritewidgets

import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import expo.modules.kotlin.Promise

/** OS recognition owns audio; Daywrite never writes raw recordings to disk. */
class VoiceCapture(private val emit: (Map<String, Any>) -> Unit = {}) {
  private var silence = 0
  private val grace = object : Runnable { override fun run() { if (pending == null) return; silence++; if(silence >= 3) { recognizer?.stopListening(); return }; emit(mapOf("remaining" to (3-silence))); main.postDelayed(this,1000) } }
  private fun resumeGrace() { silence=0;main.removeCallbacks(grace);main.postDelayed(grace,1000) }
  private var recognizer: SpeechRecognizer? = null
  private var pending: Promise? = null
  private var generation = 0
  private val main = Handler(Looper.getMainLooper())
  private val timeout = Runnable { fail("Voice input timed out. Your previous text is safe; try again or type instead.") }
  fun start(context: Context, promise: Promise) { main.post {
    if (pending != null) { promise.reject("VOICE_BUSY", "Voice input is already active.", null); return@post }
    if (!SpeechRecognizer.isRecognitionAvailable(context)) { promise.reject("VOICE_UNAVAILABLE", "No speech recognition service is installed. Type instead.", null); return@post }
    pending = promise
    val currentGeneration = ++generation
    val transcript = VoiceTranscript()
    try {
      recognizer = SpeechRecognizer.createSpeechRecognizer(context)
      recognizer!!.setRecognitionListener(object : RecognitionListener {
        override fun onReadyForSpeech(params: Bundle?) { if(currentGeneration==generation)resumeGrace() }
        override fun onBeginningOfSpeech() { if(currentGeneration==generation)resumeGrace() }
        override fun onRmsChanged(rmsdB: Float) { if(currentGeneration != generation)return;emit(mapOf("level" to ((rmsdB+2)/12).coerceIn(0f,1f)));if(rmsdB>2)resumeGrace() }
        override fun onBufferReceived(buffer: ByteArray?) {}
        override fun onEndOfSpeech() { if(currentGeneration==generation)resumeGrace() }
        override fun onPartialResults(partialResults: Bundle?) {
          if (currentGeneration == generation) { val text=partialResults?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull();transcript.update(text);if(text!=null)emit(mapOf("text" to text));resumeGrace() }
        }
        override fun onEvent(eventType: Int, params: Bundle?) {}
        override fun onError(error: Int) {
          if (currentGeneration != generation) return
          val partial = transcript.recover(error)
          if (partial != null) {
            val callback = pending
            cleanup()
            callback?.resolve(partial)
          } else if (error == SpeechRecognizer.ERROR_NO_MATCH || error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT) {
            val callback=pending;cleanup();callback?.resolve("")
          } else fail(voiceErrorMessage(error))
        }
        override fun onResults(results: Bundle?) {
          if (currentGeneration != generation) return
          val text = transcript.finish(results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull())
          val callback = pending
          cleanup()
          if (text.isNullOrBlank()) callback?.reject("VOICE_EMPTY", "No speech was recognized. Please try again.", null)
          else callback?.resolve(text)
        }
      })
      val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
        .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
        .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
        .putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 3000L)
        .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
      recognizer!!.startListening(intent)
      main.postDelayed(timeout, 60000)
    } catch (_: Exception) { fail("Voice capture is unavailable. Your text draft is safe.") }
  } }
  fun stop() { main.post { recognizer?.stopListening() } }
  fun cancel() { main.post { fail("Voice input cancelled. Your existing text is unchanged.") } }
  private fun fail(message: String) { val callback = pending; cleanup(); callback?.reject("VOICE_FAILED", message, null) }
  private fun cleanup() { generation++; main.removeCallbacks(timeout); main.removeCallbacks(grace); pending = null; val previous = recognizer; recognizer = null; previous?.cancel(); previous?.destroy() }
}
