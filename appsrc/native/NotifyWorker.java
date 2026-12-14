package mx.jiayoulaomo.app;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import androidx.annotation.NonNull;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.work.Constraints;
import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.PeriodicWorkRequest;
import androidx.work.WorkManager;
import androidx.work.Worker;
import androidx.work.WorkerParameters;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.TimeUnit;
import org.json.JSONObject;

// App 关着也能提醒：安卓每隔约 15 分钟叫醒一次，拿这台手机的暗号问数据库“现在有几条等我处理”（notify.sql 里的 notif_check），
// 只拿回几个数字。比上次多了就弹通知；第一次只记下数字，不弹。
public class NotifyWorker extends Worker {
  static final String WORK = "jyl-notify", CH = "jyl-alerts";

  public NotifyWorker(@NonNull Context c, @NonNull WorkerParameters p) { super(c, p); }

  static SharedPreferences prefs(Context c) { return c.getSharedPreferences("jyl_notify", Context.MODE_PRIVATE); }

  static void schedule(Context c) {
    Constraints k = new Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build();
    PeriodicWorkRequest r = new PeriodicWorkRequest.Builder(NotifyWorker.class, 15, TimeUnit.MINUTES).setConstraints(k).build();
    WorkManager.getInstance(c).enqueueUniquePeriodicWork(WORK, ExistingPeriodicWorkPolicy.UPDATE, r);
  }

  static void cancel(Context c) { WorkManager.getInstance(c).cancelUniqueWork(WORK); }

  @NonNull
  @Override
  public Result doWork() {
    Context c = getApplicationContext();
    SharedPreferences sp = prefs(c);
    if (!sp.getBoolean("on", false)) return Result.success();
    String url = sp.getString("url", ""), key = sp.getString("key", ""), tok = sp.getString("tok", "");
    if (url.isEmpty() || key.isEmpty() || tok.isEmpty()) return Result.success();
    JSONObject res;
    try {
      HttpURLConnection h = (HttpURLConnection) new URL(url.replaceAll("/+$", "") + "/rest/v1/rpc/notif_check").openConnection();
      h.setConnectTimeout(15000); h.setReadTimeout(20000); h.setRequestMethod("POST"); h.setDoOutput(true);
      h.setRequestProperty("apikey", key); h.setRequestProperty("Content-Type", "application/json"); h.setRequestProperty("Accept", "application/json");
      JSONObject body = new JSONObject(); body.put("p_tok", tok);
      try (OutputStream os = h.getOutputStream()) { os.write(body.toString().getBytes(StandardCharsets.UTF_8)); }
      int code = h.getResponseCode();
      if (code < 200 || code >= 300) return Result.success();
      ByteArrayOutputStream bo = new ByteArrayOutputStream();
      try (InputStream in = h.getInputStream()) { byte[] buf = new byte[4096]; int n; while ((n = in.read(buf)) > 0) bo.write(buf, 0, n); }
      res = new JSONObject(bo.toString("UTF-8"));
    } catch (Exception e) { return Result.success(); }
    if (!res.optBoolean("ok", false)) return Result.success();
    boolean es = "es".equals(sp.getString("lang", "zh")), init = sp.getBoolean("init", false);
    SharedPreferences.Editor ed = sp.edit();
    String[] ks = { "up", "apv", "del", "req", "out" };
    for (int i = 0; i < ks.length; i++) {
      if (!res.has(ks[i])) continue;
      int now = res.optInt(ks[i], 0), before = sp.getInt("n_" + ks[i], 0);
      // 新加的提醒第一次只记下数字，不把以前的都弹出来
      if (init && sp.contains("n_" + ks[i]) && now > before) show(c, i + 1, text(ks[i], now, es), es);
      ed.putInt("n_" + ks[i], now);
    }
    ed.putBoolean("init", true).apply();
    return Result.success();
  }

  static String text(String k, int n, boolean es) {
    switch (k) {
      case "up": return es ? "Hay fotos nuevas por confirmar (" + n + " en total)" : "有新上传的图片等你确认（现在共 " + n + " 张）";
      case "apv": return es ? "Hay cosas nuevas por aprobar (" + n + " en total)" : "待审批有新的（现在共 " + n + " 条）";
      case "req": return es ? "Alguien pidió cambiar un pedido (" + n + " por responder)" : "有人申请改单，等你同意（现在共 " + n + " 条）";
      case "out": return es ? "Uno de tus pedidos ya salió" : "你开的单已经出库了";
      default: return es ? "Alguien pidió borrar algo (" + n + " por confirmar)" : "有人申请删除，等你确认（现在共 " + n + " 条）";
    }
  }

  static void show(Context c, int id, String msg, boolean es) {
    NotificationManagerCompat nm = NotificationManagerCompat.from(c);
    if (!nm.areNotificationsEnabled()) return;
    if (android.os.Build.VERSION.SDK_INT >= 26) {
      NotificationChannel ch = new NotificationChannel(CH, es ? "Avisos" : "提醒", NotificationManager.IMPORTANCE_DEFAULT);
      c.getSystemService(NotificationManager.class).createNotificationChannel(ch);
    }
    Intent open = c.getPackageManager().getLaunchIntentForPackage(c.getPackageName());
    PendingIntent pi = open == null ? null : PendingIntent.getActivity(c, id, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    NotificationCompat.Builder b = new NotificationCompat.Builder(c, CH)
      .setSmallIcon(R.drawable.ic_stat_jyl).setContentTitle("Ora").setContentText(msg)
      .setStyle(new NotificationCompat.BigTextStyle().bigText(msg)).setAutoCancel(true).setPriority(NotificationCompat.PRIORITY_DEFAULT);
    if (pi != null) b.setContentIntent(pi);
    try { nm.notify(id, b.build()); } catch (SecurityException e) { }
  }
}
