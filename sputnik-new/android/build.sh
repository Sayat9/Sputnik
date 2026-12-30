#!/bin/bash
# Собирает установщик: android/build.sh <куда.apk>. Нужны JDK 17+ и Android SDK (platforms;android-34, build-tools;35.0.0).
# Ключ подписи — android/debug.keystore, в репозиторий не кладётся. С другим ключом обновление ставится только после удаления старой версии.
set -euo pipefail
OUT=$(realpath -m "${1:?куда положить apk}"); cd "$(dirname "$0")"
SDK=${ANDROID_HOME:-/opt/android-sdk}; BT=$SDK/build-tools/35.0.0; JAR=$SDK/platforms/android-34/android.jar
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
python3 ../tools/release.py --check
mkdir -p "$T/assets/www" "$T/classes" "$T/dex"
cp -r ../version.txt ../index.html ../css ../js ../fonts ../assets "$T/assets/www/"
"$BT/aapt2" compile --dir res -o "$T/res.zip"
"$BT/aapt2" link -o "$T/base.apk" -I "$JAR" --manifest AndroidManifest.xml -A "$T/assets" --min-sdk-version 24 --target-sdk-version 34 --version-code "$(( $(date +%s) / 60 ))" --version-name "$(date +%Y.%m.%d)" -0 webp -0 woff2 "$T/res.zip"
javac -encoding UTF-8 -source 17 -target 17 -classpath "$JAR" -d "$T/classes" $(find src -name '*.java')
"$BT/d8" --release --min-api 24 --lib "$JAR" --output "$T/dex" $(find "$T/classes" -name '*.class')
(cd "$T/dex" && zip -q "$T/base.apk" classes.dex)
"$BT/zipalign" -f 4 "$T/base.apk" "$T/aligned.apk"
[ -f debug.keystore ] || keytool -genkeypair -keystore debug.keystore -storepass android -keypass android -alias debug -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Android Debug"
"$BT/apksigner" sign --ks debug.keystore --ks-pass pass:android --out "$OUT" "$T/aligned.apk"
"$BT/apksigner" verify "$OUT"
