package mx.jiayoulaomo.app;

import android.app.AlertDialog;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.webkit.WebView;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import org.json.JSONObject;
import android.widget.Toast;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
  private long lastBack = 0;
  private long lastCheck = 0;
  private AlertDialog upd;

  // 有新版就弹出提醒（App 自己查，不靠网页）：打开 App、从后台切回来都会查，最多 10 分钟查一次
  @Override
  public void onResume() {
    super.onResume();
    long now = System.currentTimeMillis();
    if (now - lastCheck < 600000) return;
    lastCheck = now;
    new Thread(() -> {
      try {
        HttpURLConnection c = (HttpURLConnection) new URL("https://jiayoulaomo.github.io/app/version.json?t=" + System.currentTimeMillis()).openConnection();
        c.setUseCaches(false); c.setConnectTimeout(8000); c.setReadTimeout(8000);
        StringBuilder sb = new StringBuilder();
        try (BufferedReader r = new BufferedReader(new InputStreamReader(c.getInputStream(), "UTF-8"))) { String l; while ((l = r.readLine()) != null) sb.append(l); }
        JSONObject j = new JSONObject(sb.toString());
        final int code = j.optInt("code", 0);
        final String name = j.optString("name", "");
        PackageInfo pi = getPackageManager().getPackageInfo(getPackageName(), 0);
        long mine = Build.VERSION.SDK_INT >= 28 ? pi.getLongVersionCode() : pi.versionCode;
        if (code > mine) runOnUiThread(() -> askUpdate(code, name));
      } catch (Exception e) { lastCheck = 0; }
    }).start();
  }

  private void askUpdate(final int code, final String name) {
    if (isFinishing() || (upd != null && upd.isShowing())) return;
    final WebView wv = getBridge() != null ? getBridge().getWebView() : null;
    if (wv == null) { showUpdate(code, name, false); return; }
    // 网页有自己的更新页面（像手机系统更新那样，有更新说明）就交给网页；旧网页没有才用系统小框
    wv.evaluateJavascript("(function(){try{if(typeof window.__jylUpd==='function'&&window.__jylUpd(" + code + "))return 'web';}catch(e){}try{return window.APP_LANG||localStorage.getItem('lang')||'zh'}catch(e){return 'zh'}})()", v -> { if (v != null && v.contains("web")) return; showUpdate(code, name, v != null && v.contains("es")); });
  }

  private void showUpdate(final int code, String name, boolean es) {
    if (isFinishing() || (upd != null && upd.isShowing())) return;
    upd = new AlertDialog.Builder(this)
      .setTitle(es ? "Hay una nueva versión (" + name + ")" : "有新版 App（" + name + "）")
      .setMessage(es ? "Toca «Actualizar» para descargarla. Al terminar, toca el archivo para instalarla (reemplaza la versión anterior, no se pierden datos)." : "点“更新”用手机浏览器下载，下载完点一下安装包就能装上（会覆盖旧版，数据不丢）。")
      .setPositiveButton(es ? "Actualizar" : "更新", (d, w) -> {
        try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("https://jiayoulaomo.github.io/app/jiayoulaomo-1.0." + code + ".apk"))); } catch (Exception e) {}
      })
      .setNegativeButton(es ? "Después" : "以后再说", null)
      .create();
    upd.show();
  }

  @Override
  public void onCreate(Bundle savedInstanceState) {
    registerPlugin(JylOcrPlugin.class); // 扫描认字（Google ML Kit）
    super.onCreate(savedInstanceState);
    // 网站的后台小帮手（存图片、离线能看）拿网页时也要经过 App，不然网页连不上手机自带的功能（扫描、版本、下载、通知都会失灵）
    if (Build.VERSION.SDK_INT >= 24) {
      try {
        android.webkit.ServiceWorkerController.getInstance().setServiceWorkerClient(new android.webkit.ServiceWorkerClient() {
          @Override
          public android.webkit.WebResourceResponse shouldInterceptRequest(android.webkit.WebResourceRequest request) {
            try { return getBridge().getLocalServer().shouldInterceptRequest(request); } catch (Exception e) { return null; }
          }
        });
      } catch (Exception e) {}
    }
    // 手机设置里把字调大了，网页也不跟着放大（不然按钮会挤出屏幕）；整页按屏幕宽度等比例显示
    try { getBridge().getWebView().getSettings().setTextZoom(100); } catch (Exception e) {}
    openLogin(getIntent());
    // 手机返回键：先让网页关掉最上面打开的页面/弹窗；什么都没开，再按一次才退出 App
    getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
      @Override
      public void handleOnBackPressed() {
        final WebView wv = getBridge() != null ? getBridge().getWebView() : null;
        if (wv == null) { askExit(false); return; }
        wv.evaluateJavascript(
          "(function(){try{if(typeof window.__jylBack!=='function')return 'none';return window.__jylBack()?'closed':'home:'+(window.APP_LANG||'zh')}catch(e){return 'none'}})()",
          v -> {
            String r = v == null ? "" : v.replace("\"", "");
            if (r.equals("closed")) return;
            if (r.equals("none") && wv.canGoBack()) { wv.goBack(); return; } // 别的页面（比如账本）：回到上一页
            askExit(r.endsWith(":es"));
          });
      }
    });
  }

  // Google 登录好以后浏览器跳回来（mx.jiayoulaomo.app://login#…）：把登录结果交给网页
  @Override
  protected void onNewIntent(Intent intent) {
    super.onNewIntent(intent);
    openLogin(intent);
  }

  private void openLogin(Intent it) {
    if (it == null) return;
    Uri d = it.getData();
    if (d == null || !"mx.jiayoulaomo.app".equals(d.getScheme()) || !"login".equals(d.getHost())) return;
    it.setData(null);
    String to = d.getQueryParameter("to");
    String page = to != null && to.matches("[A-Za-z0-9_-]+\\.html") ? to : "";
    String frag = d.getEncodedFragment();
    if (frag == null) { String q = d.getEncodedQuery(); frag = q != null && q.contains("error") ? q : ""; }
    final String url = "https://jiayoulaomo.github.io/" + page + "?applogin=" + System.currentTimeMillis() + (frag.isEmpty() ? "" : "#" + frag);
    final WebView wv = getBridge() != null ? getBridge().getWebView() : null;
    if (wv != null) wv.post(() -> wv.loadUrl(url));
  }

  private void askExit(boolean es) {
    long now = System.currentTimeMillis();
    if (now - lastBack < 2000) { finish(); return; }
    lastBack = now;
    Toast.makeText(this, es ? "Presiona atrás otra vez para salir" : "再按一次返回键退出", Toast.LENGTH_SHORT).show();
  }
}
