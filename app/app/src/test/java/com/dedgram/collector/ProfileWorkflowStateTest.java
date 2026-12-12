package com.dedgram.collector;

import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class) @Config(sdk=28)
public class ProfileWorkflowStateTest {
    private Profile profile(String details)throws Exception{return new Profile("owner","owner","1",new JSONObject(details));}
    private PendingReels queue(String... statuses)throws Exception{
        org.json.JSONArray entries=new org.json.JSONArray();
        for(int i=0;i<statuses.length;i++)entries.put(new JSONObject().put("url","https://instagram.com/reel/CODE"+i+"/").put("username","owner")
                .put("status",statuses[i]==null?JSONObject.NULL:statuses[i]));
        return new PendingReels(new JSONObject().put("reels",entries).toString());
    }
    @Test public void separatesProfileGridUrlAndDetailStages()throws Exception{
        assertEquals(ProfileWorkflowState.Stage.PROFILE,ProfileWorkflowState.of(profile("{}"),null).stage);
        assertEquals(ProfileWorkflowState.Stage.GRID_COUNT,ProfileWorkflowState.of(profile("{\"capture_status\":\"complete\"}"),null).stage);
        Profile withCount=profile("{\"capture_status\":\"complete\",\"reels_count\":3}");
        assertEquals(ProfileWorkflowState.Stage.REEL_URLS,ProfileWorkflowState.of(withCount,queue("collected")).stage);
        assertEquals(ProfileWorkflowState.Stage.REEL_DETAILS,ProfileWorkflowState.of(withCount,queue("collected",null,"failed")).stage);
        assertEquals(ProfileWorkflowState.Stage.COMPLETE,ProfileWorkflowState.of(withCount,queue("collected","collected","deleted")).stage);
    }
    @Test public void distinguishesFailuresReviewAndExcludedHistory()throws Exception{
        Profile count=profile("{\"capture_status\":\"complete\",\"reels_count\":2}");
        assertEquals(ProfileWorkflowState.Issue.REEL_FAILED,ProfileWorkflowState.of(count,queue("partial","failed")).issue);
        assertEquals(ProfileWorkflowState.Issue.MANUAL_REVIEW,ProfileWorkflowState.of(count,queue("needs_review",null)).issue);
        Profile excluded=profile("{\"capture_status\":\"complete\",\"excluded_from_collection\":true,\"account_status\":\"deleted\"}");
        assertEquals(ProfileWorkflowState.Stage.EXCLUDED,ProfileWorkflowState.of(excluded,null).stage);
        assertEquals(ProfileWorkflowState.Issue.ACCOUNT_UNAVAILABLE,ProfileWorkflowState.of(excluded,null).issue);
    }
    @Test public void importedCompletionSkipsEvenWithPendingPhoneUrls()throws Exception{
        Profile fromLaptop=profile("{\"desktop_workflow\":{\"profile_complete\":true,\"grid_complete\":true,\"reel_count\":2,\"urls_found\":2,\"collected\":2}}");
        assertEquals(ProfileWorkflowState.Stage.COMPLETE,ProfileWorkflowState.of(fromLaptop,null).stage);
        assertFalse(ProfileWorkflowState.of(fromLaptop,queue("collected",null)).canRunInBatch());
    }
    @Test public void terminalAccountStatusSkipsButAFailedAttemptCanRetry()throws Exception{
        Profile removed=profile("{\"desktop_workflow\":{\"account_status\":\"deleted_or_username_changed\"}}");
        assertFalse(ProfileWorkflowState.of(removed,queue((String)null)).canRunInBatch());
        Profile blocked=profile("{\"capture_status\":\"failed\",\"batch_issue\":\"Instagram login required\"}");
        assertTrue(ProfileWorkflowState.of(blocked,null).canRunInBatch());
    }
    @Test public void resumeMismatchStaysVisibleEvenIfDesktopPreviouslyMarkedProfileComplete()throws Exception{
        Profile saved=profile("{\"capture_status\":\"complete\",\"desktop_workflow\":{\"profile_complete\":true,\"grid_complete\":true,\"reel_count\":2,\"urls_found\":2,\"collected\":2},\"complete_analysis\":{\"status\":\"partial\",\"resume_error\":{\"kind\":\"exit_url_mismatch\"}}}");
        ProfileWorkflowState state=ProfileWorkflowState.of(saved,queue("collected","collected"));
        assertEquals(ProfileWorkflowState.Stage.REEL_DETAILS,state.stage);
        assertEquals(ProfileWorkflowState.Issue.RESUME_FAILED,state.issue);
        assertTrue(state.summary().contains("Resume verification failed"));
    }
    @Test public void unknownCountDoesNotBlockDirectReelWork()throws Exception{
        Profile captured=profile("{\"capture_status\":\"complete\",\"complete_analysis\":{\"status\":\"partial\",\"scan_complete\":false}}");
        assertEquals(ProfileWorkflowState.Stage.REEL_DETAILS,ProfileWorkflowState.of(captured,queue("collected",null)).stage);
        assertEquals(-1,ProfileWorkflowState.of(captured,queue("collected",null)).reelCount);
        assertTrue(ProfileWorkflowState.of(captured,null).canRunInBatch());
    }

    @Test public void aVerifiedTotalWithIncompleteCaptureStillNeedsAnalysis() throws Exception {
        Profile partial = profile("{\"capture_status\":\"complete\",\"reels_count\":2,"
                + "\"complete_analysis\":{\"status\":\"partial\",\"scan_complete\":true,\"total_reels\":2,\"reels_with_errors\":1}}");
        assertTrue(ProfileWorkflowState.of(partial,queue("collected","collected")).canRunInBatch());
        assertTrue(ProfileWorkflowState.of(partial,null).canRunInBatch());
    }

    @Test public void completedDirectAnalysisAndBlockedProfilesAreIneligible() throws Exception {
        Profile complete = profile("{\"complete_analysis\":{\"status\":\"complete\",\"scan_complete\":true,"
                + "\"profile_complete\":true,\"total_reels\":2,\"reels_with_errors\":0}}");
        assertEquals(ProfileWorkflowState.Stage.COMPLETE, ProfileWorkflowState.of(complete,null).stage);
        Profile blocked = profile("{\"desktop_workflow\":{\"run_status\":\"blocked\"}}");
        assertEquals(ProfileWorkflowState.Stage.EXCLUDED, ProfileWorkflowState.of(blocked,null).stage);
    }

    @Test public void oldCompletionWithAPartialVisitedReelCanRetry() throws Exception {
        Profile old = profile("{\"capture_status\":\"complete\",\"complete_analysis\":{\"status\":\"complete\","
                + "\"scan_complete\":true,\"profile_complete\":true,\"total_reels\":1,\"captured_shortcodes\":[\"CODE0\"]}}");
        assertTrue(ProfileWorkflowState.of(old,queue("partial")).canRunInBatch());
        assertFalse(ProfileWorkflowState.of(old,queue("collected","partial")).canRunInBatch());
    }
}
