package com.dedgram.collector;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.ProgressBar;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;
import java.util.concurrent.atomic.AtomicInteger;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class) @Config(sdk=28)
public class CaptureProgressViewTest {
    @Test public void progressIsReadableAndOnlyExplicitStopEndsCapture(){
        AtomicInteger stopped=new AtomicInteger();
        CaptureProgressView view=new CaptureProgressView(RuntimeEnvironment.getApplication(),"Reel collection",stopped::incrementAndGet);
        view.update("19 / 161 attempted - Capturing REEL");
        LinearLayout header=(LinearLayout)view.getChildAt(0);
        assertEquals("19 / 161",((TextView)header.getChildAt(1)).getText().toString());
        assertEquals("Capturing REEL",((TextView)view.getChildAt(1)).getText().toString());
        assertEquals(118,((ProgressBar)view.getChildAt(2)).getProgress());
        view.performClick();assertEquals(0,stopped.get());view.stop.performClick();assertEquals(1,stopped.get());
    }
}
