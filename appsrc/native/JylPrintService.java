package mx.jiayoulaomo.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.hardware.usb.UsbConstants;
import android.hardware.usb.UsbDevice;
import android.hardware.usb.UsbDeviceConnection;
import android.hardware.usb.UsbEndpoint;
import android.hardware.usb.UsbInterface;
import android.hardware.usb.UsbManager;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import android.util.Base64;
import androidx.core.app.NotificationCompat;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import org.json.JSONObject;

// 后台接打印：平板切到别的软件、锁屏也一直在。每隔几秒拿暗号问数据库“有没有要打印的”（print.sql 里的 prn_next），
// 拿到的是发单的手机已经排好版的小票（小票机直接能用的数据），用 USB 发给小票机，打完告诉数据库（prn_done）。
// 通知栏会一直有一条“正在接打印”，这是安卓的规定：后台一直干活的程序必须挂着通知。
public class JylPrintService extends Service {
  static final String CH = "jyl-print", ACT_USB = "mx.jiayoulaomo.app.USB_PERMISSION";
  static final int NID = 4201;
  private volatile boolean run = false;
  private Thread loop;
  private PowerManager.WakeLock wl;
  private UsbDeviceConnection conn;
  private UsbInterface itf;
  private UsbEndpoint ep;
  private UsbDevice dev;
  private long lastAsk = 0;

  static SharedPreferences prefs(Context c) { return c.getSharedPreferences("jyl_print", Context.MODE_PRIVATE); }

  static void start(Context c) {
    Intent i = new Intent(c, JylPrintService.class);
    if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(i); else c.startService(i);
  }

  static void stop(Context c) { c.stopService(new Intent(c, JylPrintService.class)); }

  @Override public IBinder onBind(Intent i) { return null; }

