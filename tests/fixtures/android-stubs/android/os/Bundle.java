package android.os;

public final class Bundle implements Parcelable {
    public int getInt(String key, int defaultValue) { return defaultValue; }
    public String getString(String key) { return null; }
}
