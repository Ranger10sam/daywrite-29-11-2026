package expo.modules.daywritewidgets

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONObject
import expo.modules.kotlin.Promise

class DaywriteWidgetsModule : Module() {
  private val voice = VoiceCapture { update -> sendEvent("voiceUpdate", update) }
  private val billing = PlayBilling()
  override fun definition() = ModuleDefinition {
    Name("DaywriteWidgets")
    Events("voiceUpdate")
    AsyncFunction("playOffers") { products: List<String>, promise: Promise ->
      val context=appContext.reactContext
      if(context==null)promise.reject("PLAY_CONTEXT","No application context.",null) else billing.offers(context,products,promise)
    }
    AsyncFunction("playPurchase") { product: String, basePlan: String, offer: String?, account: String, promise: Promise ->
      val activity=appContext.currentActivity
      if(activity==null)promise.reject("PLAY_CONTEXT","Open the app before purchasing.",null) else billing.purchase(activity,product,basePlan,offer,account,promise)
    }
    AsyncFunction("playRestore") { promise: Promise ->
      val context=appContext.reactContext
      if(context==null)promise.reject("PLAY_CONTEXT","No application context.",null) else billing.restore(context,promise)
    }
    AsyncFunction("startVoice") { promise: Promise ->
      val context = appContext.reactContext
      if (context == null) promise.reject("VOICE_CONTEXT", "No active application context.", null)
      else voice.start(context, promise)
    }
    AsyncFunction("stopVoice") { voice.stop() }
    AsyncFunction("cancelVoice") { voice.cancel() }
    OnDestroy { voice.cancel(); billing.destroy() }
    AsyncFunction("updateSnapshot") { json: String ->
      require(json.length <= 500_000) { "Widget snapshot is too large" }
      val snapshot = JSONObject(json)
      require(snapshot.optInt("version") == 1) { "Unsupported widget snapshot version" }
      val context = appContext.reactContext ?: throw IllegalStateException("No application context")
      // commit() is intentional: AsyncFunction runs off the JS thread and the
      // renderer must not observe an older snapshot after this promise resolves.
      check(context.getSharedPreferences("daywrite_widgets", 0).edit().putString("snapshot", json).commit())
      DaywriteWidget.refreshAll(context)
    }
    AsyncFunction("clearSnapshot") {
      val context = appContext.reactContext ?: throw IllegalStateException("No application context")
      check(context.getSharedPreferences("daywrite_widgets", 0).edit().clear().commit())
      DaywriteWidget.refreshAll(context)
    }
    AsyncFunction("renderAchievement") { json: String ->
      require(json.length <= 8192) { "Achievement data is too large" }
      val context = appContext.reactContext ?: throw IllegalStateException("No application context")
      AchievementRenderer.render(context, JSONObject(json))
    }
  }
}
