#!/usr/bin/env bash
# Builds CYBERSIGIL-android-<version>.apk (debug-signed, installable by sideloading).
# The APK contains the interface AND the streaming engine (Python via Chaquopy), so the app works on
# its own: no PC, no server address, no key.
# Needs: Node 20+, JDK 17, Python 3.8-3.12 (for Chaquopy's pip step), Android SDK (ANDROID_HOME).
# GitHub's ubuntu runners have all of them.
set -euo pipefail
cd "$(dirname "$0")"
VER=$(node -p "require('./package.json').version")
CHAQUOPY=15.0.1

echo "[1/6] Building the interface..."
(cd ../frontend && npm install --no-audit --no-fund && npm run build)
rm -rf www && cp -r ../frontend/dist www

echo "[2/6] Installing Capacitor..."
npm install --no-audit --no-fund

echo "[3/6] Preparing the Android project..."
[ -d android ] || npx cap add android
MANIFEST=android/app/src/main/AndroidManifest.xml
# the interface (http://localhost) talks to the built-in engine on 127.0.0.1 over plain http
grep -q usesCleartextTraffic "$MANIFEST" || sed -i 's/<application/<application android:usesCleartextTraffic="true"/' "$MANIFEST"
GRADLE=android/app/build.gradle
sed -i "s/versionName \".*\"/versionName \"$VER\"/" "$GRADLE"

# Phone look: dark status + navigation bars with light icons, portrait only
STYLES=android/app/src/main/res/values/styles.xml
if [ -f "$STYLES" ] && ! grep -q statusBarColor "$STYLES"; then
  sed -i 's|<item name="windowNoTitle">true</item>|&\n        <item name="android:statusBarColor">#050505</item>\n        <item name="android:navigationBarColor">#050505</item>\n        <item name="android:windowLightStatusBar">false</item>\n        <item name="android:windowLightNavigationBar">false</item>|' "$STYLES"
fi
grep -q screenOrientation "$MANIFEST" || sed -i 's|android:launchMode="singleTask"|& android:screenOrientation="portrait"|' "$MANIFEST"

echo "[4/6] Embedding the streaming engine (Python + yt-dlp + ytmusicapi)..."
PROJECT_GRADLE=android/build.gradle
if ! grep -q chaquo "$PROJECT_GRADLE"; then
  sed -i "/com.android.tools.build:gradle/a\\        classpath 'com.chaquo.python:gradle:$CHAQUOPY'" "$PROJECT_GRADLE"
  sed -i 's|google()|google()\n        maven { url "https://chaquo.com/maven" }|' "$PROJECT_GRADLE"
fi
if ! grep -q chaquo "$GRADLE"; then
  sed -i "0,/apply plugin: 'com.android.application'/s//apply plugin: 'com.android.application'\napply plugin: 'com.chaquo.python'/" "$GRADLE"
  sed -i '/defaultConfig {/a\
        ndk { abiFilters "arm64-v8a", "armeabi-v7a" }\
        python {\
            version "3.11"\
            pip {\
                install "yt-dlp"\
                install "ytmusicapi"\
                install "requests"\
            }\
        }' "$GRADLE"
fi
mkdir -p android/app/src/main/python
cp python/*.py android/app/src/main/python/
# start the engine when the app starts
JAVA_DIR=android/app/src/main/java/app/cybersigil/mobile
mkdir -p "$JAVA_DIR"
cat > "$JAVA_DIR/MainActivity.java" <<'JAVA'
package app.cybersigil.mobile;

import android.os.Bundle;
import com.chaquo.python.Python;
import com.chaquo.python.android.AndroidPlatform;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private static boolean engineStarted = false;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Start the on-device CYBERSIGIL engine (Python) before the interface loads.
        if (!engineStarted) {
            engineStarted = true;
            if (!Python.isStarted()) {
                Python.start(new AndroidPlatform(this));
            }
            final String filesDir = getFilesDir().getAbsolutePath();
            Thread engine = new Thread(() ->
                Python.getInstance().getModule("android_entry").callAttr("start", filesDir), "cybersigil-engine");
            engine.setDaemon(true);
            engine.start();
        }
        super.onCreate(savedInstanceState);
    }
}
JAVA
# Chaquopy + Gradle need more memory than the default
echo "org.gradle.jvmargs=-Xmx3g -Dfile.encoding=UTF-8" >> android/gradle.properties

echo "[5/6] Icons + sync..."
npx @capacitor/assets generate --android --iconBackgroundColor '#050505' --iconBackgroundColorDark '#050505' \
  --splashBackgroundColor '#050505' --splashBackgroundColorDark '#050505' || echo "(icon generation skipped)"
npx cap sync android

echo "[6/6] Compiling the APK..."
# Sign every build with the SAME key, otherwise Android refuses to install a new version over an old one
mkdir -p "$HOME/.android" && cp debug.keystore "$HOME/.android/debug.keystore"
(cd android && chmod +x gradlew && ./gradlew --no-daemon assembleDebug)
cp android/app/build/outputs/apk/debug/app-debug.apk "CYBERSIGIL-android-$VER.apk"
echo "-> mobile/CYBERSIGIL-android-$VER.apk"
