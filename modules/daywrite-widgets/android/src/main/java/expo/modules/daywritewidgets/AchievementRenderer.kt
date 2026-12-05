package expo.modules.daywritewidgets

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Typeface
import android.text.Layout
import android.text.StaticLayout
import android.text.TextPaint
import android.text.TextUtils
import org.json.JSONObject
import java.io.File
import java.time.LocalDate
import java.util.UUID
import kotlin.math.roundToInt

object AchievementRenderer {
  fun render(context: Context, data: JSONObject): String {
    val title = data.optString("title").take(120)
    val achievement = data.optString("achievement").take(160)
    require(title.isNotBlank() && achievement.isNotBlank()) { "Add a title and achievement" }
    val current = data.optDouble("currentValue", 0.0)
    val target = data.optDouble("targetValue", 0.0)
    val includeProgress = data.optBoolean("includeProgress", true)
    require(current.isFinite() && target.isFinite() && current >= 0 && (!includeProgress || target > 0)) { "Invalid progress" }
    val percent = if (target > 0) ((current / target) * 100).roundToInt().coerceIn(0, 100) else 0
    val date = LocalDate.parse(data.optString("date")).toString()
    val midnight = data.optString("theme") == "midnight"
    val background = Color.parseColor(if (midnight) "#302B40" else "#FFF9F2")
    val text = Color.parseColor(if (midnight) "#FFF9F2" else "#344054")
    val muted = Color.parseColor(if (midnight) "#DDD4F0" else "#52675D")
    val mint = Color.parseColor("#B5DDCA")
    val bitmap = Bitmap.createBitmap(1080, 1350, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    canvas.drawColor(background)
    val paint = Paint(Paint.ANTI_ALIAS_FLAG)
    paint.color = Color.parseColor(if (midnight) "#443D59" else "#E4ECE0")
    canvas.drawCircle(1000f, 40f, 320f, paint)
    paint.color = Color.parseColor(if (midnight) "#393C4B" else "#F0E9F6")
    canvas.drawCircle(40f, 1200f, 280f, paint)
    fun textBlock(value: String, size: Float, y: Float, maxLines: Int, color: Int = text, bold: Boolean = false) {
      val tp = TextPaint(Paint.ANTI_ALIAS_FLAG).apply { this.color = color; textSize = size; typeface = Typeface.create("sans-serif-rounded", if (bold) Typeface.BOLD else Typeface.NORMAL) }
      val layout = StaticLayout.Builder.obtain(value, 0, value.length, tp, 888).setAlignment(Layout.Alignment.ALIGN_NORMAL).setMaxLines(maxLines).setEllipsize(TextUtils.TruncateAt.END).setLineSpacing(5f, 1f).build()
      canvas.save(); canvas.translate(96f, y); layout.draw(canvas); canvas.restore()
    }
    textBlock("DayWrite", 34f, 90f, 1, muted, true)
    textBlock("A meaningful step forward.", 27f, 145f, 1, muted)
    paint.style = Paint.Style.STROKE; paint.strokeWidth = 22f
    paint.color = Color.parseColor(if (midnight) "#514A63" else "#DFE5DD")
    canvas.drawCircle(540f, 430f, 150f, paint)
    paint.color = mint; paint.strokeCap = Paint.Cap.ROUND
    if (includeProgress) canvas.drawArc(RectF(390f, 280f, 690f, 580f), -90f, percent * 3.6f, false, paint)
    paint.style = Paint.Style.FILL; paint.color = text; paint.textSize = 72f; paint.textAlign = Paint.Align.CENTER; paint.typeface = Typeface.create("sans-serif-rounded", Typeface.BOLD)
    canvas.drawText(if (includeProgress) "$percent%" else "ONE", 540f, 450f, paint)
    paint.textSize = 24f; paint.color = muted; paint.typeface = Typeface.create("sans-serif", Typeface.NORMAL)
    canvas.drawText(if (includeProgress) "ONE DAY CLOSER" else "DAY CLOSER", 540f, 498f, paint)
    textBlock(achievement, 64f, 660f, 3, text, true)
    textBlock(title, 32f, 920f, 2, muted)
    if (includeProgress) textBlock("${"%.1f".format(current)} / ${"%.1f".format(target)} ${data.optString("unit").take(40)}", 29f, 1030f, 1, muted)
    val name = data.optString("displayName").take(80)
    textBlock(if (name.isBlank()) date else "$name · $date", 25f, 1150f, 1, muted)
    textBlock("Every day, your way.     formabit.in", 25f, 1220f, 1, muted)
    val directory = File(context.cacheDir, "daywrite-achievements").apply { mkdirs() }
    // Cache-only sharing never writes into a public gallery or needs storage
    // permission. Keep a small rolling cache without touching unrelated files.
    directory.listFiles()?.sortedByDescending { it.lastModified() }?.drop(9)?.forEach { it.delete() }
    val file = File(directory, "daywrite-${UUID.randomUUID()}.png")
    file.outputStream().use { check(bitmap.compress(Bitmap.CompressFormat.PNG, 100, it)) }
    bitmap.recycle()
    return android.net.Uri.fromFile(file).toString()
  }
}
