# Add project specific ProGuard rules here.
# You can control the set of applied configuration files using the
# proguardFiles setting in build.gradle.
#
# For more details, see
#   http://developer.android.com/guide/developing/tools/proguard.html

# Keep Capacitor & TibyanNativeAndroid WebView JavascriptInterface methods intact for R8/ProGuard
-keepclassmembers class id.sch.attibyan.employeehub.TibyanJsBridge {
    @android.webkit.JavascriptInterface <methods>;
}
-keep class id.sch.attibyan.employeehub.TibyanPushService { *; }
-keep class id.sch.attibyan.employeehub.TibyanKeepAliveJobService { *; }
-keep class id.sch.attibyan.employeehub.TibyanBootReceiver { *; }
-keep class id.sch.attibyan.employeehub.TibyanPrayerAlarmReceiver { *; }
-keep class id.sch.attibyan.employeehub.TibyanWakeScreenActivity { *; }

# Uncomment this to preserve the line number information for
# debugging stack traces.
#-keepattributes SourceFile,LineNumberTable

# If you keep the line number information, uncomment this to
# hide the original source file name.
#-renamesourcefileattribute SourceFile
