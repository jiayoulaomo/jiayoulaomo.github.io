# npx cap add android 生成安卓项目后，补上：ML Kit、相机权限、签名、版本号、图标、我们自己的认字插件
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
dep = g.index('dependencies {')
g = g[:dep + len('dependencies {')] + '''
    implementation "com.google.android.gms:play-services-mlkit-text-recognition:19.0.1"
    implementation "com.google.android.gms:play-services-mlkit-barcode-scanning:18.3.1"''' + g[dep + len('dependencies {'):]
open(f'{A}/build.gradle', 'w', encoding='utf8').write(g)
m = open(f'{A}/src/main/AndroidManifest.xml', encoding='utf8').read()
if 'android.permission.CAMERA' not in m:
    m = m.replace('</manifest>', '    <uses-permission android:name="android.permission.CAMERA" />\n    <uses-feature android:name="android.hardware.camera" android:required="false" />\n</manifest>')
m = m.replace('</application>', '        <meta-data android:name="com.google.mlkit.vision.DEPENDENCIES" android:value="ocr,barcode" />\n    </application>', 1)
open(f'{A}/src/main/AndroidManifest.xml', 'w', encoding='utf8').write(m)
J = f'{A}/src/main/java/mx/jiayoulaomo/app'
os.makedirs(J, exist_ok=True)
for f in ('MainActivity.java', 'JylOcrPlugin.java'): shutil.copy(f'native/{f}', f'{J}/{f}')
# 图标：用网站的图标，去掉默认的自适应图标
for d in glob.glob(f'{A}/src/main/res/mipmap-anydpi-v26'): shutil.rmtree(d)
for d in glob.glob('res/mipmap-*'):
    t = f'{A}/src/main/res/' + os.path.basename(d); os.makedirs(t, exist_ok=True)
    for f in os.listdir(d): shutil.copy(f'{d}/{f}', f'{t}/{f}')
print('patched ok, versionCode', vc)
print(g)
