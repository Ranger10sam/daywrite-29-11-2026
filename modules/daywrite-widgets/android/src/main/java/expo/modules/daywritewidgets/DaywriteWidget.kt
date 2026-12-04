package expo.modules.daywritewidgets

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.widget.RemoteViews
import org.json.JSONObject
import java.text.NumberFormat
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import kotlin.math.roundToInt

open class DaywriteWidget(private val kind: String) : AppWidgetProvider() {
  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
    ids.forEach { id -> render(context, manager, id) }
  }

  override fun onReceive(context: Context, intent: Intent) {
    super.onReceive(context, intent)
    if (intent.action in listOf(Intent.ACTION_DATE_CHANGED, Intent.ACTION_TIME_CHANGED, Intent.ACTION_TIMEZONE_CHANGED)) {
      val manager = AppWidgetManager.getInstance(context)
      onUpdate(context, manager, manager.getAppWidgetIds(ComponentName(context, javaClass)))
    }
  }

  private fun render(context: Context, manager: AppWidgetManager, id: Int) {
    val snapshot = runCatching { JSONObject(context.getSharedPreferences("daywrite_widgets", 0).getString("snapshot", "{}") ?: "{}") }.getOrDefault(JSONObject())
    val zone = runCatching { ZoneId.of(snapshot.optString("timezone", ZoneId.systemDefault().id)) }.getOrDefault(ZoneId.systemDefault())
    val today = LocalDate.now(zone).toString()
    val all = snapshot.optJSONArray("missions")
    val todayMissions = (0 until (all?.length() ?: 0)).mapNotNull { all?.optJSONObject(it) }.filter { it.optString("date") == today }
    val completed = todayMissions.count { it.optString("status") == "completed" }
    val remaining = todayMissions.filter { it.optString("status") in listOf("scheduled", "partial", "in_progress") }
    val selectedId = snapshot.optString("selectedJourneyId")
    val journeys = snapshot.optJSONArray("journeys")
    val journey = (0 until (journeys?.length() ?: 0)).mapNotNull { journeys?.optJSONObject(it) }.firstOrNull { it.optString("id") == selectedId }
      ?: journeys?.optJSONObject(0)
    val entitled = snapshot.optBoolean("pro", false) && runCatching { Instant.parse(snapshot.optString("proExpiresAt")).isAfter(Instant.now()) }.getOrDefault(false)
    val pro = kind == "pro" && entitled
    val views = RemoteViews(context.packageName, R.layout.daywrite_widget)
    views.setTextViewText(R.id.brand, if (pro) "DAYWRITE · PRO" else "DAYWRITE")
    var link = "daywrite://calendar"
    var progress = 0
    if (!snapshot.has("journal") && snapshot.length() > 0) when (kind) {
      "journey" -> {
        val current = journey?.optDouble("currentValue", 0.0) ?: 0.0
        val target = journey?.optDouble("targetValue", 0.0) ?: 0.0
        progress = if (target > 0) ((current / target) * 100).roundToInt().coerceIn(0, 100) else 0
        if (journey?.has("progressPercent") == true) progress = journey.optDouble("progressPercent").roundToInt().coerceIn(0, 100)
        views.setTextViewText(R.id.eyebrow, "YOUR JOURNEY")
        views.setTextViewText(R.id.title, journey?.optString("title") ?: "Your next chapter awaits")
        val number = NumberFormat.getNumberInstance().apply { maximumFractionDigits = 2 }
        views.setTextViewText(R.id.detail, if (journey != null) "${number.format(current)} / ${number.format(target)} ${journey.optString("unit")} · $progress%\n${journey.optString("nextMilestone", "One step at a time")}" else "Create a journey in Daywrite to see your progress here.")
        if (journey != null) link = journey.optString("url", "daywrite://journey/${journey.optString("id")}")
      }
      "overview" -> {
        views.setTextViewText(R.id.eyebrow, "TODAY, AT YOUR PACE")
        views.setTextViewText(R.id.title, "$completed of ${todayMissions.size} steps complete")
        views.setTextViewText(R.id.detail, if (todayMissions.isEmpty()) "A little space to rest. See your upcoming steps in Daywrite." else "${remaining.size} remaining · Your completed work stays with you.")
        progress = if (todayMissions.isNotEmpty()) completed * 100 / todayMissions.size else 0
        if (snapshot.has("companionSummary")) {
          views.setTextViewText(R.id.title, "Your work counts")
          views.setTextViewText(R.id.detail, snapshot.optString("companionSummary"))
          link = "daywrite://"
        }
      }
      "pro" -> {
        views.setTextViewText(R.id.eyebrow, if (entitled) "ONE DAY CLOSER" else "DAYWRITE PRO COMPACT")
        views.setTextViewText(R.id.title, if (entitled) "$completed steps forward today" else "A little more possibility")
        views.setTextViewText(R.id.detail, if (entitled) (remaining.firstOrNull()?.optString("title") ?: "Your next meaningful step starts in Daywrite.") else "Open Daywrite to view Pro themes and subscription options.")
        if (!entitled) link = "daywrite://subscription"
        progress = if (todayMissions.isNotEmpty()) completed * 100 / todayMissions.size else 0
      }
      else -> {
        val next = remaining.firstOrNull()
        views.setTextViewText(R.id.eyebrow, "TODAY'S MISSION")
        views.setTextViewText(R.id.title, next?.optString("title") ?: if (todayMissions.isEmpty()) "Room to breathe" else "Your work counts")
        views.setTextViewText(R.id.detail, if (next != null) "${next.optInt("minutes")} minutes · ${next.optString("journeyTitle")}\nTap to take your next small step." else "Open Daywrite to plan what comes next. One day closer, your way.")
        if (next != null) link = "daywrite://mission/${next.optString("id")}"
        else if (snapshot.has("guidance")) {
          val guidance = snapshot.getJSONObject("guidance")
          views.setTextViewText(R.id.eyebrow, "A SUGGESTED NEXT STEP")
          views.setTextViewText(R.id.title, guidance.optString("title"))
          views.setTextViewText(R.id.detail, "${guidance.optInt("minutes")} minutes if it fits today. Tap to review.")
          link = guidance.optString("url", "daywrite://")
        }
        progress = if (todayMissions.isNotEmpty()) completed * 100 / todayMissions.size else 0
      }
    }
    val journal = snapshot.optJSONObject("journal")
    if (journal != null || snapshot.length() == 0) {
      val counts = journal?.optJSONObject("moments")
      val moments = counts?.optInt(today) ?: if (journal?.optString("date") == today) journal.optInt("pages") else 0
      val routine = journal?.optJSONObject("routine")?.optJSONObject(today)
      val planned = routine?.optInt("planned") ?: 0
      val done = routine?.optInt("done") ?: 0
      val day = LocalDate.parse(today)
      val daysLogged = (0L..6L).count { (counts?.optInt(day.minusDays(it).toString()) ?: 0) > 0 }
      link = "daywrite://"
      if (pro) {
        val cells = intArrayOf(R.id.activity_day_0, R.id.activity_day_1, R.id.activity_day_2, R.id.activity_day_3, R.id.activity_day_4, R.id.activity_day_5, R.id.activity_day_6)
        views.setViewVisibility(R.id.week_activity, android.view.View.VISIBLE)
        cells.forEachIndexed { index, cell ->
          val date = day.minusDays((6-index).toLong()).toString()
          val count = counts?.optInt(date) ?: 0
          val color = if (count > 0) "#478762" else "#D8D6CF"
          views.setInt(cell, "setBackgroundColor", android.graphics.Color.parseColor(color))
          views.setContentDescription(cell, "$date: $count moments")
        }
      } else {
        views.setViewVisibility(R.id.week_activity, android.view.View.GONE)
      }
      when(kind) {
        "journey" -> {
          link = "daywrite:///?lens=habits"
          views.setTextViewText(R.id.eyebrow, "DAILY ROUTINE")
          views.setTextViewText(R.id.title, if(routine == null) "Open your routine" else "$done of $planned habits complete")
          views.setTextViewText(R.id.detail, if(planned == 0) "Open Daywrite to see your habits." else "Tap to review today’s routine.")
          progress = if(planned == 0) 0 else done * 100 / planned
        }
        "overview" -> {
          views.setTextViewText(R.id.eyebrow, "TODAY AT A GLANCE")
          views.setTextViewText(R.id.title, "$moments " + if(moments == 1) "moment" else "moments")
          views.setTextViewText(R.id.detail, if(routine == null) "Open Daywrite to refresh your routine." else "$done of $planned habits complete")
          progress = if(planned == 0) 0 else done * 100 / planned
        }
        "pro" -> {
          views.setTextViewText(R.id.eyebrow, "WEEK IN REVIEW")
          views.setTextViewText(R.id.title, if(entitled) "$daysLogged of 7 days journaled" else "Weekly journal activity")
          views.setTextViewText(R.id.detail, if(entitled) "Tap to explore your insights." else "Available with Daywrite Pro.")
          link = if(entitled) "daywrite://insights" else "daywrite://profile"
          progress = if(entitled) daysLogged * 100 / 7 else 0
        }
        else -> {
          views.setTextViewText(R.id.eyebrow, "TODAY’S MOMENTS")
          views.setTextViewText(R.id.title, if(moments == 0) "A moment for your day" else "$moments " + if(moments == 1) "moment today" else "moments today")
          views.setTextViewText(R.id.detail, "Tap to open your journal.")
          progress = if(moments > 0) 100 else 0
        }
      }
    }
    views.setViewVisibility(R.id.progress, if(pro) android.view.View.GONE else android.view.View.VISIBLE)
    views.setProgressBar(R.id.progress, 100, progress, false)
    val intent = Intent(Intent.ACTION_VIEW, Uri.parse(link)).apply { setPackage(context.packageName); flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP }
    val pending = PendingIntent.getActivity(context, id, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    views.setOnClickPendingIntent(R.id.widget_root, pending)
    manager.updateAppWidget(id, views)
  }

  companion object {
    fun refreshAll(context: Context) {
      val manager = AppWidgetManager.getInstance(context)
      listOf(TodayMissionWidget::class.java, JourneyProgressWidget::class.java, DailyOverviewWidget::class.java, ProCompactWidget::class.java).forEach { provider ->
        val component = ComponentName(context, provider)
        val ids = manager.getAppWidgetIds(component)
        if (ids.isNotEmpty()) context.sendBroadcast(Intent(context, provider).setAction(AppWidgetManager.ACTION_APPWIDGET_UPDATE).putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, ids))
      }
    }
  }
}
class TodayMissionWidget : DaywriteWidget("today")
class JourneyProgressWidget : DaywriteWidget("journey")
class DailyOverviewWidget : DaywriteWidget("overview")
class ProCompactWidget : DaywriteWidget("pro")
