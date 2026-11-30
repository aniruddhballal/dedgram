package com.dedgram.collector;

import android.app.Dialog;
import android.os.Looper;
import android.view.View;
import android.view.ViewGroup;
import android.widget.TextView;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.LooperMode;
import org.robolectric.util.ReflectionHelpers;
import static org.junit.Assert.*;
import static org.robolectric.Shadows.shadowOf;

@RunWith(RobolectricTestRunner.class) @Config(sdk=28)
@LooperMode(LooperMode.Mode.PAUSED)
public class LoadingStateTest {
    private ActivityController<MainActivity> controller;
    private MainActivity activity;

    @Before public void setup() throws Exception {
        controller = Robolectric.buildActivity(MainActivity.class).setup();
        activity = controller.get();
        drainLoads();
    }
    @After public void teardown() { controller.pause().stop().destroy(); }

    private void drainLoads() throws Exception {
        ExecutorService executor = ReflectionHelpers.getField(activity, "catalogExecutor");
        for (int i = 0; i < 10; i++) {
            executor.submit(() -> {}).get(5, TimeUnit.SECONDS);
            shadowOf(Looper.getMainLooper()).idle();
            if ((int) ReflectionHelpers.getField(activity, "activeLoads") == 0) return;
        }
        fail("Loading never completed");
    }
    private void runLoading(Callable<Runnable> work) {
        ReflectionHelpers.callInstanceMethod(activity, "runLoading",
                ReflectionHelpers.ClassParameter.from(String.class, "Adding profiles…"),
                ReflectionHelpers.ClassParameter.from(Callable.class, work));
    }
    private Dialog loader() { return ReflectionHelpers.getField(activity, "loadingDialog"); }

    @Test public void loaderCoversScreenExplainsWaitAndRejectsBack() throws Exception {
        AtomicBoolean completed = new AtomicBoolean();
        runLoading(() -> () -> completed.set(true));
        Dialog dialog = loader();
        assertTrue(dialog.isShowing());
        assertEquals(-1, dialog.getWindow().getAttributes().width);
        assertEquals(-1, dialog.getWindow().getAttributes().height);
        assertTrue(hasText(dialog.getWindow().getDecorView(), "Adding profiles…"));
        assertTrue(hasText(dialog.getWindow().getDecorView(),
                "Please wait. Do not tap, click, or perform any actions until this finishes."));
        dialog.onBackPressed();
        assertTrue(dialog.isShowing());
        assertFalse(completed.get());
        drainLoads();
        assertTrue(completed.get());
        assertFalse(dialog.isShowing());
    }

    @Test public void failureReleasesBlockingScreen() throws Exception {
        runLoading(() -> { throw new java.io.IOException("Storage unavailable"); });
        Dialog dialog = loader();
        drainLoads();
        assertFalse(dialog.isShowing());
        assertNull(loader());
        assertTrue(org.robolectric.shadows.ShadowToast.getTextOfLatestToast().contains("Storage unavailable"));
    }

    @Test public void followUpWorkKeepsSameBlockingScreen() throws Exception {
        AtomicBoolean sameDialog = new AtomicBoolean();
        runLoading(() -> () -> {
            Dialog first = loader();
            runLoading(() -> () -> {});
            sameDialog.set(first == loader() && first.isShowing());
        });
        Dialog dialog = loader();
        drainLoads();
        assertTrue(sameDialog.get());
        assertFalse(dialog.isShowing());
    }

    private boolean hasText(View view, String text) {
        if (view instanceof TextView && text.contentEquals(((TextView) view).getText())) return true;
        if (view instanceof ViewGroup) {
            ViewGroup group = (ViewGroup) view;
            for (int i = 0; i < group.getChildCount(); i++) if (hasText(group.getChildAt(i), text)) return true;
        }
        return false;
    }
}
