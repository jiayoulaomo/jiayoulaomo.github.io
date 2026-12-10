package mx.jiayoulaomo.app;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
  @Override
  public void onCreate(Bundle savedInstanceState) {
    registerPlugin(JylOcrPlugin.class); // 扫描认字（Google ML Kit）
    super.onCreate(savedInstanceState);
  }
}
