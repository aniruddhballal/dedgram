package com.dedgram.collector;

import android.content.Context;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.text.TextUtils;
import android.view.Gravity;
import android.view.View;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Small non-focusable status surface with one explicit Stop target. */
final class CaptureProgressView extends LinearLayout {
    private final TextView count, detail;
    private final ProgressBar progress;
    final TextView stop;
    CaptureProgressView(Context context,String title,Runnable onStop){
        super(context);setOrientation(VERTICAL);setPadding(dp(14),dp(8),dp(8),dp(12));
        GradientDrawable background=new GradientDrawable();background.setColor(0xF21C2026);
        background.setCornerRadius(dp(18));background.setStroke(dp(1),0x26FFFFFF);setBackground(background);setElevation(dp(10));
        LinearLayout header=new LinearLayout(context);header.setGravity(Gravity.CENTER_VERTICAL);
        TextView heading=text(title,13,0xFFF5F6F7);heading.setTypeface(Typeface.create("sans-serif-medium",Typeface.NORMAL));
        header.addView(heading,new LayoutParams(0,dp(40),1));heading.setGravity(Gravity.CENTER_VERTICAL);
        count=text("",11,0xFFB5BDC8);header.addView(count,new LayoutParams(-2,-2));
        stop=text("\u25a0",14,0xFFE7EBF0);stop.setGravity(Gravity.CENTER);stop.setContentDescription("Stop "+title.toLowerCase(java.util.Locale.ROOT));
        stop.setBackground(new android.graphics.drawable.RippleDrawable(android.content.res.ColorStateList.valueOf(0x33FFFFFF),null,null));
        stop.setOnClickListener(v->onStop.run());header.addView(stop,new LayoutParams(dp(44),dp(44)));addView(header);
        detail=text("Preparing",12,0xFFBBC3CE);detail.setMaxLines(4);detail.setEllipsize(TextUtils.TruncateAt.END);
        LayoutParams caption=new LayoutParams(-1,-2);caption.rightMargin=dp(8);addView(detail,caption);
        progress=new ProgressBar(context,null,android.R.attr.progressBarStyleHorizontal);progress.setMax(1000);
        progress.setProgressTintList(android.content.res.ColorStateList.valueOf(0xFFE3E9F1));
        progress.setProgressBackgroundTintList(android.content.res.ColorStateList.valueOf(0xFF39414C));
        LayoutParams bar=new LayoutParams(-1,dp(2));bar.topMargin=dp(10);bar.rightMargin=dp(8);addView(progress,bar);
        setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
    }
    private int dp(int value){return Math.round(value*getResources().getDisplayMetrics().density);}
    private TextView text(String value,int size,int color){TextView view=new TextView(getContext());view.setText(value);view.setTextSize(size);view.setTextColor(color);return view;}
    void update(String message){
        Matcher parsed=Pattern.compile("^(\\d+)\\s*/\\s*(\\d+)\\s*attempted\\s*-\\s*(.*)$",Pattern.DOTALL).matcher(message);
        if(parsed.matches()){
            int done=Integer.parseInt(parsed.group(1)),total=Integer.parseInt(parsed.group(2));
            count.setText(done+" / "+total);progress.setIndeterminate(false);progress.setProgress(total==0?0:(int)Math.min(1000,1000L*done/total));detail.setText(parsed.group(3));
        }else{count.setText("");detail.setText(message);progress.setIndeterminate(true);}
        setContentDescription(message);
    }
}
