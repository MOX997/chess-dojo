/** Configures the generated Capacitor Android project: dynamic icons, dark theme, Arabic name, version, permissions and backup rules. */
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const res = 'android/app/src/main/res';
const { appId, appName } = JSON.parse(readFileSync('capacitor.config.json', 'utf8'));
if (!existsSync(res)) {
  console.error('android/app/src/main/res not found. Run "npx cap add android" first.');
  process.exit(1);
}

// 1. Place UHD icons (1024px adaptive foreground + 512px legacy) in mipmap-xxxhdpi and remove
//    lower-density Capacitor defaults so every phone scales down cleanly from 1024px (zero blur, tiny APK).
const luffyIcon = 'android-assets/legacy.png';
const luffyFg = 'android-assets/foreground.png';
const classicIcon = 'android-assets/classic-legacy.png';
const classicFg = 'android-assets/classic-foreground.png';
for (const entry of readdirSync(res)) {
  if (!/^mipmap-(m|h|xh|xxh)dpi$/.test(entry)) continue;
  const dir = join(res, entry);
  for (const name of ['ic_launcher.png', 'ic_launcher_round.png', 'ic_launcher_foreground.png']) {
    rmSync(join(dir, name), { force: true });
  }
}
const xxxhdpi = join(res, 'mipmap-xxxhdpi');
mkdirSync(xxxhdpi, { recursive: true });
copyFileSync(luffyIcon, join(xxxhdpi, 'ic_launcher.png'));
copyFileSync(luffyIcon, join(xxxhdpi, 'ic_launcher_round.png'));
copyFileSync(luffyFg, join(xxxhdpi, 'ic_launcher_foreground.png'));
copyFileSync(classicIcon, join(xxxhdpi, 'ic_launcher_classic.png'));
copyFileSync(classicIcon, join(xxxhdpi, 'ic_launcher_classic_round.png'));
copyFileSync(classicFg, join(xxxhdpi, 'ic_launcher_classic_foreground.png'));

// 2. Adaptive icon backgrounds (matching each icon's edge) + adaptive XMLs for the Classic icon.
writeFileSync(
  join(res, 'values/ic_launcher_background.xml'),
  `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="ic_launcher_background">#151f30</color>
    <color name="ic_launcher_classic_background">#0f8f62</color>
</resources>
`,
);
const anydpi = join(res, 'mipmap-anydpi-v26');
mkdirSync(anydpi, { recursive: true });
const classicAdaptive = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_classic_background"/>
    <foreground android:drawable="@mipmap/ic_launcher_classic_foreground"/>
</adaptive-icon>
`;
writeFileSync(join(anydpi, 'ic_launcher_classic.xml'), classicAdaptive);
writeFileSync(join(anydpi, 'ic_launcher_classic_round.xml'), classicAdaptive);

// 3. Dark status bar, navigation bar, and splash screen (#262421 / #302e2b) with no white flash.
writeFileSync(
  join(res, 'values/styles.xml'),
  `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <style name="AppTheme" parent="Theme.AppCompat.DayNight.NoActionBar">
        <item name="colorPrimary">#262421</item>
        <item name="colorPrimaryDark">#262421</item>
        <item name="colorAccent">#81b64c</item>
        <item name="android:statusBarColor">#262421</item>
        <item name="android:navigationBarColor">#262421</item>
        <item name="android:windowLightStatusBar">false</item>
        <item name="android:windowBackground">#302e2b</item>
    </style>

    <style name="AppTheme.NoActionBar" parent="AppTheme">
        <item name="windowActionBar">false</item>
        <item name="windowNoTitle">true</item>
    </style>

    <style name="AppTheme.NoActionBarLaunch" parent="Theme.SplashScreen">
        <item name="windowSplashScreenBackground">#141923</item>
        <item name="postSplashScreenTheme">@style/AppTheme.NoActionBar</item>
        <item name="android:statusBarColor">#141923</item>
        <item name="android:navigationBarColor">#141923</item>
        <item name="android:windowBackground">#141923</item>
    </style>
