package com.dedgram.collector;

import android.graphics.Canvas;
import android.graphics.ColorFilter;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.PixelFormat;
import android.graphics.RectF;
import android.graphics.drawable.Drawable;

/** Small, density-independent outline glyphs; no bitmap assets or icon font required. */
final class QuickBallDrawable extends Drawable {
    static final int HANDLE=0,PROFILE=1,REEL=2,ANALYSIS=3,CLOSE=4,LABEL=5;
    private final Paint paint=new Paint(Paint.ANTI_ALIAS_FLAG);
    private final int kind;
    private boolean right,saved,busy;
    QuickBallDrawable(int kind){this.kind=kind;}
    void state(boolean right,boolean saved,boolean busy){this.right=right;this.saved=saved;this.busy=busy;invalidateSelf();}
    @Override public void draw(Canvas canvas){
        int checkpoint=canvas.save();canvas.translate(getBounds().left,getBounds().top);
        canvas.scale(getBounds().width()/48f,getBounds().height()/48f);
        paint.setStyle(Paint.Style.FILL);
        if(kind==LABEL){
            paint.setColor(0xF2171C27);canvas.drawRoundRect(new RectF(4,35,44,48),6,6,paint);
        }else if(kind==HANDLE){
            if(right){canvas.translate(48,0);canvas.scale(-1,1);}
            paint.setColor(0xED1C2026);canvas.drawRoundRect(new RectF(-12,8,37,40),15,15,paint);
            paint.setStyle(Paint.Style.STROKE);paint.setStrokeCap(Paint.Cap.ROUND);
            paint.setColor(0xCCEEF2F6);paint.setStrokeWidth(2.5f);
            canvas.drawLine(17,20,24,24,paint);canvas.drawLine(24,24,17,28,paint);
            if(saved||busy){paint.setStyle(Paint.Style.FILL);paint.setColor(saved?0xFF9BCBB7:0xFFB5BDC8);canvas.drawCircle(20,13,2,paint);}
        }else{
            if(kind==CLOSE){paint.setColor(0xF21C2026);canvas.drawCircle(24,24,23,paint);}
            paint.setStyle(Paint.Style.STROKE);paint.setStrokeWidth(2.1f);paint.setStrokeCap(Paint.Cap.ROUND);paint.setStrokeJoin(Paint.Join.ROUND);
            paint.setColor(kind==PROFILE&&saved?0xFF9BCBB7:0xFFE7EBF0);
            if(kind==PROFILE){canvas.drawCircle(24,19,4.2f,paint);canvas.drawArc(new RectF(15,25,33,37),185,170,false,paint);}
            else if(kind==REEL){
                canvas.drawRoundRect(new RectF(14,14,34,34),5,5,paint);
                Path p=new Path();p.moveTo(22,19);p.lineTo(29,24);p.lineTo(22,29);p.close();canvas.drawPath(p,paint);
            }else if(kind==ANALYSIS){
                canvas.drawArc(new RectF(14,14,34,34),-82,296,false,paint);
                Path p=new Path();p.moveTo(19,24);p.lineTo(23,28);p.lineTo(30,20);canvas.drawPath(p,paint);
                canvas.drawLine(32,11,32,17,paint);canvas.drawLine(29,14,35,14,paint);
            }else{canvas.drawLine(19,19,29,29,paint);canvas.drawLine(29,19,19,29,paint);}
        }
        canvas.restoreToCount(checkpoint);
    }
    @Override public void setAlpha(int alpha){paint.setAlpha(alpha);invalidateSelf();}
    @Override public void setColorFilter(ColorFilter filter){paint.setColorFilter(filter);invalidateSelf();}
    @Override public int getOpacity(){return PixelFormat.TRANSLUCENT;}
}
