package expo.modules.daywritewidgets

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Typeface
import android.net.Uri
import android.util.TypedValue
import android.view.View
import android.widget.RemoteViews
import org.json.JSONObject
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.TextStyle
import java.util.Locale

enum class WidgetFace(val layout: Int, val link: String, val pro: Boolean = false) {
  MOMENTS(R.layout.daywrite_widget_moments, "daywrite://logs"),
  ROUTINE(R.layout.daywrite_widget_routine, "daywrite:///?lens=habits"),
  OVERVIEW(R.layout.daywrite_widget_overview, "daywrite://"),
  QUOTE(R.layout.daywrite_widget_quote, "daywrite://"),
  MOODS(R.layout.daywrite_widget_moods, "daywrite://insights?lens=moods", true),
  RHYTHM(R.layout.daywrite_widget_rhythm, "daywrite://insights?lens=habits", true)
}

open class DaywriteWidget(private val face: WidgetFace) : AppWidgetProvider() {
  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
    val saved = context.getSharedPreferences("daywrite_widgets", 0).getString("snapshot", null)
    val snapshot = runCatching { JSONObject(saved ?: "{}") }.getOrDefault(JSONObject())
    val zone = runCatching { ZoneId.of(snapshot.optString("timezone")) }.getOrDefault(ZoneId.systemDefault())
    val today = LocalDate.now(zone)
    val journal = snapshot.optJSONObject("journal")
    val entitled = snapshot.optBoolean("pro") && runCatching {
      Instant.parse(snapshot.optString("proExpiresAt")).isAfter(Instant.now())
    }.getOrDefault(false)

    ids.forEach { id ->
      val locked = face.pro && !entitled
      val views = RemoteViews(context.packageName, if (locked) R.layout.daywrite_widget_locked else face.layout)
      if (locked) views.setTextViewText(R.id.title, if (face == WidgetFace.MOODS) "Mood Mix" else "Habit Rhythm")
      else bind(context, views, today, journal)

      val link = if (locked) "daywrite://profile?upgrade=widgets" else face.link
      val intent = Intent(Intent.ACTION_VIEW, Uri.parse(link)).apply {
        setPackage(context.packageName)
        flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
      }
      val pending = PendingIntent.getActivity(context, id, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
      views.setOnClickPendingIntent(R.id.widget_root, pending)
      manager.updateAppWidget(id, views)
    }
  }

  override fun onReceive(context: Context, intent: Intent) {
    super.onReceive(context, intent)
    if (intent.action in listOf(Intent.ACTION_DATE_CHANGED, Intent.ACTION_TIME_CHANGED, Intent.ACTION_TIMEZONE_CHANGED)) {
      val manager = AppWidgetManager.getInstance(context)
      onUpdate(context, manager, manager.getAppWidgetIds(ComponentName(context, javaClass)))
    }
  }

  private fun bind(context: Context, views: RemoteViews, today: LocalDate, journal: JSONObject?) {
    val date = today.toString()
    val moments = journal?.optJSONObject("moments")?.optInt(date) ?: 0
    val routine = journal?.optJSONObject("routine")
    val todayRoutine = routine?.optJSONObject(date)
    val planned = todayRoutine?.optInt("planned") ?: 0
    val done = todayRoutine?.optInt("done") ?: 0
    val week = (6L downTo 0L).map(today::minusDays)
    when (face) {
      WidgetFace.MOMENTS -> {
        views.setTextViewText(R.id.title, moments.toString())
        views.setTextViewTextSize(R.id.title, TypedValue.COMPLEX_UNIT_SP, if (moments < 10) 37f else if (moments < 100) 30f else 20f)
        views.setTextViewText(R.id.detail, when (moments) {
          0 -> "Room for a moment"
          1 -> "Moment logged"
          else -> "Moments logged"
        })
      }
      WidgetFace.ROUTINE -> {
        views.setTextViewText(R.id.title, if (planned == 0) "No habits due today" else "$done of $planned complete")
        views.setViewVisibility(R.id.progress, if (planned == 0) View.GONE else View.VISIBLE)
        views.setProgressBar(R.id.progress, planned.coerceAtLeast(1), done, false)
        views.setTextViewText(R.id.detail, when {
          planned == 0 -> "Open your routine"
          done == planned -> "Today’s routine is complete"
          else -> "${planned - done} left today"
        })
      }
      WidgetFace.OVERVIEW -> {
        views.setTextViewText(R.id.title, moments.toString())
        views.setTextViewText(R.id.detail, if (planned == 0) "–" else "$done/$planned")
      }
      WidgetFace.QUOTE -> views.setTextViewText(R.id.title, quotes[Math.floorMod(today.toEpochDay(), quotes.size.toLong()).toInt()])
      WidgetFace.MOODS -> {
        val daily = journal?.optJSONObject("moodsByDay")
        val bars = moods.map { mood ->
          val count = week.sumOf { daily?.optJSONObject(it.toString())?.optInt(mood.label.lowercase(Locale.ROOT)) ?: 0 }
          Bar(mood.label, count.toString(), count, mood.color)
        }
        views.setTextViewText(R.id.title, if (bars.all { it.value == 0 }) "No mood check-ins this week" else "Last seven days")
        drawChart(context, views, bars, bars.maxOf { it.value })
      }
      WidgetFace.RHYTHM -> {
        val bars = week.map { day ->
          val item = routine?.optJSONObject(day.toString())
          val total = item?.optInt("planned") ?: 0
          val complete = item?.optInt("done") ?: 0
          val percent = if (total == 0) 0 else complete * 100 / total
          Bar(day.dayOfWeek.getDisplayName(TextStyle.SHORT, Locale.getDefault()).take(4),
            if (total == 0) "–" else "$complete/$total", percent, if (percent == 100) "#83B69B" else "#E6A584")
        }
        views.setTextViewText(R.id.title, if (bars.all { it.caption == "–" }) "No habits scheduled this week" else "Completed / scheduled")
        drawChart(context, views, bars, 100, trend = true)
      }
    }
  }

