# npx cap add android 生成安卓项目后，补上：ML Kit（模型打包在 App 里）、相机权限、签名、版本号、图标、我们自己的认字插件
import os, re, shutil, glob
A = 'android/app'
g = open(f'{A}/build.gradle', encoding='utf8').read()
vc = os.environ.get('VC', '1')
g = re.sub(r'versionCode\s+\d+', f'versionCode {int(vc)}', g)
g = re.sub(r'versionName\s+"[^"]*"', f'versionName "1.0.{int(vc)}"', g)
sign = '''
    signingConfigs {
        release {
            storeFile file("release.p12")
            storePassword System.getenv("KS_PASS")
            keyAlias "jyl"
            keyPassword System.getenv("KS_PASS")
            storeType "pkcs12"
        }
    }
    buildTypes {'''
assert 'buildTypes {' in g, 'no buildTypes'
g = g.replace('    buildTypes {', sign, 1)
g = re.sub(r'(release\s*\{)', r'\1\n            signingConfig signingConfigs.release', g.split('buildTypes {',1)[1], count=1).join([g.split('buildTypes {',1)[0] + 'buildTypes {', '']) if False else g
bt = g.index('buildTypes {'); rel = g.index('release {', bt)
g = g[:rel + len('release {')] + '\n            signingConfig signingConfigs.release' + g[rel + len('release {'):]
# 只打包手机、平板常用的两种处理器（ARM 64 位和 32 位），安装包小一半
dc = g.index('defaultConfig {')
g = g[:dc + len('defaultConfig {')] + '\n        ndk { abiFilters "arm64-v8a", "armeabi-v7a" }' + g[dc + len('defaultConfig {'):]
dep = g.index('dependencies {')
g = g[:dep + len('dependencies {')] + '''
    implementation "com.google.mlkit:text-recognition:16.0.1"
    implementation "com.google.mlkit:barcode-scanning:17.3.0"
    implementation "androidx.work:work-runtime:2.9.1"
    implementation "androidx.browser:browser:1.8.0"
    implementation "androidx.credentials:credentials:1.3.0"
    implementation "androidx.credentials:credentials-play-services-auth:1.3.0"
    implementation "com.google.android.libraries.identity.googleid:googleid:1.1.1"''' + g[dep + len('dependencies {'):]
open(f'{A}/build.gradle', 'w', encoding='utf8').write(g)
m = open(f'{A}/src/main/AndroidManifest.xml', encoding='utf8').read()
if 'android.permission.CAMERA' not in m:
    m = m.replace('</manifest>', '    <uses-permission android:name="android.permission.CAMERA" />\n    <uses-feature android:name="android.hardware.camera" android:required="false" />\n</manifest>')
# 通知（App 关着也能提醒老板）
if 'android.permission.POST_NOTIFICATIONS' not in m:
    m = m.replace('</manifest>', '    <uses-permission android:name="android.permission.POST_NOTIFICATIONS" />\n</manifest>')
# App 自己下载新版后直接打开安装界面
if 'REQUEST_INSTALL_PACKAGES' not in m:
    m = m.replace('</manifest>', '    <uses-permission android:name="android.permission.REQUEST_INSTALL_PACKAGES" />\n</manifest>')
# 用 Google 登录后从浏览器跳回 App
if 'android:host="login"' not in m:
    i = m.index('android:name=".MainActivity"'); j = m.index('</activity>', i)
    m = m[:j] + '''    <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="mx.jiayoulaomo.app" android:host="login" />
            </intent-filter>
        ''' + m[j:]
# 后台接打印：常驻通知的前台服务（连 USB 小票机），开机自动接着打
for perm in ('FOREGROUND_SERVICE', 'FOREGROUND_SERVICE_CONNECTED_DEVICE', 'CHANGE_NETWORK_STATE', 'WAKE_LOCK', 'RECEIVE_BOOT_COMPLETED', 'INTERNET'):
    if f'android.permission.{perm}"' not in m:
        m = m.replace('</manifest>', f'    <uses-permission android:name="android.permission.{perm}" />\n</manifest>')
if 'android.hardware.usb.host' not in m:
    m = m.replace('</manifest>', '    <uses-feature android:name="android.hardware.usb.host" android:required="false" />\n</manifest>')
if 'JylPrintService' not in m:
    m = m.replace('</application>', '''    <service android:name=".JylPrintService" android:exported="false" android:foregroundServiceType="connectedDevice" />
        <receiver android:name=".JylPrintService$Boot" android:exported="true">
            <intent-filter>
                <action android:name="android.intent.action.BOOT_COMPLETED" />
                <action android:name="android.intent.action.MY_PACKAGE_REPLACED" />
            </intent-filter>
        </receiver>
    </application>''', 1)
# 插上小票机（USB 打印机类）时问“用家有老墨打开吗”，勾“默认”以后重启平板也不用再点允许
if 'USB_DEVICE_ATTACHED' not in m:
    i = m.index('android:name=".MainActivity"'); j = m.index('</activity>', i)
    m = m[:j] + '''    <intent-filter>
                <action android:name="android.hardware.usb.action.USB_DEVICE_ATTACHED" />
            </intent-filter>
            <meta-data android:name="android.hardware.usb.action.USB_DEVICE_ATTACHED" android:resource="@xml/jyl_usb_printer" />
        ''' + m[j:]
os.makedirs(f'{A}/src/main/res/xml', exist_ok=True)
open(f'{A}/src/main/res/xml/jyl_usb_printer.xml', 'w', encoding='utf8').write('<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <usb-device class="7" />\n</resources>\n')
assert 'singleTask' in m, 'MainActivity should be singleTask'
# 识别模型打包在 App 里（不用 Google Play 服务再下载），所以不再需要 com.google.mlkit.vision.DEPENDENCIES
open(f'{A}/src/main/AndroidManifest.xml', 'w', encoding='utf8').write(m)
J = f'{A}/src/main/java/mx/jiayoulaomo/app'
os.makedirs(J, exist_ok=True)
for f in ('MainActivity.java', 'JylOcrPlugin.java', 'NotifyWorker.java', 'JylPrintService.java'): shutil.copy(f'native/{f}', f'{J}/{f}')
# 图标：用网站的图标，去掉默认的自适应图标
for d in glob.glob(f'{A}/src/main/res/mipmap-anydpi-v26'): shutil.rmtree(d)
for d in glob.glob('res/mipmap-*'):
    t = f'{A}/src/main/res/' + os.path.basename(d); os.makedirs(t, exist_ok=True)
    for f in os.listdir(d): shutil.copy(f'{d}/{f}', f'{t}/{f}')
# 通知用的小图标
os.makedirs(f'{A}/src/main/res/drawable', exist_ok=True)
for f in glob.glob('res/drawable/*'): shutil.copy(f, f'{A}/src/main/res/drawable/')
# 网页认 App 版本的后备办法：浏览器标识里带上“JylApp/版本号”（万一手机功能没连上，网页也知道装的是哪一版）
import json
cc = json.load(open('capacitor.config.json', encoding='utf8'))
cc['appendUserAgent'] = f'JylApp/{int(vc)}'
json.dump(cc, open('capacitor.config.json', 'w', encoding='utf8'), ensure_ascii=False, indent=2)
print('patched ok, versionCode', vc)
print(g)