  @Override
  public int onStartCommand(Intent intent, int flags, int startId) {
    SharedPreferences sp = prefs(this);
    Notification n = note(es() ? "Recibiendo impresiones en segundo plano" : "正在后台接打印：别的手机发来的小票会在这台打出来");
    try {
      if (Build.VERSION.SDK_INT >= 29) startForeground(NID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE);
      else startForeground(NID, n);
    } catch (Exception e) { stopSelf(); return START_NOT_STICKY; }
    // 先挂上通知再判断（安卓规定：用 startForegroundService 叫起来的，必须先挂通知，否则 App 会被系统关掉）
    if (!sp.getBoolean("on", false)) { stopForeground(true); stopSelf(); return START_NOT_STICKY; }
    if (wl == null) {
      PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
      wl = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "jyl:print");
      wl.setReferenceCounted(false);
      try { wl.acquire(); } catch (Exception e) {}
    }
    if (!run) { run = true; loop = new Thread(this::work, "jyl-print"); loop.start(); }
    return START_STICKY;
  }

  @Override
  public void onDestroy() {
    run = false;
    if (loop != null) loop.interrupt();
    closeUsb();
    try { if (wl != null && wl.isHeld()) wl.release(); } catch (Exception e) {}
    super.onDestroy();
  }

  private boolean es() { return "es".equals(prefs(this).getString("lang", "zh")); }

  private Notification note(String msg) {
    NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
    if (Build.VERSION.SDK_INT >= 26) {
      NotificationChannel ch = new NotificationChannel(CH, es() ? "Impresora" : "后台接打印", NotificationManager.IMPORTANCE_LOW);
      ch.setShowBadge(false);
      nm.createNotificationChannel(ch);
    }
    Intent open = getPackageManager().getLaunchIntentForPackage(getPackageName());
    PendingIntent pi = open == null ? null : PendingIntent.getActivity(this, NID, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    NotificationCompat.Builder b = new NotificationCompat.Builder(this, CH)
      .setSmallIcon(R.drawable.ic_stat_jyl).setContentTitle("Ora").setContentText(msg)
      .setStyle(new NotificationCompat.BigTextStyle().bigText(msg))
      .setOngoing(true).setOnlyAlertOnce(true).setPriority(NotificationCompat.PRIORITY_LOW);
    if (pi != null) b.setContentIntent(pi);
    return b.build();
  }

  private void status(String zh, String esMsg) {
    prefs(this).edit().putString("st", zh).putLong("st_at", System.currentTimeMillis()).apply();
    try { ((NotificationManager) getSystemService(NOTIFICATION_SERVICE)).notify(NID, note(es() ? esMsg : zh)); } catch (Exception e) {}
  }

  private void work() {
    int idle = 0;
    while (run) {
      long wait = 3000;
      try {
        JSONObject r = rpc("prn_next", new JSONObject().put("p_tok", prefs(this).getString("tok", "")));
        if (r == null) { wait = 10000; }
        else if (!r.optBoolean("ok", false)) {
          status("后台接打印停了：这台平板的登记失效了。打开 App，在打印页面重新打开“后台接打印”。", "La impresión en segundo plano se detuvo: vuelve a activarla en la app.");
          prefs(this).edit().putBoolean("on", false).apply();
          run = false; stopSelf(); return;
        } else if (r.has("id") && !r.isNull("id")) {
          idle = 0;
          String id = r.getString("id"), err = "";
          try {
            byte[] data = Base64.decode(r.optString("bin", ""), Base64.DEFAULT);
            if (data.length == 0) err = "这张小票是空的，请重新发一次。";
            else err = print(data);
          } catch (Exception e) { err = "小票数据坏了，请重新发一次。"; }
          rpc("prn_done", new JSONObject().put("p_tok", prefs(this).getString("tok", "")).put("p_id", id).put("p_err", err));
          if (err.isEmpty()) status("正在后台接打印。刚打好一张（" + new java.text.SimpleDateFormat("HH:mm", java.util.Locale.ROOT).format(new java.util.Date()) + "）。", "Recibiendo impresiones. Se imprimió un ticket.");
          else status("后台接打印：" + err, "Impresión: " + err);
          wait = 300;
        } else {
          idle++;
          if (idle > 600) wait = 5000; // 很久没单子：问得慢一点，省电
        }
      } catch (Exception e) { wait = 10000; }
      try { Thread.sleep(wait); } catch (InterruptedException e) { if (!run) return; }
    }
  }

  // ---- USB 小票机 ----
  private String print(byte[] data) {
    String e = openUsb();
    if (!e.isEmpty()) return e;
    if (sendAll(data)) return "";
    closeUsb(); // 连接是旧的（小票机关过再开、线拔过）：重新连一次再打
    e = openUsb();
    if (!e.isEmpty()) return e;
    if (sendAll(data)) return "";
    closeUsb();
    return "平板连着的小票机没回应：看看小票机开着没有、纸够不够、USB 线插好没有。";
  }

  private boolean sendAll(byte[] d) {
    for (int i = 0; i < d.length; i += 16384) {
      int n = Math.min(16384, d.length - i), done = 0;
      while (done < n) {
        int w = conn.bulkTransfer(ep, d, i + done, Math.min(n - done, ep.getMaxPacketSize() * 64), 7000);
        if (w <= 0) return false;
        done += w;
      }
    }
    return true;
  }

  private String openUsb() {
    UsbManager um = (UsbManager) getSystemService(USB_SERVICE);
    if (conn != null && dev != null && um.getDeviceList().containsValue(dev)) return "";
    closeUsb();
    UsbDevice pick = null; UsbInterface pi = null; UsbEndpoint pe = null;
    for (UsbDevice d : um.getDeviceList().values()) {
      for (int k = 0; k < d.getInterfaceCount(); k++) {
        UsbInterface f = d.getInterface(k);
        for (int j = 0; j < f.getEndpointCount(); j++) {
          UsbEndpoint x = f.getEndpoint(j);
          if (x.getType() == UsbConstants.USB_ENDPOINT_XFER_BULK && x.getDirection() == UsbConstants.USB_DIR_OUT) {
            boolean better = pick == null || (f.getInterfaceClass() == UsbConstants.USB_CLASS_PRINTER && pi.getInterfaceClass() != UsbConstants.USB_CLASS_PRINTER);
            if (better) { pick = d; pi = f; pe = x; }
          }
        }
      }
    }
    if (pick == null) return "平板上没找到小票机：看看 USB 线插好没有、小票机开着没有。";
    if (!um.hasPermission(pick)) {
      askUsb(this, pick);
      return "平板还没允许 App 用小票机：在平板上点“允许”（有“默认使用”就勾上），再发一次。";
    }
    UsbDeviceConnection c = um.openDevice(pick);
    if (c == null) return "小票机打不开：拔掉 USB 线再插一次试试。";
    if (!c.claimInterface(pi, true)) { c.close(); return "小票机被别的程序占着：把 Chrome 里的“这台平板接着小票机”关掉，再发一次。"; }
    conn = c; itf = pi; ep = pe; dev = pick;
    return "";
  }

  private void closeUsb() {
    try { if (conn != null) { if (itf != null) conn.releaseInterface(itf); conn.close(); } } catch (Exception e) {}
    conn = null; itf = null; ep = null; dev = null;
  }

  static void askUsb(Context c, UsbDevice d) {
    UsbManager um = (UsbManager) c.getSystemService(USB_SERVICE);
    Intent i = new Intent(ACT_USB).setPackage(c.getPackageName());
    int fl = Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0;
    try { um.requestPermission(d, PendingIntent.getBroadcast(c, 0, i, fl)); } catch (Exception e) {}
  }

  // 找到第一台像小票机的 USB 设备（打开后台接打印时，先问一次允许）
  static UsbDevice findPrinter(Context c) {
    UsbManager um = (UsbManager) c.getSystemService(USB_SERVICE);
    UsbDevice any = null;
    for (UsbDevice d : um.getDeviceList().values()) {
      for (int k = 0; k < d.getInterfaceCount(); k++) {
        UsbInterface f = d.getInterface(k);
        for (int j = 0; j < f.getEndpointCount(); j++) {
          UsbEndpoint x = f.getEndpoint(j);
          if (x.getType() == UsbConstants.USB_ENDPOINT_XFER_BULK && x.getDirection() == UsbConstants.USB_DIR_OUT) {
            if (f.getInterfaceClass() == UsbConstants.USB_CLASS_PRINTER) return d;
            if (any == null) any = d;
          }
        }
      }
    }
    return any;
  }

  private JSONObject rpc(String fn, JSONObject body) {
    SharedPreferences sp = prefs(this);
    String url = sp.getString("url", ""), key = sp.getString("key", "");
    if (url.isEmpty() || key.isEmpty()) return null;
    try {
      HttpURLConnection h = (HttpURLConnection) new URL(url.replaceAll("/+$", "") + "/rest/v1/rpc/" + fn).openConnection();
      h.setConnectTimeout(15000); h.setReadTimeout(30000); h.setRequestMethod("POST"); h.setDoOutput(true);
      h.setRequestProperty("apikey", key); h.setRequestProperty("Content-Type", "application/json"); h.setRequestProperty("Accept", "application/json");
      try (OutputStream os = h.getOutputStream()) { os.write(body.toString().getBytes(StandardCharsets.UTF_8)); }
      int code = h.getResponseCode();
      if (code < 200 || code >= 300) return null;
      ByteArrayOutputStream bo = new ByteArrayOutputStream();
      try (InputStream in = h.getInputStream()) { byte[] buf = new byte[8192]; int n; while ((n = in.read(buf)) > 0) bo.write(buf, 0, n); }
      String s = bo.toString("UTF-8").trim();
      if (s.isEmpty() || s.equals("null")) return new JSONObject().put("ok", true);
      return new JSONObject(s);
    } catch (Exception e) { return null; }
  }

  // 开机后自动接着在后台接打印（之前打开过的话）
  public static class Boot extends BroadcastReceiver {
    @Override public void onReceive(Context c, Intent i) {
      String a = i == null ? "" : String.valueOf(i.getAction());
      if ((Intent.ACTION_BOOT_COMPLETED.equals(a) || Intent.ACTION_MY_PACKAGE_REPLACED.equals(a)) && prefs(c).getBoolean("on", false)) {
        try { start(c); } catch (Exception e) {}
      }
    }
  }
}
