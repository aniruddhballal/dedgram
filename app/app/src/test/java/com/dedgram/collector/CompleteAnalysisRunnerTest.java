package com.dedgram.collector;

import android.graphics.Rect;
import android.os.Handler;
import android.os.Looper;
import android.view.accessibility.AccessibilityNodeInfo;
import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.LooperMode;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import static org.junit.Assert.*;
import static org.robolectric.Shadows.shadowOf;

@RunWith(RobolectricTestRunner.class) @Config(sdk=28) @LooperMode(LooperMode.Mode.PAUSED)
public class CompleteAnalysisRunnerTest {
    private static AccessibilityNodeInfo node(String id,String text){
        AccessibilityNodeInfo n=AccessibilityNodeInfo.obtain();n.setPackageName(CaptureSession.INSTAGRAM_PACKAGE);
        n.setVisibleToUser(true);n.setBoundsInScreen(new Rect(0,0,1080,2200));n.setText(text);
        if(id!=null)n.setViewIdResourceName("com.instagram.android:id/"+id);return n;
    }
    private static class Host implements CompleteAnalysisRunner.Host {
        final Handler handler=new Handler(Looper.getMainLooper());
        CompleteAnalysisRunner runner;
        String screen="profile",finished;
        AnalysisResumeState resume;
        String[] order;
        String headerOwner="owner",accountOwner="owner";
        int unverifiedUrlAt=-1;
        boolean captureActive;
        java.util.function.Consumer<String> onFinished;
        final List<Integer> urlPositions=new ArrayList<>();
        int profileCaptures,urlChecks,reusedCallbacks;
        final List<Reel> durableCaptures=new ArrayList<>();
        int failCheckpointAfter=Integer.MAX_VALUE;
        int index,count=2,captures,actions;boolean wrongOwner,blocked,noMetadata,empty,failSave,stall,fieldError,acceptAtEnd,failCheckpoint,restoredShare;
        long captureDelay;
        boolean changingCounts,identicalCaptions,growingCollection,rateAfterCapture;
        int stallAfter=Integer.MAX_VALUE;
        int sensitiveConfirmations;
        boolean sensitiveReels,stuckWarning;
        final List<JSONObject> states=new ArrayList<>();
        final List<String> progress=new ArrayList<>();
        public AccessibilityNodeInfo root(){
            AccessibilityNodeInfo root=node(null,"");
            if(screen.equals("profile") || screen.equals("grid")){
                shadowOf(root).addChild(node("action_bar_title",headerOwner));shadowOf(root).addChild(node("row_profile_header",headerOwner+" profile header"));
                shadowOf(root).addChild(node("profile_header_metrics_full_width",""));shadowOf(root).addChild(node("profile_header_actions_top_row",""));
                AccessibilityNodeInfo tab=node("profile_tab_icon_view","");tab.setContentDescription("Reels");tab.setSelected(screen.equals("grid"));tab.setClickable(true);
                shadowOf(tab).setOnPerformActionListener((a,b)->{screen="grid";return true;});shadowOf(root).addChild(tab);
                if(screen.equals("grid")){
                    if(empty)shadowOf(root).addChild(node(null,"No reels yet"));
                    else{
                        AccessibilityNodeInfo tile=node("preview_clip_thumbnail","");tile.setClickable(true);
                        shadowOf(tile).setOnPerformActionListener((a,b)->{screen="viewer";return true;});shadowOf(root).addChild(tile);
                    }
                }
                return root;
            }
            AccessibilityNodeInfo pager=node("clips_viewer_view_pager","");pager.setScrollable(true);
            if(!noMetadata)pager.setCollectionInfo(AccessibilityNodeInfo.CollectionInfo.obtain(count+(growingCollection && captures>0?1:0),1,false));
            if(index<count-1)pager.addAction(AccessibilityNodeInfo.ACTION_SCROLL_FORWARD);
            shadowOf(pager).setOnPerformActionListener((a,b)->{
                if(a!=AccessibilityNodeInfo.ACTION_SCROLL_FORWARD)return false;actions++;
                if(blocked)return false;if(index>=count-1)return acceptAtEnd;index++;return true;
            });
            shadowOf(root).addChild(pager);AccessibilityNodeInfo item=node(null,"");
            if(!noMetadata)item.setCollectionItemInfo(AccessibilityNodeInfo.CollectionItemInfo.obtain(index,1,0,1,false));
            shadowOf(pager).addChild(item);
            if(sensitiveReels && (stuckWarning || sensitiveConfirmations<=index) && index<2){
                shadowOf(item).addChild(node(null,"Sensitive content"));
                shadowOf(item).addChild(node(null,"This video contains content that some people may find upsetting."));
                AccessibilityNodeInfo why=node(null,"See why");
                why.setClickable(true);
                shadowOf(why).setOnPerformActionListener((a,b)->{throw new AssertionError("Clicked See why");});
                shadowOf(item).addChild(why);
                AccessibilityNodeInfo see=node(null,index==0?"See reel":"");
                if(index==1)see.setContentDescription("See reel");
                see.setBoundsInScreen(index==0?new Rect(72,1960,1008,2110):new Rect(568,1258,825,1354));
                see.setClickable(true);
                shadowOf(see).setOnPerformActionListener((a,b)->{
                    assertEquals(AccessibilityNodeInfo.ACTION_CLICK,a);
                    sensitiveConfirmations++;
                    return true;
                });
                shadowOf(item).addChild(see);
                return root;
            }
            shadowOf(item).addChild(node("clips_author_username",wrongOwner&&index>0?"other":accountOwner));
            shadowOf(item).addChild(node("clips_caption","Original caption "+(identicalCaptions?0:index)));
            if(changingCounts){shadowOf(item).addChild(node(null,"Like"));shadowOf(item).addChild(node(null,Integer.toString(10+captures)));}
            for(String control:new String[]{"Repost","Share","Save"})shadowOf(item).addChild(node(null,control));
            if(restoredShare){
                AccessibilityNodeInfo dismiss=node("background_dimmer","");dismiss.setContentDescription("Dismiss");dismiss.setClickable(true);
                shadowOf(dismiss).setOnPerformActionListener((a,b)->{restoredShare=false;return true;});shadowOf(root).addChild(dismiss);
            }
            if(rateAfterCapture && captures>0)shadowOf(root).addChild(node(null,"Try again later"));
            return root;
        }
        public void profile(){
            profileCaptures++;
            ProfileCaptureRecord profile=new ProfileCaptureRecord(accountOwner);for(String field:ProfileCaptureRecord.FIELDS)profile.absent(field,"Not shown");
            runner.profileFinished(profile,true);
        }
        public void reel(){
            String code=order==null?"CODE"+index:order[index];
            String url="https://www.instagram.com/reel/"+code+"/";
            urlChecks++;urlPositions.add(index);captureActive=true;
            if(index==unverifiedUrlAt && runner.resumeBoundaryFailed("Copy link unavailable"))return;
            if(resume!=null && runner.reuseSavedReel(url,accountOwner))return;
            captures++;if(stall || captures>stallAfter)return;
            Reel r=AnalysisResumeStateTest.reel(code);r.account=accountOwner;
            if(fieldError)r.captionError="Unreadable caption";
            Runnable complete=()->{
                captureActive=false;
                if(!failSave)durableCaptures.add(r);
                runner.reelFinished(r,!failSave);
            };
            if(captureDelay>0)handler.postDelayed(complete,captureDelay);else complete.run();
        }
        public void reused(){reusedCallbacks++;captureActive=false;}
        public boolean checkpoint(String username,JSONObject state){try{states.add(new JSONObject(state.toString()));return !failCheckpoint && states.size()<=failCheckpointAfter;}catch(Exception e){throw new RuntimeException(e);}}
        public void progress(String text){progress.add(text);}
        public void finished(String text,boolean complete){finished=text;if(onFinished!=null)onFinished.accept(text);}
        void start(){runner=new CompleteAnalysisRunner(handler,this);runner.start(resume);}
        JSONObject last(){return states.get(states.size()-1);}
        void idle(int seconds){shadowOf(Looper.getMainLooper()).idleFor(Duration.ofSeconds(seconds));}
    }
    private static AnalysisResumeState resumeWith(int count) {
        List<Reel> records=new ArrayList<>();
        for(int i=0;i<count;i++)records.add(AnalysisResumeStateTest.reel("CODE"+i));
        return new AnalysisResumeState("owner",AnalysisResumeStateTest.profile(),records);
    }
    @Test public void confirmsBothSensitiveLayoutsAndContinuesToTheNextReel()throws Exception{
        Host host=new Host();host.count=3;host.sensitiveReels=true;host.start();host.idle(30);
        assertEquals(2,host.sensitiveConfirmations);
        assertEquals(java.util.Arrays.asList(0,1,2),host.urlPositions);
        assertEquals(3,host.durableCaptures.size());
        assertEquals("complete",host.last().getString("status"));
    }
    @Test public void persistentSensitiveWarningIsNotClickedAgainOrCaptured(){
        Host host=new Host();host.sensitiveReels=true;host.stuckWarning=true;host.start();host.idle(30);
        assertEquals(1,host.sensitiveConfirmations);
        assertEquals(0,host.captures);
        assertEquals(0,host.actions);
        assertTrue(host.finished.contains("Sensitive-content reel did not open"));
    }
    @Test public void hundredSavedOfOneHundredTwentyOnlyCapturesTwentyAndReusesProfile()throws Exception{
        Host host=new Host();host.count=120;host.resume=resumeWith(100);host.start();host.idle(600);
        assertEquals(0,host.profileCaptures);assertEquals(22,host.urlChecks);
        assertEquals(2,host.reusedCallbacks);assertEquals(20,host.captures);assertEquals(20,host.durableCaptures.size());
        assertEquals("complete",host.last().getString("status"));
        assertEquals(120,host.last().getInt("total_reels"));assertEquals(120,host.last().getInt("saved_count"));
        assertEquals(100,host.last().getInt("reused_count"));assertEquals(20,host.last().getInt("fresh_capture_count"));
        for(int i=0;i<host.states.size()-1;i++)assertTrue(host.states.get(i).isNull("total_reels"));
    }
    @Test public void newPinnedAndReorderedReelsAreCheckedByUrlInsteadOfOldPositions()throws Exception{
        Host host=new Host();host.count=4;host.order=new String[]{"NEW_PINNED","CODE1","CODE0","NEW_LAST"};
        host.resume=resumeWith(2);host.start();host.idle(30);
        assertEquals(2,host.captures);assertEquals(2,host.reusedCallbacks);
        assertEquals("NEW_PINNED",host.durableCaptures.get(0).shortcode);
        assertEquals("NEW_LAST",host.durableCaptures.get(1).shortcode);
        assertEquals(4,host.last().getInt("total_reels"));
    }
    @Test public void interruptedRunCanResumeAgainUsingOnlyDurablySavedRecords()throws Exception{
        Host first=new Host();first.count=10;first.stallAfter=7;first.start();first.idle(30);
        first.runner.cancel("Session expired during eighth reel");
        assertEquals(7,first.durableCaptures.size());
        Host second=new Host();second.count=10;
        second.resume=new AnalysisResumeState("owner",AnalysisResumeStateTest.profile(),first.durableCaptures);
        second.start();second.idle(60);
        assertEquals(2,second.reusedCallbacks);assertEquals(3,second.captures);
        assertEquals(10,second.last().getInt("total_reels"));
    }
    @Test public void partialSavedReelsAndFailedProfilesAreCapturedAgain()throws Exception{
        Reel failed=AnalysisResumeStateTest.reel("CODE1");failed.captionError="Truncated";
        Profile profile=AnalysisResumeStateTest.profile();profile.details.put("capture_status","failed");
        Host host=new Host();host.resume=new AnalysisResumeState("owner",profile,
                java.util.Arrays.asList(AnalysisResumeStateTest.reel("CODE0"),failed));
        host.start();host.idle(30);
        assertEquals(1,host.profileCaptures);assertEquals(1,host.reusedCallbacks);assertEquals(1,host.captures);
        assertEquals("complete",host.last().getString("status"));
    }
    @Test public void savedHistoryCannotEstablishTotalWithoutCurrentEndEvidence()throws Exception{
        Host host=new Host();host.noMetadata=true;host.count=1;host.resume=resumeWith(100);
        host.start();host.idle(30);
        assertEquals(0,host.captures);assertEquals(1,host.reusedCallbacks);
        assertEquals(100,host.last().getInt("saved_count"));assertTrue(host.last().isNull("total_reels"));
        assertEquals("partial",host.last().getString("status"));
    }
    @Test public void checkpointFailureAfterReuseStopsBeforePagingOrWritingOldCapture()throws Exception{
        Host host=new Host();host.resume=resumeWith(2);host.failCheckpointAfter=1;
        host.start();host.idle(30);
        assertEquals(1,host.reusedCallbacks);assertEquals(0,host.captures);assertEquals(0,host.actions);
        assertFalse(host.runner.isRunning());
    }
    @Test public void stoppingResumeKeepsSavedCountAndRejectsLateReusedCallbacks()throws Exception{
        Host host=new Host();host.count=120;host.resume=resumeWith(100);host.blocked=true;
        host.start();host.idle(3);host.runner.cancel("User stopped while checking saved reels");
        int writes=host.states.size();
        assertFalse(host.runner.reuseSavedReel(AnalysisResumeStateTest.reel("CODE0").url,"owner"));
        host.idle(120);assertEquals(writes,host.states.size());assertEquals(100,host.last().getInt("saved_count"));
        assertTrue(host.last().isNull("total_reels"));
    }
    @Test public void cachedProfileCannotBeReusedOnAnotherAccountHeader(){
        Host host=new Host();host.headerOwner="different";host.resume=resumeWith(2);
        host.start();host.idle(30);
        assertEquals(0,host.profileCaptures);assertEquals(0,host.captures);assertEquals(0,host.actions);
        assertFalse(host.runner.isRunning());assertTrue(host.finished.contains("does not match"));
    }
    @Test public void reusingReelsDoesNotRewriteOriginalCaptureOrObservationTimes()throws Exception{
        Reel saved=AnalysisResumeStateTest.reel("CODE0");
        String before=saved.toJson().toString();
        Host host=new Host();host.count=1;
        host.resume=new AnalysisResumeState("owner",AnalysisResumeStateTest.profile(),java.util.Arrays.asList(saved));
        host.start();host.idle(30);
        assertEquals(1,host.reusedCallbacks);assertTrue(host.durableCaptures.isEmpty());
        assertEquals(before,saved.toJson().toString());
    }
    @Test public void removedSavedReelsDoNotInflateVerifiedCurrentTotal()throws Exception{
        Host host=new Host();host.count=1;host.resume=resumeWith(2);host.start();host.idle(30);
        assertTrue(host.last().isNull("total_reels"));assertEquals(2,host.last().getInt("saved_count"));
        assertEquals("exit_missing",host.last().getJSONObject("resume_error").getString("kind"));
        assertEquals(1,host.last().getInt("captured_count"));assertEquals("partial",host.last().getString("status"));
    }
    @Test public void newTopReelThenTenSavedCopiesOnlyEntryAndExitBeforeCapturingTwelfth()throws Exception{
        Host host=new Host();host.count=12;host.order=new String[12];host.order[0]="NEW_TOP";
        for(int i=0;i<10;i++)host.order[i+1]="CODE"+i;
        host.order[11]="NEW_TWELFTH";host.resume=resumeWith(10);host.start();host.idle(60);
        assertEquals(java.util.Arrays.asList(0,1,10,11),host.urlPositions);
        assertEquals(2,host.captures);assertEquals(10,host.last().getInt("reused_count"));
        assertEquals(8,host.last().getJSONArray("boundary_skipped_positions").length());
        assertEquals(4,host.last().getJSONArray("url_verified_positions").length());
        assertEquals("entry_exit_resume",host.last().getString("coverage_verification"));
        assertEquals(12,host.last().getInt("total_reels"));
    }
    @Test public void entryCanMatchInMiddleOfSavedOrderAndSkipsOnlyRemainingSuffix()throws Exception{
        Host host=new Host();host.count=7;host.order=new String[]{"CODE4","CODE5","CODE6","CODE7","CODE8","CODE9","NEW"};
        host.resume=resumeWith(10);host.start();host.idle(40);
        assertEquals(java.util.Arrays.asList(0,5,6),host.urlPositions);
        assertEquals(6,host.last().getInt("reused_count"));assertEquals(1,host.captures);
    }
    @Test public void exitMismatchStopsProfileWithoutCapturingUnexpectedReelOrAcceptingSkippedCoverage()throws Exception{
        Host host=new Host();host.count=12;host.order=new String[12];host.order[0]="NEW_TOP";
        for(int i=0;i<10;i++)host.order[i+1]="CODE"+i;
        host.order[10]="WRONG_EXIT";host.order[11]="AFTER_FAILURE";
        host.resume=resumeWith(10);host.start();host.idle(60);
        assertEquals(java.util.Arrays.asList(0,1,10),host.urlPositions);
        assertEquals(1,host.captures);assertEquals(10,host.index);assertFalse(host.captureActive);
        assertFalse(host.runner.isRunning());assertTrue(host.last().isNull("total_reels"));
        assertEquals(0,host.last().getJSONArray("boundary_skipped_positions").length());
        assertEquals(2,host.last().getInt("captured_count"));
        JSONObject error=host.last().getJSONObject("resume_error");
        assertEquals("exit_url_mismatch",error.getString("kind"));
        assertTrue(error.getString("expected_exit_url").contains("CODE9"));
        assertTrue(error.getString("observed_exit_url").contains("WRONG_EXIT"));
    }
    @Test public void unreadableExitStopsWithoutFallingBackToFullCapture()throws Exception{
        Host host=new Host();host.count=4;host.resume=resumeWith(3);host.unverifiedUrlAt=2;
        host.start();host.idle(30);
        assertEquals(java.util.Arrays.asList(0,2),host.urlPositions);assertEquals(0,host.captures);
        assertEquals("exit_url_unverified",host.last().getJSONObject("resume_error").getString("kind"));
        assertFalse(host.captureActive);assertEquals(1,host.last().getInt("reused_count"));
    }
    @Test public void growingLoadedInventoryDoesNotPreventAdvancingSameReel()throws Exception{
        Host host=new Host();host.changingCounts=true;host.growingCollection=true;host.start();host.idle(40);
        assertEquals(2,host.captures);assertTrue(host.actions>0);
        assertTrue(host.last().isNull("total_reels"));
    }
    @Test public void rateLimitAfterSavingStopsBeforeAnotherScroll()throws Exception{
        Host host=new Host();host.rateAfterCapture=true;host.start();host.idle(20);
        assertEquals(1,host.captures);assertEquals(0,host.actions);
        assertTrue(host.finished.contains("rate_limited"));assertFalse(host.runner.isRunning());
    }
    @Test public void newAndPartialReelsAreCapturedBetweenVerifiedCompleteBlocks()throws Exception{
        List<Reel> records=new ArrayList<>();
        for(int i=0;i<7;i++)records.add(AnalysisResumeStateTest.reel("CODE"+i));
        records.get(3).captionError="Incomplete";
        Host host=new Host();host.count=9;host.order=new String[]{"NEW_TOP","CODE0","CODE1","CODE2","CODE3","CODE4","CODE5","CODE6","NEW_END"};
        host.resume=new AnalysisResumeState("owner",AnalysisResumeStateTest.profile(),records);
        host.start();host.idle(60);
        assertEquals(java.util.Arrays.asList(0,1,3,4,5,7,8),host.urlPositions);
        assertEquals(3,host.captures);assertEquals(6,host.last().getInt("reused_count"));
        assertEquals(9,host.last().getInt("total_reels"));assertEquals("complete",host.last().getString("status"));
        Host fresh=new Host();fresh.start();fresh.idle(30);
        assertEquals(1,fresh.profileCaptures);assertEquals(2,fresh.captures);assertEquals("complete",fresh.last().getString("status"));
    }
    @Test public void partialSavedCaptureSplitsBlocksAndIsRetriedInFull()throws Exception{
        List<Reel> records=new ArrayList<>();
        for(int i=0;i<7;i++)records.add(AnalysisResumeStateTest.reel("CODE"+i));
        records.get(3).captionError="Truncated";
        Host host=new Host();host.count=7;host.resume=new AnalysisResumeState("owner",AnalysisResumeStateTest.profile(),records);
        host.start();host.idle(40);
        assertEquals(java.util.Arrays.asList(0,2,3,4,6),host.urlPositions);
        assertEquals(1,host.captures);assertEquals(6,host.last().getInt("reused_count"));
        assertEquals("complete",host.last().getString("status"));
    }
    @Test public void stoppingMidSkipDoesNotCommitIntermediatePositions()throws Exception{
        Host host=new Host();host.count=101;host.resume=resumeWith(100);host.start();host.idle(5);
        assertTrue(host.index>0);host.runner.cancel("User stopped during skip");int writes=host.states.size();
        host.idle(120);assertEquals(writes,host.states.size());
        assertEquals(1,host.last().getInt("captured_count"));
        assertEquals(0,host.last().getJSONArray("boundary_skipped_positions").length());
        assertEquals(0,host.last().getJSONArray("resume_blocks").length());assertTrue(host.last().isNull("total_reels"));
    }
    @Test public void exitCheckpointFailurePreventsPagingPastTheSavedBlock()throws Exception{
        Host host=new Host();host.count=4;host.resume=resumeWith(3);host.failCheckpointAfter=2;
        host.start();host.idle(30);
        assertEquals(java.util.Arrays.asList(0,2),host.urlPositions);assertEquals(2,host.index);
        assertFalse(host.runner.isRunning());assertTrue(host.finished.contains("checkpoint"));
    }
    @Test public void twoSavedReelsCheckBothAndSingleSavedReelChecksOnce()throws Exception{
        for(int count=1;count<=2;count++){
            Host host=new Host();host.count=count;host.resume=resumeWith(count);host.start();host.idle(30);
            assertEquals(count,host.urlChecks);assertEquals(0,host.captures);
            assertEquals(count,host.last().getInt("total_reels"));
        }
    }
    @Test public void identicalCaptionsStillSkipUsingCollectionPositionsAndVerifyExit()throws Exception{
        Host host=new Host();host.count=10;host.identicalCaptions=true;host.resume=resumeWith(10);
        host.start();host.idle(40);assertEquals(java.util.Arrays.asList(0,9),host.urlPositions);
        assertEquals(10,host.last().getInt("total_reels"));
    }
    @Test public void lastSavedEntryCanFinishWithoutRequiringRemovedEarlierReels()throws Exception{
        Host host=new Host();host.count=1;host.order=new String[]{"CODE1"};host.resume=resumeWith(2);
        host.start();host.idle(20);assertEquals(1,host.last().getInt("total_reels"));
        assertEquals(2,host.last().getInt("saved_count"));
    }
    @Test public void resumeMismatchActuallyAdvancesToNextAccountInBatch()throws Exception{
        android.content.Context context=org.robolectric.RuntimeEnvironment.getApplication();
        java.io.File catalog=java.io.File.createTempFile("batch-profiles", ".json", context.getCacheDir());
        java.nio.file.Files.write(catalog.toPath(),"{\"profiles\":[{\"username\":\"owner\",\"normalized_username\":\"owner\",\"first_seen_at\":\"1\"},{\"username\":\"next\",\"normalized_username\":\"next\",\"first_seen_at\":\"1\"}]}".getBytes(java.nio.charset.StandardCharsets.UTF_8));
        android.content.ContentProvider provider=new android.content.ContentProvider(){
            public boolean onCreate(){return true;}
            public android.database.Cursor query(android.net.Uri uri,String[] projection,String selection,String[] args,String order){
                android.database.MatrixCursor cursor=new android.database.MatrixCursor(new String[]{"_id"});cursor.addRow(new Object[]{1L});return cursor;
            }
            public android.os.ParcelFileDescriptor openFile(android.net.Uri uri,String mode)throws java.io.FileNotFoundException{
                return android.os.ParcelFileDescriptor.open(catalog,android.os.ParcelFileDescriptor.MODE_READ_ONLY);
            }
            public String getType(android.net.Uri uri){return "application/json";}
            public android.net.Uri insert(android.net.Uri uri,android.content.ContentValues values){return null;}
            public int delete(android.net.Uri uri,String where,String[] args){return 0;}
            public int update(android.net.Uri uri,android.content.ContentValues values,String where,String[] args){return 0;}
        };
        android.content.pm.ProviderInfo info=new android.content.pm.ProviderInfo();info.authority="media";provider.attachInfo(context,info);
        org.robolectric.shadows.ShadowContentResolver.registerProviderInternal("media",provider);
        final DirectAnalysisBatchRunner[] batch=new DirectAnalysisBatchRunner[1];final Host[] active=new Host[1];
        List<String> opened=new ArrayList<>();List<Host> runs=new ArrayList<>();final int[] serviceStops={0};
        DirectAnalysisBatchRunner.Host host=new DirectAnalysisBatchRunner.Host(){
            public AccessibilityNodeInfo root(){return active[0]==null?null:active[0].root();}
            public void open(String username){
                opened.add(username);Host next=new Host();next.accountOwner=username;next.headerOwner=username;
                if(username.equals("owner")){next.resume=resumeWith(3);next.count=3;next.order=new String[]{"CODE0","CODE1","WRONG_EXIT"};}
                active[0]=next;runs.add(next);
            }
            public void analyze(){
                active[0].onFinished=message->{assertFalse(active[0].captureActive);batch[0].finished(message,false,false);};
                active[0].start();
            }
            public void progress(String message){}
            public void stopSession(){serviceStops[0]++;}
        };
        DirectAnalysisBatchRunner.arm(context,java.util.Arrays.asList("owner","next"));
        batch[0]=DirectAnalysisBatchRunner.consume(context,host);batch[0].start();
        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofSeconds(60));
        assertEquals(java.util.Arrays.asList("owner","next"),opened);
        assertEquals("exit_url_mismatch",runs.get(0).last().getJSONObject("resume_error").getString("kind"));
        assertEquals(0,runs.get(0).captures);assertEquals(2,runs.get(1).captures);
        assertEquals("complete",runs.get(1).last().getString("status"));assertEquals(0,serviceStops[0]);
        assertFalse(batch[0].isRunning());
    }
    @Test public void oneStartCapturesProfileAndEveryReelAndVerifiesEnd()throws Exception{
        Host host=new Host();host.start();host.idle(30);
        assertEquals(2,host.captures);assertFalse(host.runner.isRunning());
        assertEquals("complete",host.last().getString("status"));assertEquals(2,host.last().getInt("total_reels"));
        for(int i=0;i<host.states.size()-1;i++)assertTrue(host.states.get(i).isNull("total_reels"));
        assertTrue(host.progress.stream().anyMatch(text->text.contains("2 captured · 2 covered")));
    }
    @Test public void failedScrollBeforeLastIsPartialNotACompletedCount()throws Exception{
        Host host=new Host();host.blocked=true;host.start();host.idle(30);
        assertEquals(1,host.captures);assertEquals("partial",host.last().getString("status"));assertTrue(host.last().isNull("total_reels"));
    }
    @Test public void liveCountsCanChangeDuringCaptureAtTheSameVerifiedPosition()throws Exception{
        Host host=new Host();host.changingCounts=true;host.start();host.idle(30);
        assertEquals(2,host.captures);assertEquals("complete",host.last().getString("status"));
    }
    @Test public void identicalCaptionsAdvanceOnlyWithChangedCollectionPosition()throws Exception{
        Host host=new Host();host.identicalCaptions=true;host.start();host.idle(30);
        assertEquals(2,host.captures);assertEquals("complete",host.last().getString("status"));
    }
    @Test public void missingCollectionEvidenceCannotProduceAFinalTotal()throws Exception{
        Host host=new Host();host.noMetadata=true;host.count=1;host.start();host.idle(30);
        assertEquals(1,host.captures);assertTrue(host.last().isNull("total_reels"));assertEquals("partial",host.last().getString("status"));
    }
    @Test public void reelAuthorLabelDoesNotOverrideTheSelectedAnalysisProfile()throws Exception{
        Host host=new Host();host.wrongOwner=true;host.start();host.idle(30);
        assertEquals(2,host.captures);assertEquals("complete",host.last().getString("status"));
        assertEquals("owner",host.durableCaptures.get(1).account);
    }
    @Test public void stopCancelsPendingCallbacksAndLateResultsAreIgnored()throws Exception{
        Host host=new Host();host.stall=true;host.start();host.idle(5);assertTrue(host.runner.isCapturing());
        host.runner.cancel("User stopped");int writes=host.states.size();host.runner.reelFinished(new Reel(),true);host.idle(120);
        assertEquals(writes,host.states.size());assertTrue(host.last().isNull("total_reels"));assertFalse(host.runner.isRunning());
    }
    @Test public void failedDurableSaveStopsBeforeAdvancing()throws Exception{
        Host host=new Host();host.failSave=true;host.start();host.idle(30);
        assertEquals(0,host.actions);assertEquals(0,host.last().getInt("captured_count"));assertTrue(host.last().isNull("total_reels"));
    }
    @Test public void explicitEmptyGridIsVerifiedAsZero()throws Exception{
        Host host=new Host();host.empty=true;host.start();host.idle(10);
        assertEquals(0,host.captures);assertEquals(0,host.last().getInt("total_reels"));assertEquals("complete",host.last().getString("status"));
    }
    @Test public void previousReelTimeoutCannotAbortALaterReel()throws Exception{
        Host host=new Host();host.captureDelay=75_000L;host.start();host.idle(175);
        assertEquals(2,host.captures);assertEquals("complete",host.last().getString("status"));
    }
    @Test public void terminalMetadataWinsOverFalselyAcceptedForwardAction()throws Exception{
        Host host=new Host();host.acceptAtEnd=true;host.start();host.idle(30);
        assertEquals("complete",host.last().getString("status"));assertEquals(1,host.actions);
    }
    @Test public void verifiedInventoryWithFieldErrorsKeepsTotalButIsNotCompleteAnalysis()throws Exception{
        Host host=new Host();host.fieldError=true;host.start();host.idle(30);
        assertEquals(2,host.last().getInt("total_reels"));assertTrue(host.last().getBoolean("scan_complete"));
        assertEquals("partial",host.last().getString("status"));assertEquals(2,host.last().getInt("reels_with_errors"));
    }
    @Test public void checkpointFailureStopsBeforeCapturingAnything()throws Exception{
        Host host=new Host();host.failCheckpoint=true;host.start();host.idle(30);
        assertEquals(0,host.captures);assertEquals(0,host.actions);assertFalse(host.runner.isRunning());
    }
    @Test public void stoppingDuringReelEightPersistsSevenAndNoConfirmedTotal()throws Exception{
        Host host=new Host();host.count=10;host.stallAfter=7;host.start();host.idle(30);
        assertEquals(8,host.captures);assertTrue(host.runner.isCapturing());host.runner.cancel("User stopped during reel 8");
        assertEquals(7,host.last().getInt("captured_count"));assertEquals(7,host.last().getJSONArray("captured_shortcodes").length());
        assertTrue(host.last().isNull("total_reels"));assertFalse(host.last().getBoolean("scan_complete"));
    }
    @Test public void restoredShareSheetFromAnInterruptedRunIsDismissedAutomatically()throws Exception{
        Host host=new Host();host.restoredShare=true;host.start();host.idle(30);
        assertEquals(2,host.captures);assertEquals("complete",host.last().getString("status"));assertFalse(host.restoredShare);
    }
}
