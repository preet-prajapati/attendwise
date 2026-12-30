package com.preetprajapati.attendwise;

import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name="AttendanceWidget")
public class AttendanceWidget extends Plugin {
    @PluginMethod public void update(PluginCall call) {
        Context c = getContext();
        c.getSharedPreferences("widget", Context.MODE_PRIVATE).edit()
            .putString("slots",call.getString("slots","[]"))
            .putString("summary", call.getString("summary", "Open your schedule")).apply();
        AppWidgetManager manager = AppWidgetManager.getInstance(c);
        new SummaryProvider().onUpdate(c, manager, manager.getAppWidgetIds(new ComponentName(c, SummaryProvider.class)));
        new NextClassProvider().onUpdate(c,manager,manager.getAppWidgetIds(new ComponentName(c,NextClassProvider.class)));
        call.resolve();
    }
}
