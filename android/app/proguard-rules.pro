# MitaStock Android R8 / ProGuard Optimization Rules
-optimizationpasses 5
-dontusemixedcaseclassnames
-dontskipnonpubliclibraryclasses
-verbose

# Preserve WebView JavaScript bridge & Capacitor plugins
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
-keepattributes JavascriptInterface
-keepattributes *Annotation*

-keep class com.getcapacitor.** { *; }
-keep class com.mitakeuna.mitastock.** { *; }

# Keep stack trace line numbers for crash diagnostics
-renamesourcefileattribute SourceFile
-keepattributes SourceFile,LineNumberTable

# Strip verbose debug logs in release APK/AAB
-assumenosideeffects class android.util.Log {
    public static boolean isLoggable(java.lang.String, int);
    public static int v(...);
    public static int d(...);
}
