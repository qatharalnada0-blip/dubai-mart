# Keep Capacitor Bridge and annotated Plugin classes/methods
-keep class com.getcapacitor.** { *; }
-keep @com.getcapacitor.annotation.CapacitorPlugin class * { *; }
-keepclassmembers class * {
    @com.getcapacitor.PluginMethod public *;
    @com.getcapacitor.annotation.PermissionCallback public *;
    @com.getcapacitor.annotation.ActivityCallback public *;
}

# Keep custom Dubai Mart POS native thermal printer plugin
-keep class com.dubaimart.pos.ThermalPrinterPlugin { *; }
-keep class com.dubaimart.pos.MainActivity { *; }

# Keep JS interfaces exposed to WebView
-keepattributes *Annotation*,JavascriptInterface,SourceFile,LineNumberTable
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
