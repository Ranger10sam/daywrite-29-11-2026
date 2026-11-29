package expo.modules.daywritewidgets

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONObject

class DaywriteWidgetsModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("DaywriteWidgets")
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
