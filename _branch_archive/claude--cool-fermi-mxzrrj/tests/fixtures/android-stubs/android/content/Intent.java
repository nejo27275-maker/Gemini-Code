package android.content;

import android.net.Uri;

public class Intent {
    public static final String ACTION_VIEW = "android.intent.action.VIEW";
    public static final int FLAG_ACTIVITY_NEW_TASK = 0x10000000;

    public Intent() {
    }

    public Intent(String action, Uri uri) {
    }

    public Intent setClassName(String packageName, String className) { return this; }
    public Intent setAction(String action) { return this; }
    public Intent putExtra(String name, String value) { return this; }
    public Intent putExtra(String name, String[] value) { return this; }
    public Intent putExtra(String name, boolean value) { return this; }
    public Intent addFlags(int flags) { return this; }
}