  private data class Mood(val label: String, val color: String)
  private data class Bar(val label: String, val caption: String, val value: Int, val color: String)

  private fun drawChart(context: Context, views: RemoteViews, bars: List<Bar>, max: Int, trend: Boolean = false) {
    // One small bitmap keeps rounded pills consistent across launcher implementations.
    val bitmap = Bitmap.createBitmap(560, 210, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      textAlign = Paint.Align.CENTER
      typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
      textSize = 26f
    }
    val track = context.getColor(R.color.daywrite_widget_track)
    val ink = context.getColor(R.color.daywrite_widget_text)
    val slot = bitmap.width.toFloat() / bars.size
    val half = slot * 0.29f
    fun center(index: Int) = slot * (index + .5f)
    fun y(bar: Bar) = 166f - bar.value.coerceIn(0, 100) * 1.28f
    if (trend) {
      paint.color = track
      paint.strokeWidth = 2f
      for (baseline in listOf(38f, 102f, 166f)) canvas.drawLine(center(0), baseline, center(bars.lastIndex), baseline, paint)
      paint.color = context.getColor(R.color.daywrite_widget_progress)
      paint.strokeWidth = 5f
      paint.strokeCap = Paint.Cap.ROUND
      bars.zipWithNext().forEachIndexed { index, (previous, next) ->
        if (previous.caption != "–" && next.caption != "–") {
          canvas.drawLine(center(index), y(previous), center(index + 1), y(next), paint)
        }
      }
    }
    bars.forEachIndexed { index, bar ->
      val x = center(index)
      if (trend) {
        if (bar.caption != "–") {
          paint.color = Color.parseColor(bar.color)
          canvas.drawCircle(x, y(bar), 8f, paint)
        }
      } else {
        paint.color = track
        canvas.drawRoundRect(x - half, 38f, x + half, 166f, half, half, paint)
        if (bar.value > 0 && max > 0) {
          paint.color = Color.parseColor(bar.color)
          val height = (128f * bar.value / max).coerceIn(8f, 128f)
          canvas.drawRoundRect(x - half, 166f - height, x + half, 166f, half, half, paint)
        }
      }
      paint.color = ink
      canvas.drawText(bar.caption, x, 26f, paint)
      canvas.drawText(bar.label, x, 198f, paint)
    }
    views.setImageViewBitmap(R.id.chart, bitmap)
    views.setContentDescription(R.id.chart, bars.joinToString(", ") { "${it.label} ${it.caption}" })
  }

  companion object {
    private val moods = listOf(
      Mood("Joyful", "#E8AC46"), Mood("Calm", "#7DA896"), Mood("Neutral", "#9695B1"),
      Mood("Tense", "#DE906D"), Mood("Low", "#B18CA9")
    )
    private val quotes = listOf(
      "Small steps still count.",
      "Notice one thing that felt good today.",
      "What would make today a little lighter?",
      "You can begin again from here.",
      "Leave yourself room to rest.",
      "Make space for one thing that matters.",
      "Take a breath. The day is still yours."
    )

    fun refreshAll(context: Context) {
      val manager = AppWidgetManager.getInstance(context)
      listOf(TodayMissionWidget::class.java, JourneyProgressWidget::class.java, DailyOverviewWidget::class.java,
        ProCompactWidget::class.java, DailyQuoteWidget::class.java, HabitRhythmWidget::class.java).forEach { provider ->
        val ids = manager.getAppWidgetIds(ComponentName(context, provider))
        if (ids.isNotEmpty()) {
          context.sendBroadcast(Intent(context, provider).setAction(AppWidgetManager.ACTION_APPWIDGET_UPDATE)
            .putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, ids))
        }
      }
    }
  }
}

class TodayMissionWidget : DaywriteWidget(WidgetFace.MOMENTS)
class JourneyProgressWidget : DaywriteWidget(WidgetFace.ROUTINE)
class DailyOverviewWidget : DaywriteWidget(WidgetFace.OVERVIEW)
class ProCompactWidget : DaywriteWidget(WidgetFace.MOODS)
class DailyQuoteWidget : DaywriteWidget(WidgetFace.QUOTE)
class HabitRhythmWidget : DaywriteWidget(WidgetFace.RHYTHM)
