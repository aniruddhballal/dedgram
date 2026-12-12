package com.dedgram.collector;

import java.util.Arrays;
import java.util.Collections;
import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class) @Config(sdk=28)
public class AnalysisResumeStateTest {
    static Profile profile() {
        ProfileCaptureRecord record = new ProfileCaptureRecord("owner");
        for (String field : ProfileCaptureRecord.FIELDS) record.absent(field, "Not shown");
        return record.finish();
    }
    static Reel reel(String code) {
        Reel reel = new Reel();
        reel.account = "owner"; reel.shortcode = code;
        reel.url = "https://www.instagram.com/reel/" + code + "/";
        reel.capturedAt = "1000";
        reel.caption = "Saved caption"; reel.captionExpanded = true;
        reel.datePosted = "November 15"; reel.captureStage = "finished";
        reel.likes = 1L; reel.comments = 2L; reel.viewsOrPlays = 3L;
        reel.reposts = 4L; reel.shares = 5L; reel.saves = 6L;
        return reel;
    }
    @Test public void checkpointOrderWinsOverCaptureStorageOrderAndKeepsMissingRecordHoles() throws Exception {
        Profile profile=profile();
        profile.details.put("complete_analysis",new JSONObject().put("captured_shortcodes",
                new org.json.JSONArray().put("FIRST").put("MISSING").put("LAST")));
        Reel first=reel("FIRST"),last=reel("LAST");
        AnalysisResumeState resume=new AnalysisResumeState("owner",profile,Arrays.asList(last,first));
        assertEquals(1,resume.blockFrom(first.url,"owner").size());
        assertEquals(1,resume.blockFrom(last.url,"owner").size());
    }
    @Test public void legacyCaptureTimesRestoreTraversalOrderInsteadOfInventoryInsertionOrder(){
        Reel first=reel("FIRST"),second=reel("SECOND"),third=reel("THIRD");
        first.capturedAt="1000";second.capturedAt="2000";third.capturedAt="3000";
        AnalysisResumeState resume=new AnalysisResumeState("owner",profile(),Arrays.asList(third,first,second));
        java.util.List<Reel> block=resume.blockFrom(first.url,"owner");
        assertEquals(Arrays.asList(first,second,third),block);
    }
    @Test public void afterFailedBoundarySavedReelsAreReusedIndividually() throws Exception {
        Profile profile = profile();
        profile.details.put("complete_analysis", new JSONObject().put("resume_error",
                new JSONObject().put("kind", "exit_url_mismatch")));
        Reel first = reel("FIRST"), second = reel("SECOND");
        AnalysisResumeState resume = new AnalysisResumeState("owner", profile, Arrays.asList(first,second));
        assertTrue(resume.blockFrom(first.url,"owner").isEmpty());
        assertSame(first, resume.reusable(first.url,"owner"));
        assertSame(second, resume.reusable(second.url,"owner"));
    }
    @Test public void onlyExactVerifiedUrlAndOwnerCanReuseCompleteRecord() {
        Reel saved = reel("ONE");
        AnalysisResumeState resume = new AnalysisResumeState("owner", profile(), Arrays.asList(saved));
        assertSame(saved, resume.reusable(saved.url, "@Owner"));
        assertNull(resume.reusable(saved.url, "other"));
        assertNull(resume.reusable("https://www.instagram.com/reel/NEW/", "owner"));
        assertNull(resume.reusable(saved.url + "?tracking=1", "owner"));
        assertEquals("1000", saved.capturedAt);
    }
    @Test public void incompleteOrFailedFieldsAndLegacyShellRecordsRequireFullCapture() {
        for (int kind = 0; kind < 7; kind++) {
            Reel saved = reel("ONE");
            if (kind == 0) saved.captionError = "Unreadable";
            if (kind == 1) saved.captionExpanded = false;
            if (kind == 2) saved.saves = null;
            if (kind == 3) saved.datePosted = "";
            if (kind == 4) saved.navigationError = "Return failed";
            if (kind == 5) saved.capturedAt = "";
            if (kind == 6) saved.caption = "";
            AnalysisResumeState resume = new AnalysisResumeState("owner", profile(), Arrays.asList(saved));
            assertNull("Incomplete record " + kind, resume.reusable(saved.url, "owner"));
        }
    }
    @Test public void verifiedUnexposedAndOwnerOnlyMetricsRemainReusable() throws Exception {
        Reel saved = reel("ONE");
        saved.likes = null; saved.likesAvailability = "owner_only";
        saved.saves = null;
        saved.metricAvailability = new JSONObject().put("saves", new JSONObject()
                .put("status", "not_exposed").put("source", "verified_reel_controls")
                .put("samples", 2).put("details_capture_verified", true)
                .put("first_observed_at", 1000).put("confirmed_at", 1600)
                .put("control_evidence", "Empty count between Save and next control"));
        AnalysisResumeState resume = new AnalysisResumeState("owner", profile(), Arrays.asList(saved));
        assertSame(saved, resume.reusable(saved.url, "owner"));
        saved.metricAvailability.getJSONObject("saves").put("samples", 1);
        assertNull(resume.reusable(saved.url, "owner"));
    }
    @Test public void mismatchedAndUnverifiedIdentitiesAreNeverIndexed() {
        for (int kind = 0; kind < 4; kind++) {
            Reel saved = reel("ONE");
            if (kind == 0) saved.urlError = "Unverified";
            if (kind == 1) saved.shortcode = "WRONG";
            if (kind == 2) saved.account = "other";
            if (kind == 3) saved.url = "https://example.com/reel/ONE/";
            AnalysisResumeState resume = new AnalysisResumeState("owner", profile(), Arrays.asList(saved));
            assertTrue(resume.savedCodes.isEmpty());
            assertNull(resume.reusable(saved.url, "owner"));
        }
    }
    @Test public void checkpointCountAloneCannotSkipMissingCaptureFiles() throws Exception {
        Profile profile = profile();
        profile.details.put("complete_analysis", new JSONObject().put("captured_count", 100));
        AnalysisResumeState resume = new AnalysisResumeState("owner", profile, Collections.emptyList());
        assertTrue(resume.hasCompleteProfile());
        assertTrue(resume.savedCodes.isEmpty());
        assertNull(resume.reusable(reel("ONE").url, "owner"));
    }
    @Test public void savedProfileRequiresSuccessfulCompleteFieldEvidence() throws Exception {
        Profile good = profile();
        assertTrue(new AnalysisResumeState("owner", good, Collections.emptyList()).hasCompleteProfile());
        for (int kind = 0; kind < 4; kind++) {
            Profile saved = profile();
            if (kind == 0) saved.details.put("capture_status", "failed");
            if (kind == 1) saved.details.remove("fetched_at");
            if (kind == 2) saved.details.put("navigation_error", "Still in About");
            if (kind == 3) saved.details.getJSONObject("field_availability").remove("bio");
            assertFalse(new AnalysisResumeState("owner", saved, Collections.emptyList()).hasCompleteProfile());
        }
    }
}
