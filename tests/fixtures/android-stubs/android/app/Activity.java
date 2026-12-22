package android.app;

import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Bundle;

public class Activity extends Context {
    protected void onCreate(Bundle savedInstanceState) {
    }

    public void finish() {
    }

    public final void requestPermissions(String[] permissions, int requestCode) {
    }

    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
    }

    @Override public PackageManager getPackageManager() { throw new RuntimeException("Stub!"); }
    @Override public Context getApplicationContext() { throw new RuntimeException("Stub!"); }
    @Override public ComponentName startService(Intent service) { throw new RuntimeException("Stub!"); }
    @Override public ComponentName startForegroundService(Intent service) { throw new RuntimeException("Stub!"); }
    @Override public void startActivity(Intent intent) { throw new RuntimeException("Stub!"); }
    @Override public int checkSelfPermission(String permission) { throw new RuntimeException("Stub!"); }
    @Override public String getPackageName() { throw new RuntimeException("Stub!"); }
}
