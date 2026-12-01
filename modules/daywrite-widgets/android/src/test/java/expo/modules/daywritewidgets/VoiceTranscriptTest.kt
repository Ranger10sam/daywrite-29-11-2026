package expo.modules.daywritewidgets

import android.speech.SpeechRecognizer
import org.junit.Assert.*
import org.junit.Test

class VoiceTranscriptTest {
  @Test fun recoversTheLatestNonBlankPartialOnNoMatchOrSpeechTimeout() {
    val transcript = VoiceTranscript()
    transcript.update("First")
    transcript.update(" First words ")
    transcript.update(" ")
    assertEquals("First words", transcript.recover(SpeechRecognizer.ERROR_NO_MATCH))
    assertEquals("First words", transcript.recover(SpeechRecognizer.ERROR_SPEECH_TIMEOUT))
    assertNull(transcript.recover(SpeechRecognizer.ERROR_NETWORK))
  }

  @Test fun finalResultsTakePriorityAndEmptyResultsCanUsePartial() {
    val transcript = VoiceTranscript()
    assertNull(transcript.recover(SpeechRecognizer.ERROR_NO_MATCH))
    assertNull(transcript.finish(null))
    transcript.update("partial")
    assertEquals("complete", transcript.finish(" complete "))
    assertEquals("partial", transcript.finish(null))
  }

  @Test fun noMatchIsExplainedWithoutAnOpaqueErrorCode() {
    val message = voiceErrorMessage(SpeechRecognizer.ERROR_NO_MATCH)
    assertTrue(message.contains("No speech was recognized"))
    assertTrue(message.contains("draft is safe"))
    assertFalse(message.contains("code 7"))
  }
}
