package com.preetprajapati.attendwise;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.widget.RemoteViews;

public class SummaryProvider extends AppWidgetProvider {
    @Override public void onUpdate(Context c, AppWidgetManager manager, int[] ids) {
        RemoteViews views = new RemoteViews(c.getPackageName(), R.layout.attendance_summary);
        views.setTextViewText(R.id.summary, c.getSharedPreferences("widget", Context.MODE_PRIVATE)
            .getString("summary","Open your schedule"));
        views.setOnClickPendingIntent(R.id.summaryRoot, PendingIntent.getActivity(c, 0,
            new Intent(c, MainActivity.class), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT));
        for(int id : ids) manager.updateAppWidget(id, views);
    }
}
