package mx.jiayoulaomo.app;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Rect;
import android.util.Base64;
import java.util.List;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import com.getcapacitor.PermissionState;
import com.google.android.gms.tasks.Task;
import com.google.android.gms.tasks.Tasks;
import com.google.mlkit.vision.barcode.BarcodeScanner;
import com.google.mlkit.vision.barcode.BarcodeScanning;
import com.google.mlkit.vision.barcode.common.Barcode;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.Text;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.latin.TextRecognizerOptions;

// 网页把一张 JPEG（base64）交过来，用装在 App 里的 Google ML Kit 认字（和条码），把每一行字、位置、角度交回去
// 识别模型直接打包在 App 里：装好就能用，不用等手机再去下载，没网也能认
@CapacitorPlugin(name = "JylOcr", permissions = { @Permission(strings = { "android.permission.POST_NOTIFICATIONS" }, alias = "notif") })
public class JylOcrPlugin extends Plugin {
  private TextRecognizer rec;
  private BarcodeScanner bar;

  @PluginMethod
  public void recognize(final PluginCall call) {
    String b64 = call.getString("image");
    final int rot = call.getInt("rotation", 0);
    final boolean wantBar = Boolean.TRUE.equals(call.getBoolean("barcodes", false));
    if (b64 == null) { call.reject("no image"); return; }
    int comma = b64.indexOf(',');
    if (comma >= 0) b64 = b64.substring(comma + 1);
    final Bitmap bm;
    try {
      byte[] bytes = Base64.decode(b64, Base64.DEFAULT);
      bm = BitmapFactory.decodeByteArray(bytes, 0, bytes.length);
    } catch (Exception e) { call.reject("bad image"); return; }
    if (bm == null) { call.reject("bad image"); return; }
    final InputImage img = InputImage.fromBitmap(bm, rot);
    if (rec == null) rec = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS);
    if (wantBar && bar == null) bar = BarcodeScanning.getClient();
    final long t0 = System.currentTimeMillis();
    // 认字和条码同时跑（以前是认完字再扫条码，一张要等两遍）
    final Task<Text> tt = rec.process(img);
    final Task<List<Barcode>> tb = wantBar ? bar.process(img) : null;
    final Task<List<Task<?>>> all = tb != null ? Tasks.whenAllComplete(tt, tb) : Tasks.whenAllComplete(tt);
    all.addOnCompleteListener(done -> {
      if (!tt.isSuccessful()) {
        Exception e = tt.getException();
        call.reject(String.valueOf(e != null ? e.getMessage() : "ocr failed"));
        return;
      }
      final JSArray lines = new JSArray();
      for (Text.TextBlock b : tt.getResult().getTextBlocks()) {
        for (Text.Line l : b.getLines()) {
          JSObject o = new JSObject();
          o.put("text", l.getText());
          try { o.put("angle", l.getAngle()); o.put("conf", l.getConfidence()); } catch (Throwable ignore) {}
          Rect r = l.getBoundingBox();
          if (r != null) { o.put("x", r.left); o.put("y", r.top); o.put("w", r.width()); o.put("h", r.height()); }
          lines.put(o);
        }
      }
      final JSObject res = new JSObject();
      res.put("lines", lines);
      res.put("ms", System.currentTimeMillis() - t0);
      res.put("w", bm.getWidth());
      res.put("h", bm.getHeight());
      if (tb != null && tb.isSuccessful()) {
        JSArray a = new JSArray();
        for (Barcode x : tb.getResult()) if (x.getRawValue() != null) a.put(x.getRawValue());
        res.put("barcodes", a);
      }
      call.resolve(res);
    });
  }

  @PluginMethod
  public void info(PluginCall call) {
    JSObject o = new JSObject();
    o.put("ok", true);
    try {
      android.content.pm.PackageInfo pi = getContext().getPackageManager().getPackageInfo(getContext().getPackageName(), 0);
      o.put("version", pi.versionName);
      o.put("code", (int) (android.os.Build.VERSION.SDK_INT >= 28 ? pi.getLongVersionCode() : pi.versionCode));
    } catch (Exception e) {
      o.put("version", "");
      o.put("code", 0);
    }
    call.resolve(o);
  }

  // App 自己下载新版：显示进度（updProgress），下载完直接打开安装界面，不用转到浏览器。
  // 安卓 8 起第一次要允许“安装未知应用”：没允许就打开那个设置页，网页提示打开后回来再点
  private volatile boolean dlBusy = false;
  @PluginMethod
  public void installUpdate(final PluginCall call) {
    final int code = call.getInt("code", 0);
    final android.net.Uri u = android.net.Uri.parse(call.getString("url", ""));
    final String host = u.getHost() == null ? "" : u.getHost();
    if (!"https".equals(u.getScheme()) || !(host.equals("raw.githubusercontent.com") || host.equals("jiayoulaomo.github.io"))) { call.reject("bad url"); return; }
    final android.content.Context ctx = getContext();
    if (android.os.Build.VERSION.SDK_INT >= 26 && !ctx.getPackageManager().canRequestPackageInstalls()) {
      try {
        android.content.Intent i = new android.content.Intent(android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, android.net.Uri.parse("package:" + ctx.getPackageName()));
        getActivity().startActivity(i);
      } catch (Exception e) {}
      JSObject o = new JSObject(); o.put("need", "permission"); call.resolve(o); return;
    }
    if (dlBusy) { call.reject("busy"); return; }
    dlBusy = true;
    new Thread(() -> {
      java.io.File dir = new java.io.File(ctx.getCacheDir(), "updates");
      try {
        dir.mkdirs();
        java.io.File[] old = dir.listFiles(); if (old != null) for (java.io.File f : old) f.delete();
        java.io.File out = new java.io.File(dir, "jiayoulaomo-1.0." + code + ".apk");
        java.io.File part = new java.io.File(dir, out.getName() + ".part");
        java.net.HttpURLConnection c = (java.net.HttpURLConnection) new java.net.URL(u.toString()).openConnection();
        c.setInstanceFollowRedirects(true); c.setConnectTimeout(15000); c.setReadTimeout(30000); c.setUseCaches(false);
        if (c.getResponseCode() != 200) throw new Exception("http " + c.getResponseCode());
        long total = c.getContentLength(), done = 0, lastT = 0; int lastP = -1;
        try (java.io.InputStream in = c.getInputStream(); java.io.FileOutputStream os = new java.io.FileOutputStream(part)) {
          byte[] buf = new byte[65536]; int n;
          while ((n = in.read(buf)) > 0) {
            os.write(buf, 0, n); done += n;
            int p = total > 0 ? (int) (done * 100 / total) : -1; long now = System.currentTimeMillis();
            if (p != lastP && (now - lastT > 200 || p == 100)) { lastP = p; lastT = now; JSObject e = new JSObject(); e.put("pct", p); e.put("done", done); e.put("total", total); notifyListeners("updProgress", e); }
          }
        }
        if (total > 0 && done != total) throw new Exception("short");
        if (!part.renameTo(out)) throw new Exception("rename");
        // 确认下载的真的是我们自己的 App
        android.content.pm.PackageInfo pi = ctx.getPackageManager().getPackageArchiveInfo(out.getPath(), 0);
        if (pi == null || !ctx.getPackageName().equals(pi.packageName)) { out.delete(); throw new Exception("not our app"); }
        final android.net.Uri cu = androidx.core.content.FileProvider.getUriForFile(ctx, ctx.getPackageName() + ".fileprovider", out);
        getActivity().runOnUiThread(() -> {
          try {
            android.content.Intent i = new android.content.Intent(android.content.Intent.ACTION_VIEW);
            i.setDataAndType(cu, "application/vnd.android.package-archive");
            i.addFlags(android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION);
            getActivity().startActivity(i);
            JSObject o = new JSObject(); o.put("ok", true); o.put("file", out.getName()); call.resolve(o);
          } catch (Exception e) { call.reject("install " + e.getMessage()); }
        });
      } catch (Exception e) {
        call.reject("download " + e.getMessage());
      } finally { dlBusy = false; }
    }).start();
  }

  // 用手机上已经登录的 Google 账号登录（不跳网页）：弹出手机自己的“选择 Google 账号”，选好把 Google 给的身份凭证交回网页，网页拿去 Supabase 登录
  @PluginMethod
  public void googleSignIn(final PluginCall call) {
    final String cid = call.getString("clientId", "");
    final String nonce = call.getString("nonce", "");
    if (!cid.endsWith(".apps.googleusercontent.com")) { call.reject("bad client", "err"); return; }
    getActivity().runOnUiThread(() -> {
      try {
        androidx.credentials.CredentialManager cm = androidx.credentials.CredentialManager.create(getActivity());
        com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption opt =
          new com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption.Builder(cid).setNonce(nonce).build();
        androidx.credentials.GetCredentialRequest req = new androidx.credentials.GetCredentialRequest.Builder().addCredentialOption(opt).build();
        cm.getCredentialAsync(getActivity(), req, new android.os.CancellationSignal(), java.util.concurrent.Executors.newSingleThreadExecutor(),
          new androidx.credentials.CredentialManagerCallback<androidx.credentials.GetCredentialResponse, androidx.credentials.exceptions.GetCredentialException>() {
            @Override
            public void onResult(androidx.credentials.GetCredentialResponse r) {
              try {
                androidx.credentials.Credential c = r.getCredential();
                if (c instanceof androidx.credentials.CustomCredential && com.google.android.libraries.identity.googleid.GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL.equals(c.getType())) {
                  com.google.android.libraries.identity.googleid.GoogleIdTokenCredential g = com.google.android.libraries.identity.googleid.GoogleIdTokenCredential.createFrom(((androidx.credentials.CustomCredential) c).getData());
                  JSObject o = new JSObject(); o.put("idToken", g.getIdToken()); call.resolve(o);
                } else call.reject("unexpected credential", "err");
              } catch (Exception e) { call.reject("parse " + e.getMessage(), "err"); }
            }
            @Override
            public void onError(androidx.credentials.exceptions.GetCredentialException e) {
              String code = e instanceof androidx.credentials.exceptions.GetCredentialCancellationException ? "cancel" : "err";
              call.reject(e.getClass().getSimpleName() + ": " + e.getMessage(), code);
            }
          });
      } catch (Throwable e) { call.reject("start " + e.getMessage(), "err"); }
    });
  }

  // 用 Google 登录：Google 不让在 App 里面的网页登录，所以在手机自带的浏览器小窗里打开登录页，登好自动跳回 App（只开我们自己的 Supabase 登录地址）
  @PluginMethod
  public void openAuth(final PluginCall call) {
    final android.net.Uri u = android.net.Uri.parse(call.getString("url", ""));
    if (!"https".equals(u.getScheme()) || !"oezlbmkzmubhtmpncxqj.supabase.co".equals(u.getHost())) { call.reject("bad url"); return; }
    getActivity().runOnUiThread(() -> {
      try { new androidx.browser.customtabs.CustomTabsIntent.Builder().setShowTitle(true).build().launchUrl(getActivity(), u); call.resolve(); return; } catch (Exception e) {}
      try { getActivity().startActivity(new android.content.Intent(android.content.Intent.ACTION_VIEW, u)); call.resolve(); } catch (Exception e) { call.reject("no browser"); }
    });
  }

  // 网页在 App 里下载不了文件：把文件交给这里，存进手机的“下载/家有老墨”文件夹（图片存进相册“家有老墨”）；太旧的安卓（9 以下）弹出分享，让人自己选存哪里
  @PluginMethod
  public void saveFile(PluginCall call) {
    String name = call.getString("name", "file");
    String mime = call.getString("mime", "application/octet-stream");
    String b64 = call.getString("data");
    if (b64 == null) { call.reject("no data"); return; }
    int comma = b64.indexOf(',');
    if (comma >= 0) b64 = b64.substring(comma + 1);
    if (mime == null || mime.isEmpty()) mime = "application/octet-stream";
    int semi = mime.indexOf(';'); if (semi >= 0) mime = mime.substring(0, semi).trim();
    name = name.replaceAll("[\\\\/:*?\"<>|]", "_");
    byte[] bytes;
    try { bytes = Base64.decode(b64, Base64.DEFAULT); } catch (Exception e) { call.reject("bad data"); return; }
    final boolean isImg = mime.startsWith("image/");
    try {
      JSObject res = new JSObject();
      if (android.os.Build.VERSION.SDK_INT >= 29) {
        android.content.ContentValues v = new android.content.ContentValues();
        v.put(android.provider.MediaStore.MediaColumns.DISPLAY_NAME, name);
        v.put(android.provider.MediaStore.MediaColumns.MIME_TYPE, mime);
        v.put(android.provider.MediaStore.MediaColumns.RELATIVE_PATH, (isImg ? android.os.Environment.DIRECTORY_PICTURES : android.os.Environment.DIRECTORY_DOWNLOADS) + "/Ora");
        v.put(android.provider.MediaStore.MediaColumns.IS_PENDING, 1);
        android.content.ContentResolver cr = getContext().getContentResolver();
        android.net.Uri col = isImg ? android.provider.MediaStore.Images.Media.getContentUri(android.provider.MediaStore.VOLUME_EXTERNAL_PRIMARY) : android.provider.MediaStore.Downloads.getContentUri(android.provider.MediaStore.VOLUME_EXTERNAL_PRIMARY);
        android.net.Uri uri = cr.insert(col, v);
        if (uri == null) { call.reject("save failed"); return; }
        try (java.io.OutputStream os = cr.openOutputStream(uri)) { os.write(bytes); }
        v.clear(); v.put(android.provider.MediaStore.MediaColumns.IS_PENDING, 0); cr.update(uri, v, null, null);
        final String where = isImg ? "相册的“Ora”" : "“下载/Ora”文件夹";
        getActivity().runOnUiThread(() -> android.widget.Toast.makeText(getContext(), "存好了：" + where + "里的 " + call.getString("name", "file"), android.widget.Toast.LENGTH_LONG).show());
        res.put("where", isImg ? "pictures" : "downloads");
      } else {
        java.io.File dir = new java.io.File(getContext().getCacheDir(), "out"); dir.mkdirs();
        java.io.File f = new java.io.File(dir, name);
        try (java.io.FileOutputStream os = new java.io.FileOutputStream(f)) { os.write(bytes); }
        android.net.Uri uri = androidx.core.content.FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", f);
        android.content.Intent s = new android.content.Intent(android.content.Intent.ACTION_SEND);
        s.setType(mime); s.putExtra(android.content.Intent.EXTRA_STREAM, uri); s.addFlags(android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION);
        getActivity().startActivity(android.content.Intent.createChooser(s, "存到哪里"));
        res.put("where", "share");
      }
      call.resolve(res);
    } catch (Exception e) { call.reject(String.valueOf(e.getMessage())); }
  }

  // 网页在 App 里复制不了图片（安卓 WebView 不支持把图片放进剪贴板）：把图片交给这里，放进手机剪贴板，到 WhatsApp 里长按输入框“粘贴”就是图片
  @PluginMethod
  public void copyImage(final PluginCall call) {
    String b64 = call.getString("data");
    String mime = call.getString("mime", "image/png");
    if (b64 == null) { call.reject("no data"); return; }
    int comma = b64.indexOf(',');
    if (comma >= 0) b64 = b64.substring(comma + 1);
    final String ext = mime != null && mime.contains("jpeg") ? ".jpg" : ".png";
    try {
      byte[] bytes = Base64.decode(b64, Base64.DEFAULT);
      java.io.File dir = new java.io.File(getContext().getCacheDir(), "clip"); dir.mkdirs();
      java.io.File[] old = dir.listFiles(); if (old != null) for (java.io.File f : old) f.delete();
      java.io.File f = new java.io.File(dir, "ora-" + System.currentTimeMillis() + ext);
      try (java.io.FileOutputStream os = new java.io.FileOutputStream(f)) { os.write(bytes); }
      final android.net.Uri uri = androidx.core.content.FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", f);
      getActivity().runOnUiThread(() -> {
        try {
          android.content.ClipboardManager cm = (android.content.ClipboardManager) getContext().getSystemService(android.content.Context.CLIPBOARD_SERVICE);
          cm.setPrimaryClip(android.content.ClipData.newUri(getContext().getContentResolver(), "Ora", uri));
          if (android.os.Build.VERSION.SDK_INT < 33) android.widget.Toast.makeText(getContext(), "图片已复制", android.widget.Toast.LENGTH_SHORT).show();
          call.resolve();
        } catch (Exception e) { call.reject(String.valueOf(e.getMessage())); }
      });
    } catch (Exception e) { call.reject(String.valueOf(e.getMessage())); }
  }

  // ---- 通知：App 关着也能提醒（每隔约 15 分钟问一次数据库，见 NotifyWorker）----
  @PluginMethod
  public void notifyState(PluginCall call) {
    JSObject o = new JSObject();
    o.put("on", NotifyWorker.prefs(getContext()).getBoolean("on", false));
    o.put("granted", notifGranted());
    call.resolve(o);
  }

  @PluginMethod
  public void notifyOn(PluginCall call) {
    String url = call.getString("url", ""), key = call.getString("key", "");
    if (url == null || url.isEmpty() || key == null || key.isEmpty()) { call.reject("no config"); return; }
    if (android.os.Build.VERSION.SDK_INT >= 33 && getPermissionState("notif") != PermissionState.GRANTED) { requestPermissionForAlias("notif", call, "notifPermCb"); return; }
    finishNotifyOn(call);
  }

  @PermissionCallback
  private void notifPermCb(PluginCall call) {
    if (getPermissionState("notif") != PermissionState.GRANTED) { JSObject o = new JSObject(); o.put("granted", false); call.resolve(o); return; }
    finishNotifyOn(call);
  }

  private boolean notifGranted() {
    if (android.os.Build.VERSION.SDK_INT >= 33 && getPermissionState("notif") != PermissionState.GRANTED) return false;
    return androidx.core.app.NotificationManagerCompat.from(getContext()).areNotificationsEnabled();
  }

  private void finishNotifyOn(PluginCall call) {
    android.content.SharedPreferences sp = NotifyWorker.prefs(getContext());
    String tok = sp.getString("tok", "");
    if (tok == null || tok.length() < 32) {
      byte[] r = new byte[32]; new java.security.SecureRandom().nextBytes(r);
      StringBuilder b = new StringBuilder(); for (byte x : r) b.append(String.format("%02x", x)); tok = b.toString();
    }
    sp.edit().putString("tok", tok).putString("url", call.getString("url", "")).putString("key", call.getString("key", ""))
      .putString("lang", call.getString("lang", "zh")).putBoolean("on", true).putBoolean("init", false).apply();
    NotifyWorker.schedule(getContext());
    JSObject o = new JSObject(); o.put("granted", notifGranted()); o.put("tok", tok); call.resolve(o);
  }

  @PluginMethod
  public void notifyOff(PluginCall call) {
    android.content.SharedPreferences sp = NotifyWorker.prefs(getContext());
    String tok = sp.getString("tok", "");
    sp.edit().putBoolean("on", false).remove("tok").apply();
    NotifyWorker.cancel(getContext());
    JSObject o = new JSObject(); o.put("tok", tok); call.resolve(o);
  }

  // ---- 后台接打印：这台平板连着 USB 小票机，切到别的软件、锁屏也照样打（见 JylPrintService）----
  @PluginMethod
  public void prnState(PluginCall call) {
    android.content.SharedPreferences sp = JylPrintService.prefs(getContext());
    android.hardware.usb.UsbDevice d = JylPrintService.findPrinter(getContext());
    android.hardware.usb.UsbManager um = (android.hardware.usb.UsbManager) getContext().getSystemService(android.content.Context.USB_SERVICE);
    JSObject o = new JSObject();
    o.put("on", sp.getBoolean("on", false));
    o.put("st", sp.getString("st", ""));
    o.put("stAt", sp.getLong("st_at", 0));
    o.put("usb", d != null);
    o.put("usbOk", d != null && um.hasPermission(d));
    o.put("granted", notifGranted());
    android.os.PowerManager pm = (android.os.PowerManager) getContext().getSystemService(android.content.Context.POWER_SERVICE);
    o.put("battery", android.os.Build.VERSION.SDK_INT < 23 || pm.isIgnoringBatteryOptimizations(getContext().getPackageName()));
    call.resolve(o);
  }

  @PluginMethod
  public void prnOn(PluginCall call) {
    String url = call.getString("url", ""), key = call.getString("key", "");
    if (url == null || url.isEmpty() || key == null || key.isEmpty()) { call.reject("no config"); return; }
    // 通知栏那条“正在接打印”要通知权限才看得见；不给也照样打印
    if (android.os.Build.VERSION.SDK_INT >= 33 && getPermissionState("notif") != PermissionState.GRANTED) { requestPermissionForAlias("notif", call, "prnPermCb"); return; }
    finishPrnOn(call);
  }

  @PermissionCallback
  private void prnPermCb(PluginCall call) { finishPrnOn(call); }

  private void finishPrnOn(PluginCall call) {
    android.content.SharedPreferences sp = JylPrintService.prefs(getContext());
    String tok = sp.getString("tok", "");
    if (tok == null || tok.length() < 32) {
      byte[] r = new byte[32]; new java.security.SecureRandom().nextBytes(r);
      StringBuilder b = new StringBuilder(); for (byte x : r) b.append(String.format("%02x", x)); tok = b.toString();
    }
    sp.edit().putString("tok", tok).putString("url", call.getString("url", "")).putString("key", call.getString("key", ""))
      .putString("lang", call.getString("lang", "zh")).putBoolean("on", true).putString("st", "").apply();
    android.hardware.usb.UsbDevice d = JylPrintService.findPrinter(getContext());
    android.hardware.usb.UsbManager um = (android.hardware.usb.UsbManager) getContext().getSystemService(android.content.Context.USB_SERVICE);
    if (d != null && !um.hasPermission(d)) JylPrintService.askUsb(getContext(), d);
    try { JylPrintService.start(getContext()); } catch (Exception e) { call.reject("start failed: " + e.getMessage()); return; }
    JSObject o = new JSObject(); o.put("tok", tok); o.put("usb", d != null); o.put("granted", notifGranted()); call.resolve(o);
  }

  @PluginMethod
  public void prnOff(PluginCall call) {
    android.content.SharedPreferences sp = JylPrintService.prefs(getContext());
    String tok = sp.getString("tok", "");
    sp.edit().putBoolean("on", false).remove("tok").putString("st", "").apply();
    JylPrintService.stop(getContext());
    JSObject o = new JSObject(); o.put("tok", tok); call.resolve(o);
  }

  // 有的牌子（小米、华为、OPPO 等）会把后台程序关掉：打开“电池优化”设置，让家有老墨“不优化/不限制”
  @PluginMethod
  public void prnBattery(PluginCall call) {
    try {
      android.content.Intent i = new android.content.Intent(android.provider.Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
      i.addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK);
      getContext().startActivity(i);
      call.resolve();
    } catch (Exception e) { call.reject(String.valueOf(e.getMessage())); }
  }
}
