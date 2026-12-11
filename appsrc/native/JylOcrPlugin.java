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
@CapacitorPlugin(name = "JylOcr")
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
}
