/** Configures the generated Capacitor Android project with Chess Dojo icons, dark theme, and Arabic name. */
import { copyFileSync, existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const res = 'android/app/src/main/res';
if (!existsSync(res)) {
  console.error('android/app/src/main/res not found. Run "npx cap add android" first.');
  process.exit(1);
}

// 1. Replace Capacitor default icons with Chess Dojo icons across all densities.
const icon = 'public/icons/icon-512.png';
const maskable = 'public/icons/maskable-512.png';
for (const entry of readdirSync(res)) {
  if (!/^mipmap-(m|h|xh|xxh|xxxh)dpi$/.test(entry)) continue;
  const dir = join(res, entry);
  copyFileSync(icon, join(dir, 'ic_launcher.png'));
  copyFileSync(icon, join(dir, 'ic_launcher_round.png'));
  copyFileSync(maskable, join(dir, 'ic_launcher_foreground.png'));
}

// 2. Match adaptive icon background to app theme (#262421).
writeFileSync(
  join(res, 'values/ic_launcher_background.xml'),
  '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#262421</color>\n</resources>\n',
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
  .replace(/<string name="app_name">[^<]*<\/string>/, '<string name="app_name">دوجو الشطرنج</string>')
  .replace(/<string name="title_activity_main">[^<]*<\/string>/, '<string name="title_activity_main">دوجو الشطرنج</string>');
writeFileSync(stringsPath, strings);

console.log('Android resources configured for Chess Dojo.');
