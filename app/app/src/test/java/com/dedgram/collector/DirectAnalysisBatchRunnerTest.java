package com.dedgram.collector;

import android.view.accessibility.AccessibilityNodeInfo;
import java.util.Arrays;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class) @Config(sdk=28)
public class DirectAnalysisBatchRunnerTest {
    @Test @org.robolectric.annotation.LooperMode(org.robolectric.annotation.LooperMode.Mode.PAUSED)
    public void batchEndRetainsFailedAccountAndReason()throws Exception{
        android.content.Context context=RuntimeEnvironment.getApplication();
        final String[] progress={""};
        DirectAnalysisBatchRunner.Host host=new DirectAnalysisBatchRunner.Host(){
            public AccessibilityNodeInfo root(){return null;}
            public void open(String username){}
            public void analyze(){}
            public void progress(String message){progress[0]=message;}
            public void stopSession(){}
        };
        DirectAnalysisBatchRunner.arm(context,Arrays.asList("owner"));
        DirectAnalysisBatchRunner runner=DirectAnalysisBatchRunner.consume(context,host);
        for(String field:new String[]{"running","analyzing"}){
            java.lang.reflect.Field f=DirectAnalysisBatchRunner.class.getDeclaredField(field);f.setAccessible(true);f.setBoolean(runner,true);
        }
        runner.finished("Copy link failed",false,false);
        org.robolectric.Shadows.shadowOf(android.os.Looper.getMainLooper()).idleFor(java.time.Duration.ofSeconds(2));
        assertFalse(runner.isRunning());
        assertTrue(progress[0].contains("0 complete, 1 failed"));
        assertTrue(progress[0].contains("@owner: Copy link failed"));
    }
    @Test @org.robolectric.annotation.LooperMode(org.robolectric.annotation.LooperMode.Mode.PAUSED)
    public void rateLimitStopsWholeBatchWithoutOpeningAnotherAccount()throws Exception{
        android.content.Context context=RuntimeEnvironment.getApplication();
        final int[] opened={0},stopped={0};final String[] progress={""};
        DirectAnalysisBatchRunner.Host host=new DirectAnalysisBatchRunner.Host(){
            public AccessibilityNodeInfo root(){return null;}
            public void open(String username){opened[0]++;}
            public void analyze(){}
            public void progress(String message){progress[0]=message;}
            public void stopSession(){stopped[0]++;}
        };
        DirectAnalysisBatchRunner.arm(context,Arrays.asList("owner","another"));
        DirectAnalysisBatchRunner runner=DirectAnalysisBatchRunner.consume(context,host);
        for(String field:new String[]{"running","analyzing"}){
            java.lang.reflect.Field f=DirectAnalysisBatchRunner.class.getDeclaredField(field);f.setAccessible(true);f.setBoolean(runner,true);
        }
        runner.finished("Instagram requires attention: rate_limited",true,false);
        org.robolectric.Shadows.shadowOf(android.os.Looper.getMainLooper()).idleFor(java.time.Duration.ofSeconds(20));
        assertFalse(runner.isRunning());assertEquals(1,stopped[0]);assertEquals(0,opened[0]);
        assertTrue(progress[0].contains("rate_limited"));
    }
    @Test public void selectedAccountsArmWithoutReelCountsOrImportedUrls(){
        android.content.Context context=RuntimeEnvironment.getApplication();
        DirectAnalysisBatchRunner.Host host=new DirectAnalysisBatchRunner.Host(){
            public AccessibilityNodeInfo root(){return null;}
            public void open(String username){}
            public void analyze(){}
            public void progress(String message){}
            public void stopSession(){}
        };
        DirectAnalysisBatchRunner.arm(context,Arrays.asList("unknown_count","known_count"));
        DirectAnalysisBatchRunner first=DirectAnalysisBatchRunner.consume(context,host);
        assertNotNull(first);
        assertNull(DirectAnalysisBatchRunner.consume(context,host));
    }
}