</resources>
`,
);

// 4. Ensure Arabic app name is set in strings.xml.
const stringsPath = join(res, 'values/strings.xml');
const strings = readFileSync(stringsPath, 'utf8')
  .replace(/<string name="app_name">[^<]*<\/string>/, `<string name="app_name">${appName}</string>`)
  .replace(/<string name="title_activity_main">[^<]*<\/string>/, `<string name="title_activity_main">${appName}</string>`);
writeFileSync(stringsPath, strings);

// 5. Version: the build number must grow, or Android refuses the update.
const gradlePath = 'android/app/build.gradle';
const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
const code = Math.max(2, Number(process.env.APP_VERSION_CODE) || 2);
const gradle = readFileSync(gradlePath, 'utf8')
  .replace(/versionCode \d+/, `versionCode ${code}`)
  .replace(/versionName "[^"]*"/, `versionName "${version}"`);
if (!gradle.includes(`versionCode ${code}`)) throw new Error('versionCode not found in android/app/build.gradle');
writeFileSync(gradlePath, gradle);

// 6. Vibration works only with this permission. The storage pair is for Android 10 and older,
//    where saving a backup into Documents still needs it.
const manifestPath = 'android/app/src/main/AndroidManifest.xml';
let manifest = readFileSync(manifestPath, 'utf8');
const permissions = [
  '<uses-permission android:name="android.permission.VIBRATE" />',
  '<uses-permission android:name="android.permission.READ_EXTERNAL_STORAGE" android:maxSdkVersion="29" />',
  '<uses-permission android:name="android.permission.WRITE_EXTERNAL_STORAGE" android:maxSdkVersion="29" />',
].filter((line) => !manifest.includes(line));
manifest = manifest.replace('</manifest>', `${permissions.map((line) => `    ${line}\n`).join('')}</manifest>`);
if (!manifest.includes('requestLegacyExternalStorage')) manifest = manifest.replace('<application', '<application\n        android:requestLegacyExternalStorage="true"');

// 7. Android's own cloud backup keeps the training data. The downloaded app files stay out of it:
//    they come again by themselves, and they would eat most of the space a backup may take.
mkdirSync(join(res, 'xml'), { recursive: true });
const leaveOut = '<exclude domain="file" path="updates/" />';
writeFileSync(join(res, 'xml/backup_rules.xml'), `<?xml version="1.0" encoding="utf-8"?>\n<full-backup-content>${leaveOut}</full-backup-content>\n`);
writeFileSync(
  join(res, 'xml/data_extraction_rules.xml'),
  `<?xml version="1.0" encoding="utf-8"?>\n<data-extraction-rules>\n    <cloud-backup>${leaveOut}</cloud-backup>\n    <device-transfer>${leaveOut}</device-transfer>\n</data-extraction-rules>\n`,
);
if (!manifest.includes('dataExtractionRules')) manifest = manifest.replace('<application', '<application\n        android:fullBackupContent="@xml/backup_rules"\n        android:dataExtractionRules="@xml/data_extraction_rules"');

// 8. Google signs in through the phone's browser, and this address brings the player back (src/db/cloudSync.ts, APP_LINK).
const link = '<data android:scheme="com.mox997.tarqia" android:host="login" />';
if (!manifest.includes(link)) {
  manifest = manifest.replace(
    '</activity>',
    `    <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                ${link}
            </intent-filter>
        </activity>`,
  );
}
if (!manifest.includes(link) || !manifest.includes('android:launchMode="singleTask"')) throw new Error('the sign-in link could not be added to AndroidManifest.xml');

// 9. Dynamic home-screen launcher icon switching (Luffy default vs Classic crowned pawn) via activity-alias.
//    MainActivity keeps the OAuth deep-link filter and is never disabled; MAIN/LAUNCHER lives on the two aliases.
if (!manifest.includes('android:name=".IconLuffy"')) {
  const launcherFilter = /<intent-filter>\s*<action android:name="android\.intent\.action\.MAIN"\s*\/>\s*<category android:name="android\.intent\.category\.LAUNCHER"\s*\/>\s*<\/intent-filter>/;
  if (!launcherFilter.test(manifest)) throw new Error('MAIN/LAUNCHER intent-filter not found in AndroidManifest.xml');
  manifest = manifest.replace(launcherFilter, '');
  const aliases = `
        <activity-alias
            android:name=".IconLuffy"
            android:enabled="true"
            android:exported="true"
            android:icon="@mipmap/ic_launcher"
            android:roundIcon="@mipmap/ic_launcher_round"
            android:label="@string/title_activity_main"
            android:targetActivity=".MainActivity">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity-alias>

        <activity-alias
            android:name=".IconClassic"
            android:enabled="false"
            android:exported="true"
            android:icon="@mipmap/ic_launcher_classic"
            android:roundIcon="@mipmap/ic_launcher_classic_round"
            android:label="@string/title_activity_main"
            android:targetActivity=".MainActivity">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity-alias>`;
  manifest = manifest.replace('</activity>', `</activity>${aliases}`);
}
if (!manifest.includes('android:name=".IconLuffy"') || !manifest.includes('android:name=".IconClassic"')) {
  throw new Error('activity-alias entries could not be added to AndroidManifest.xml');
}
writeFileSync(manifestPath, manifest);

// 10. Native Capacitor plugin (AppIconPlugin.java) + register it in MainActivity.java.
const javaDir = join('android/app/src/main/java', ...appId.split('.'));
mkdirSync(javaDir, { recursive: true });
writeFileSync(
  join(javaDir, 'AppIconPlugin.java'),
  `package ${appId};

import android.content.ComponentName;
import android.content.pm.PackageManager;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "AppIcon")
public class AppIconPlugin extends Plugin {
    private static final String LUFFY = "${appId}.IconLuffy";
    private static final String CLASSIC = "${appId}.IconClassic";

    @PluginMethod
    public void getIcon(PluginCall call) {
        PackageManager pm = getContext().getPackageManager();
        int state = pm.getComponentEnabledSetting(new ComponentName(getContext(), CLASSIC));
        JSObject res = new JSObject();
        res.put("id", state == PackageManager.COMPONENT_ENABLED_STATE_ENABLED ? "classic" : "luffy");
        res.put("supported", true);
        call.resolve(res);
    }

    @PluginMethod
    public void setIcon(PluginCall call) {
        String id = call.getString("id", "luffy");
        boolean wantClassic = "classic".equals(id);
        PackageManager pm = getContext().getPackageManager();
        ComponentName enable = new ComponentName(getContext(), wantClassic ? CLASSIC : LUFFY);
        ComponentName disable = new ComponentName(getContext(), wantClassic ? LUFFY : CLASSIC);
        // Enable the new alias first so the launcher always sees one active entry.
        pm.setComponentEnabledSetting(enable, PackageManager.COMPONENT_ENABLED_STATE_ENABLED, PackageManager.DONT_KILL_APP);
        pm.setComponentEnabledSetting(disable, PackageManager.COMPONENT_ENABLED_STATE_DISABLED, PackageManager.DONT_KILL_APP);
        JSObject res = new JSObject();
        res.put("id", wantClassic ? "classic" : "luffy");
        res.put("applied", true);
        call.resolve(res);
    }
}
`,
);
writeFileSync(
  join(javaDir, 'MainActivity.java'),
  `package ${appId};

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(AppIconPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
`,
);

console.log(`Android project configured: ${appName} ${version} (build ${code}) with dynamic AppIcon aliases.`);
