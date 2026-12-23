#!/usr/bin/env bash
# The version about to be published, with a build number above the website's so it does not replace itself.
set -euo pipefail
mkdir -p out "$HOME/.android" && cp signing/debug.keystore "$HOME/.android/debug.keystore" && export ANDROID_USER_HOME="$HOME/.android"
VITE_APP_BUILD=4000000000000 npm run build | tail -1; cp -r dist dist-a
npx cap add android >/dev/null && npx cap sync android >/dev/null && APP_VERSION_CODE=1 node scripts/configure-android.mjs
sed -n '/<activity/,/<\/activity>/p' android/app/src/main/AndroidManifest.xml
(cd android && chmod +x gradlew && ./gradlew -q assembleDebug) && cp android/app/build/outputs/apk/debug/app-debug.apk out/L.apk
