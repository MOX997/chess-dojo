/** Configures the generated Capacitor Android project: icons, dark theme, Arabic name, version, permissions and backup rules. */
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const res = 'android/app/src/main/res';
const { appName } = JSON.parse(readFileSync('capacitor.config.json', 'utf8'));
if (!existsSync(res)) {
  console.error('android/app/src/main/res not found. Run "npx cap add android" first.');
  process.exit(1);
}

// 1. Replace Capacitor default icons across all densities. The foreground keeps its subject inside
//    the circle that every launcher shape leaves visible.
const icon = 'android-assets/legacy.png';
const maskable = 'android-assets/foreground.png';
for (const entry of readdirSync(res)) {
  if (!/^mipmap-(m|h|xh|xxh|xxxh)dpi$/.test(entry)) continue;
  const dir = join(res, entry);
  copyFileSync(icon, join(dir, 'ic_launcher.png'));
  copyFileSync(icon, join(dir, 'ic_launcher_round.png'));
  copyFileSync(maskable, join(dir, 'ic_launcher_foreground.png'));
}

// 2. The adaptive icon's background matches the edge of the foreground.
writeFileSync(
  join(res, 'values/ic_launcher_background.xml'),
  '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#151f30</color>\n</resources>\n',
);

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
        <item name="windowSplashScreenBackground">#302e2b</item>
        <item name="windowSplashScreenAnimatedIcon">@mipmap/ic_launcher_foreground</item>
        <item name="postSplashScreenTheme">@style/AppTheme.NoActionBar</item>
        <item name="android:statusBarColor">#262421</item>
        <item name="android:navigationBarColor">#262421</item>
        <item name="android:windowBackground">#302e2b</item>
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
writeFileSync(manifestPath, manifest);

console.log(`Android project configured: ${appName} ${version} (build ${code}).`);
