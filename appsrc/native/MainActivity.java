package mx.jiayoulaomo.app;

import android.os.Bundle;
import android.webkit.WebView;
import android.widget.Toast;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
  private long lastBack = 0;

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
