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
    wv.evaluateJavascript("(function(){try{return window.APP_LANG||localStorage.getItem('lang')||'zh'}catch(e){return 'zh'}})()", v -> showUpdate(code, name, v != null && v.contains("es")));
  }

  private void showUpdate(final int code, String name, boolean es) {
    if (isFinishing() || (upd != null && upd.isShowing())) return;
    upd = new AlertDialog.Builder(this)
      .setTitle(es ? "Hay una nueva versión (" + name + ")" : "有新版 App（" + name + "）")
      .setMessage(es ? "Toca «Actualizar» para descargarla. Al terminar, toca el archivo para instalarla (reemplaza la versión anterior, no se pierden datos)." : "点“更新”用手机浏览器下载，下载完点一下安装包就能装上（会覆盖旧版，数据不丢）。")
      .setPositiveButton(es ? "Actualizar" : "更新", (d, w) -> {
        try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("https://jiayoulaomo.github.io/app/jiayoulaomo.apk?v=" + code))); } catch (Exception e) {}
      })
      .setNegativeButton(es ? "Después" : "以后再说", null)
      .create();
    upd.show();
  }

  @Override
  public void onCreate(Bundle savedInstanceState) {
    registerPlugin(JylOcrPlugin.class); // 扫描认字（Google ML Kit）
    super.onCreate(savedInstanceState);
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

  private void askExit(boolean es) {
    long now = System.currentTimeMillis();
    if (now - lastBack < 2000) { finish(); return; }
    lastBack = now;
    Toast.makeText(this, es ? "Presiona atrás otra vez para salir" : "再按一次返回键退出", Toast.LENGTH_SHORT).show();
  }
}
