package com.dedgram.collector;

import android.os.Handler;
import android.view.accessibility.AccessibilityNodeInfo;
import java.util.List;
import java.util.ArrayList;
import org.json.JSONObject;

/** Composes existing captures; only verified terminal collection positions establish a total. */
public final class CompleteAnalysisRunner {
    public interface Host {
        AccessibilityNodeInfo root();void profile();void reel();
        boolean checkpoint(String username,org.json.JSONObject state);
        void progress(String text);void finished(String message,boolean complete);
        default boolean back(){return false;}
        default void reused(){}
    }
    private final Handler handler;private final Host host;
    private CompleteAnalysisRun run;
    private AnalysisResumeState resume;
    private List<Reel> skipBlock;
    private int skipEntryPosition, skipExitPosition;
    private boolean running,capturing;
    private String phase="",stable="",lastSignature="",lastContentIdentity="";
    private int attempts,logicalPosition,activePosition=-1,lastCount=-1,eventCount=-1,eventIndex=-1,terminalChecks,duplicates,captureGeneration,rewinds,recoveredPanels;
    private int sensitiveConfirmationPosition=-1;
    private long lastTerminalAt;
    public CompleteAnalysisRunner(Handler handler,Host host){this.handler=handler;this.host=host;}
    public boolean isRunning(){return running;}
    public boolean isCapturing(){return running&&capturing;}
    public String analyzedUsername(){return run==null?(resume==null?"":resume.username):run.username;}
    public boolean awaitingProfile(){return running&&phase.equals("profile");}
    public void start(){start(null);}
    void start(AnalysisResumeState resume){
        if(running)return;
        this.resume=resume;running=true;phase="profile";sensitiveConfirmationPosition=-1;
        if(resume!=null && resume.hasCompleteProfile()){
            AccessibilityNodeInfo root=host.root();
            boolean verified=root!=null && ProfileAccessibilityExtractor.snapshot(root).isHeader(resume.username);
            if(root!=null)root.recycle();
            if(!verified){stop("Saved profile does not match the visible account header.");return;}
            run=new CompleteAnalysisRun(resume.username,true);
            run.savedCodes.addAll(resume.savedCodes);
            host.progress("@"+resume.username+" · Reusing saved profile; "+resume.savedCodes.size()+" saved reels to check");
            openGrid();return;
        }
        host.progress("Capturing profile");host.profile();
    }
    public void cancel(String reason){if(running)stop(reason);}
    public void observeScroll(int count,int from,int to){
        if(!running || capturing || phase.equals("profile") || phase.equals("grid"))return;
        if(count>0 && from>=0 && from<count && to>=from && to<count){eventCount=count;eventIndex=from;}
    }
    private void later(Runnable action){handler.postDelayed(()->{if(running)action.run();},650L);}
    private void reset(){attempts=0;stable="";}
    public void profileFinished(ProfileCaptureRecord profile,boolean saved){
        if(!awaitingProfile())return;
        if(profile==null || !saved){stop("Profile capture could not be saved.");return;}
        if(resume!=null && !resume.username.equals(profile.username)){stop("Captured profile does not match the selected account.");return;}
        run=new CompleteAnalysisRun(profile.username,!profile.hasFailures());
        if(resume!=null)run.savedCodes.addAll(resume.savedCodes);
        if(!profile.json.isNull("navigation_error")){stop("Profile navigation failed; reels were not opened.");return;}
        openGrid();
    }
    private void openGrid(){
        phase="grid";run.phase="reel_grid";if(!checkpoint())return;
        AccessibilityNodeInfo root=host.root();
        boolean opened=root!=null && ProfileAccessibilityExtractor.snapshot(root).isHeader(run.username) && CompleteAnalysisExtractor.openReels(root);
        if(root!=null)root.recycle();
        if(!opened){stop("Could not open this profile's Reels tab.");return;}
        progress("Opening first reel");reset();later(this::grid);
    }
    private void grid(){
        AccessibilityNodeInfo root=host.root();
        if(root==null){retry(this::grid,"Reel grid did not load.");return;}
        if(!CompleteAnalysisExtractor.selectedReels(root)){root.recycle();retry(this::grid,"Profile Reels tab could not be verified.");return;}
        if(CompleteAnalysisExtractor.loading(root)){root.recycle();retry(this::grid,"Profile Reels grid is still loading.");return;}
        int rewind=CompleteAnalysisExtractor.rewindGrid(root);
        if(rewind!=0){
            root.recycle();
            if(rewind<0 || ++rewinds>100){stop("Could not return the profile's reel grid to its first row.");return;}
            later(this::grid);return;
        }
        if(CompleteAnalysisExtractor.emptyGrid(root)){
            root.recycle();if(++terminalChecks<2){later(this::grid);return;}finishScan(0,"Explicit empty Reels grid verified twice.");return;
        }
        boolean opened=CompleteAnalysisExtractor.openFirst(root);root.recycle();
        if(!opened){retry(this::grid,"No first reel or explicit empty-grid message was exposed.");return;}
        phase="viewer";logicalPosition=0;eventCount=-1;eventIndex=-1;reset();later(this::viewer);
    }
    private void retry(Runnable action,String error){if(++attempts<12)later(action);else stop(error);}
    private void viewer(){
        AccessibilityNodeInfo root=host.root();
        if(root==null){retry(this::viewer,"Reel viewer did not become readable.");return;}
        CompleteAnalysisExtractor.Viewer view=CompleteAnalysisExtractor.viewer(root,analyzedUsername());
        android.util.Log.i("dedgramAnalysis","viewer owner="+view.owner+" index="+view.index+" count="+view.count+" event="+eventIndex+"/"+eventCount+" forward="+view.forward+" loading="+view.loading);
        if("needs_review".equals(view.issue)){
            ReelAccessibilityExtractor.Snapshot warning=ReelAccessibilityExtractor.snapshot(root);
            if(warning.isDismissibleSensitiveWarning()){
                if(sensitiveConfirmationPosition!=logicalPosition && warning.continueSensitiveReel()){
                    sensitiveConfirmationPosition=logicalPosition;
                    reset();
                    progress("Opening sensitive-content reel "+(logicalPosition+1));
                }
                root.recycle();
                retry(this::viewer,"Sensitive-content reel did not open; Instagram requires attention.");
                return;
            }
        }
        if(view.issue!=null){root.recycle();stop("Instagram requires attention: "+view.issue);return;}
        if(phase.equals("viewer") && run.username.equals(view.owner) && view.count>0 && view.index>=0){
            ReelAccessibilityExtractor.Snapshot restored=ReelAccessibilityExtractor.snapshot(root);
            boolean share=ReelLink.hasShareSheet(root);
            boolean panel=restored.hasLikesAndPlaysSheet() || (restored.hasCaptionSheet() && !restored.datePosted().isEmpty() && !restored.caption().isEmpty());
            if(share || panel){
                boolean closed=share?ReelLink.dismiss(root):ReelAccessibilityExtractor.dismissSheet(root);
                if(!closed && panel)closed=host.back();root.recycle();
                if(!closed || ++recoveredPanels>3){stop("Could not dismiss a restored reel panel from an earlier interrupted capture.");return;}
                stable="";later(this::viewer);return;
            }
        }
        if(ReelLink.isAd(root)){root.recycle();stop("An ad interrupted the profile's reel list; total remains unverified.");return;}
        if(!view.viewer || view.loading){root.recycle();retry(this::viewer,"A normal reel did not finish loading.");return;}
        if(!run.username.equals(view.owner)){root.recycle();stop("Viewer left @"+run.username+"; no other account was captured. Total remains unverified.");return;}
        int observedPosition=view.index>=0?view.index:eventIndex;
        boolean passingSavedReel=skipBlock!=null && logicalPosition<skipExitPosition;
        boolean positionConfirmsStep=passingSavedReel && observedPosition==logicalPosition;
        if(!positionConfirmsStep && (view.signature.isEmpty() || !view.signature.equals(stable))){stable=view.signature;root.recycle();retry(this::viewer,"Reel observations did not stabilize.");return;}
        if(phase.equals("next") && view.signature.equals(lastSignature)
                && !(view.count>0 && view.index==logicalPosition && view.index!=activePosition)){
            root.recycle();retry(this::viewer,"Viewer did not advance; total remains unverified.");return;
        }
        activePosition=view.index>=0?view.index:eventIndex>=0?eventIndex:logicalPosition;
        lastCount=view.count>0?view.count:eventCount;
        if(activePosition!=logicalPosition){
            root.recycle();
            if(skipBlock!=null)failResume("skip_position_mismatch",null,"Viewer position changed during saved-reel skipping.");
            else stop("Viewer position skipped or repeated; total remains unverified.");
            return;
        }
        lastSignature=view.signature;lastContentIdentity=view.contentIdentity;root.recycle();
        if(passingSavedReel){
            run.phase="resume_skipping";
            progress("Skipping "+(logicalPosition-skipEntryPosition+1)+" / "+skipBlock.size()+" saved · exit #"+(skipExitPosition+1));
            reset();advance();return;
        }
        capturing=true;phase="capture";run.phase="reel_capture";
        int generation=++captureGeneration;progress((resume!=null && !resume.savedCodes.isEmpty()?"Checking saved URL for reel ":"Capturing reel ")+(logicalPosition+1));host.reel();
        handler.postDelayed(()->{if(running && capturing && generation==captureGeneration)stop("Reel capture timed out; partial progress is saved.");},90_000L);
    }
    /** Called only after Share/Copy link has verified return to the same live reel. */
    public boolean reuseSavedReel(String verifiedUrl,String owner){
        if(!isCapturing() || resume==null)return false;
        if(skipBlock!=null){
            host.reused(); // Clear the service's capture flag even when this boundary fails.
            String expected=skipBlock.get(skipBlock.size()-1).url;
            if(activePosition!=skipExitPosition || !run.username.equals(ProfileStore.normalizeUsername(owner)) || !expected.equals(verifiedUrl)){
                failResume("exit_url_mismatch",verifiedUrl,"Resume exit URL mismatch. Expected "+expected+" but found "+verifiedUrl+". Profile stopped; continuing the batch.");
                return true;
            }
            // Do not count intermediate reels until the exit has matched. Their saved payloads
            // are never rewritten, and inferred coverage is separate from live URL verification.
            try {
                for(int i=1;i<skipBlock.size()-1;i++){
                    if(!run.acceptBoundary(skipBlock.get(i),skipEntryPosition+i)){
                        failResume("repeated_saved_reel",verifiedUrl,"Saved block overlaps reels already visited in this run.");return true;
                    }
                    run.reusedCount++;
                }
                JSONObject block=new JSONObject(run.pendingResume.toString());
                ProfileCaptureRecord.put(block,"verified_exit_url",verifiedUrl);
                ProfileCaptureRecord.put(block,"verified_at_epoch_ms",System.currentTimeMillis());
                run.resumeBlocks.put(block);
            }catch(Exception failure){failResume("saved_block_invalid",verifiedUrl,failure.getMessage());return true;}
            Reel exit=skipBlock.get(skipBlock.size()-1);
            skipBlock=null;run.pendingResume=null;
            reelFinished(exit,true,true);return true;
        }
        Reel saved=resume.reusable(verifiedUrl,owner);
        if(saved==null)return false;
        List<Reel> block=new ArrayList<>();
        for(Reel candidate:resume.blockFrom(verifiedUrl,owner)){
            if(run.codes.contains(candidate.shortcode))break;
            block.add(candidate);
        }
        if(block.size()>1){
            skipBlock=block;skipEntryPosition=activePosition;skipExitPosition=activePosition+block.size()-1;
            run.pendingResume=new JSONObject();
            ProfileCaptureRecord.put(run.pendingResume,"entry_url",verifiedUrl);
            ProfileCaptureRecord.put(run.pendingResume,"expected_exit_url",block.get(block.size()-1).url);
            ProfileCaptureRecord.put(run.pendingResume,"entry_position",skipEntryPosition);
            ProfileCaptureRecord.put(run.pendingResume,"exit_position",skipExitPosition);
            ProfileCaptureRecord.put(run.pendingResume,"saved_block_size",block.size());
        }
        host.reused();
        reelFinished(saved,true,true);
        return true;
    }
    public boolean resumeBoundaryFailed(String reason){
        if(!isCapturing() || skipBlock==null)return false;
        host.reused();
        failResume("exit_url_unverified",null,"Could not verify the saved block's exit URL: "+reason+". Profile stopped; continuing the batch.");
        return true;
    }
    private void failResume(String kind,String observedUrl,String reason){
        run.resumeError=new JSONObject();
        ProfileCaptureRecord.put(run.resumeError,"kind",kind);
        ProfileCaptureRecord.put(run.resumeError,"entry_url",skipBlock==null?null:skipBlock.get(0).url);
        ProfileCaptureRecord.put(run.resumeError,"saved_block_size",skipBlock==null?0:skipBlock.size());
        ProfileCaptureRecord.put(run.resumeError,"failed_at_epoch_ms",System.currentTimeMillis());
        ProfileCaptureRecord.put(run.resumeError,"expected_exit_url",skipBlock==null?null:skipBlock.get(skipBlock.size()-1).url);
        ProfileCaptureRecord.put(run.resumeError,"observed_exit_url",observedUrl);
        ProfileCaptureRecord.put(run.resumeError,"entry_position",skipEntryPosition);
        ProfileCaptureRecord.put(run.resumeError,"exit_position",skipExitPosition);
        ProfileCaptureRecord.put(run.resumeError,"observed_position",activePosition);
        skipBlock=null;run.pendingResume=null;
        stop(reason);
    }
    public void capturingFreshReel(){
        if(isCapturing())progress("Capturing new or incomplete reel "+(logicalPosition+1));
    }
    public void reelFinished(Reel reel,boolean saved){reelFinished(reel,saved,false);}
    private void reelFinished(Reel reel,boolean saved,boolean reused){
        if(!isCapturing())return;capturing=false;
        if(!saved){stop("Reel save failed; capture stopped before advancing.");return;}
        try{
            // Complete analysis reaches reels through the selected profile, so Instagram's
            // visible author label must not reassign or reject that reel.
            if(reel!=null)reel.account=run.username;
            if(!run.accept(reel,activePosition)){if(++duplicates>1){stop("Repeated reels encountered without a verified end.");return;}}
            else {
                duplicates=0;
                if(reused)run.reusedCount++;else run.freshCaptureCount++;
            }
        }catch(Exception invalid){stop(invalid.getMessage());return;}
        if(reel.navigationError!=null){stop("Reel navigation failed; captured data is saved. "+reel.navigationError);return;}
        run.phase="advancing";if(!checkpoint())return;progress(skipBlock!=null?"Entry matched · "+skipBlock.size()+" saved · exit #"+(skipExitPosition+1):reused?"Saved reel matched":"New capture saved");reset();terminalChecks=0;lastTerminalAt=0;later(this::advance);
    }
    private void advance(){
        AccessibilityNodeInfo root=host.root();
        if(root==null){retry(this::advance,"Could not return to the reel viewer.");return;}
        CompleteAnalysisExtractor.Viewer view=CompleteAnalysisExtractor.viewer(root,analyzedUsername());
        if(view.issue!=null){root.recycle();stop("Instagram requires attention: "+view.issue);return;}
        if(!view.viewer || view.loading){root.recycle();retry(this::advance,"Reel panels did not close or content is still loading.");return;}
        boolean samePosition=view.index>=0 && view.index==activePosition
                && lastContentIdentity.equals(view.contentIdentity);
        if(!run.username.equals(view.owner) || (!samePosition && !lastSignature.equals(view.signature))){
            android.util.Log.i("dedgramAnalysis","Paging identity mismatch: owner="+run.username.equals(view.owner)
                    +" position="+activePosition+"/"+view.index+" count="+lastCount+"/"+view.count
                    +" caption="+lastContentIdentity.equals(view.contentIdentity));
            root.recycle();stop("Reel changed before automatic paging.");return;
        }
        int count=view.count>0?view.count:lastCount>0?lastCount:eventCount;
        int index=view.index>=0?view.index:activePosition;
        if(skipBlock!=null && activePosition<skipExitPosition && !view.forward && count>0 && index==count-1){
            root.recycle();failResume("exit_missing",null,"Saved block ended before its expected exit reel. Profile stopped; continuing the batch.");return;
        }
        if(skipBlock==null && !view.forward && run.covers(count,index)){
            root.recycle();long now=android.os.SystemClock.elapsedRealtime();
            if(terminalChecks==0){terminalChecks=1;lastTerminalAt=now;later(this::advance);return;}
            if(now-lastTerminalAt<1200L){later(this::advance);return;}
            finishScan(run.codes.size(),"Terminal collection position "+index+" of "+count+"; every position covered by captures or matched resume boundaries; next action unavailable on repeated stable observations.");return;
        }
        boolean moved=CompleteAnalysisExtractor.advance(root);root.recycle();
        android.util.Log.i("dedgramAnalysis","advance index="+index+" count="+count+" moved="+moved+" covered="+run.covers(count,index));
        if(!moved && skipBlock==null && run.covers(count,index)){
            long now=android.os.SystemClock.elapsedRealtime();
            if(terminalChecks==0){lastTerminalAt=now;terminalChecks=1;later(this::advance);return;}
            if(now-lastTerminalAt<1200L){later(this::advance);return;}
            finishScan(run.codes.size(),"Terminal collection position "+index+" of "+count+"; every position covered by captures or matched resume boundaries; repeated forward actions refused.");return;
        }
        if(!moved){retry(this::advance,"Next-reel action failed without verified end evidence.");return;}
        phase="next";logicalPosition++;eventIndex=-1;eventCount=-1;reset();later(this::viewer);
    }
    private boolean checkpoint(){
        if(run==null)return true;
        if(host.checkpoint(run.username,run.json()))return true;
        running=false;capturing=false;host.finished("Analysis checkpoint could not be saved; stopped.",false);return false;
    }
    private void finishScan(int count,String evidence){
        run.total=count;run.phase="finished";run.status=run.profileComplete&&run.fieldErrors==0?"complete":"partial";run.note=evidence;
        if(!checkpoint())return;running=false;capturing=false;
        host.finished(count+" reels verified · "+run.reusedCount+" reused · "+run.freshCaptureCount+" captured"+(run.status.equals("complete")?" · complete":" · some fields need attention"),run.status.equals("complete"));
    }
    private void progress(String action){
        host.progress("@"+run.username+" · "+run.savedCodes.size()+" saved\n"
                +run.reusedCount+" reused · "+run.freshCaptureCount+" captured · "+run.positions.size()+" covered\n"+action
                +(run.fieldErrors>0?" · "+run.fieldErrors+" with errors":""));
    }
    private void stop(String reason){
        if(!running)return;
        android.util.Log.w("dedgramAnalysis","Analysis stopped: "+reason);running=false;capturing=false;
        if(run!=null){run.status="partial";run.phase="stopped";run.note=reason;run.total=null;host.checkpoint(run.username,run.json());}
        host.finished((run==null?"Analysis stopped":run.savedCodes.size()+" saved · "+run.reusedCount+" reused · partial")+"\n"+reason,false);
    }
}
