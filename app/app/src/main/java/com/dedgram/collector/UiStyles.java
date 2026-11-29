package com.dedgram.collector;

import android.content.Context;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.TextView;

public final class UiStyles {
    public static final int BACKGROUND=0xFF0C0D10;
    public static final int SURFACE=0xFF17191E;
    public static final int INK=0xFFF5F5F3;
    public static final int MUTED=0xFF9B9DA5;
    public static final int BORDER=0xFF303238;
    private UiStyles() {}

    public static TextView text(Context context, String value, float size, int color, boolean bold) {
        TextView view = new TextView(context);
        view.setText(value);
        view.setTextSize(size);
        int displayColor=color==0xFF000000||color==0xFF312E81?INK:
                color==0xFF555555||color==0xFF666666||color==0xFF777777?MUTED:
                color==0xFF9A3412?0xFFFFB56A:color==0xFF166534?0xFF8FD6A2:color;
        view.setTextColor(displayColor);
        view.setTypeface(Typeface.DEFAULT, bold ? Typeface.BOLD : Typeface.NORMAL);
        return view;
    }

    public static TextView utility(Context context, String value) {
        TextView view = text(context, value.toUpperCase(), 10, INK, true);
        view.setLetterSpacing(0.12f);
        return view;
    }

    public static Button button(Context context, String label, View.OnClickListener listener, boolean primary) {
        Button button = new Button(context);
        button.setAllCaps(false);
        button.setText(label.toUpperCase());
        button.setTextSize(11);
        button.setLetterSpacing(0.08f);
        button.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        button.setTextColor(primary ? BACKGROUND : INK);
        button.setGravity(Gravity.CENTER);
        button.setMinHeight(dp(context, 48));
        button.setMinimumHeight(dp(context, 48));
        button.setPadding(dp(context, 14), 0, dp(context, 14), 0);
        button.setBackground(outline(context, primary ? INK : SURFACE, primary ? INK : BORDER));
        button.setOnClickListener(listener);
        return button;
    }

    public static View rule(Context context, int color, int height) {
        View view = new View(context);
        view.setBackgroundColor(color==0xFF000000||color==0xFFDDDDDD?BORDER:color);
        view.setLayoutParams(new android.widget.LinearLayout.LayoutParams(-1, dp(context, height)));
        return view;
    }

    public static GradientDrawable outline(Context context, int fill, int stroke) {
        GradientDrawable drawable = new GradientDrawable();
        drawable.setColor(fill==0xFFFFFFFF?SURFACE:fill==0xFF000000?BACKGROUND:fill);
        drawable.setStroke(dp(context, 1), stroke==0xFF000000||stroke==0xFFDDDDDD?BORDER:stroke);
        drawable.setCornerRadius(dp(context,12));
        return drawable;
    }

    public static int dp(Context context, int value) {
        return Math.round(value * context.getResources().getDisplayMetrics().density);
    }
}
