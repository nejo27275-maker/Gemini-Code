package android.app;

import android.content.Context;
import android.content.Intent;
import android.os.Parcelable;

public final class PendingIntent implements Parcelable {
    public static final int FLAG_UPDATE_CURRENT = 0x08000000;
    public static final int FLAG_IMMUTABLE = 0x04000000;

    private PendingIntent() {
    }

    public static PendingIntent getActivity(Context context, int requestCode, Intent intent, int flags) { throw new RuntimeException("Stub!"); }
}
