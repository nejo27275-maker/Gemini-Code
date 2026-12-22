package android.content;

import android.content.pm.PackageManager;

public abstract class Context {
    public abstract PackageManager getPackageManager();
    public abstract Context getApplicationContext();
    public abstract ComponentName startService(Intent service);
    public abstract ComponentName startForegroundService(Intent service);
    public abstract void startActivity(Intent intent);
    public abstract int checkSelfPermission(String permission);
    public abstract String getPackageName();
}
