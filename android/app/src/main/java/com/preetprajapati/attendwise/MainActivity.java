package com.preetprajapati.attendwise;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override public void onCreate(Bundle state) {
        registerPlugin(AttendanceWidget.class);
        super.onCreate(state);
    }
}
