package com.preetprajapati.attendwise;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.widget.RemoteViews;
import org.json.JSONArray;
import org.json.JSONObject;
import org.json.JSONException;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

public class NextClassProvider extends AppWidgetProvider {
    @Override public void onUpdate(Context c, AppWidgetManager manager, int[] ids) {
        if(ids.length == 0) return;
        RemoteViews views = new RemoteViews(c.getPackageName(), R.layout.next_class);
        String title = "Open AttendWise";
        String detail = "Refresh your next 14 days";
        try {
            JSONArray rows = new JSONArray(c.getSharedPreferences("widget", Context.MODE_PRIVATE)
                .getString("slots","[]"));
            long now = System.currentTimeMillis();
            SimpleDateFormat fmt = new SimpleDateFormat("EEE d MMM · HH:mm",Locale.getDefault());
            for(int i=0;i<rows.length();i++){
                JSONObject row = rows.getJSONObject(i);
                if(row.getLong("end") <= now) continue;
                long start = row.getLong("start");
                title = row.getString("name");
                detail = fmt.format(new Date(start)) + " – " +
                    new SimpleDateFormat("HH:mm",Locale.getDefault()).format(new Date(row.getLong("end")));
                break;
            }
        } catch(JSONException ignored) { /* Refresh from the app on the next open. */ }
        views.setTextViewText(R.id.nextSubject,title);
        views.setTextViewText(R.id.nextTime,detail);
        views.setOnClickPendingIntent(R.id.summaryRoot,PendingIntent.getActivity(c,1,
            new Intent(c,MainActivity.class),PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT));
        for(int id:ids) manager.updateAppWidget(id,views);
    }
}
