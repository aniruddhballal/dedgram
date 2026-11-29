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
