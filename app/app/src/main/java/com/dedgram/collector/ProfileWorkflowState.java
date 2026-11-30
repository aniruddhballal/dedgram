package com.dedgram.collector;

import org.json.JSONArray;
import org.json.JSONObject;

/** A catalog projection. Unknown evidence is never treated as a completed stage. */
public final class ProfileWorkflowState {
    public enum Stage { PROFILE, GRID_COUNT, REEL_URLS, REEL_DETAILS, COMPLETE, EXCLUDED }
    public enum Issue { NONE, PROFILE_FAILED, GRID_FAILED, REEL_FAILED, RESUME_FAILED, MANUAL_REVIEW, ACCOUNT_UNAVAILABLE }
    public final Stage stage;
    public final Issue issue;
    public final int reelCount, urlsFound, collected, partial, failed, deleted, review, pending;

    private ProfileWorkflowState(Stage stage,Issue issue,int reelCount,int urlsFound,int collected,int partial,int failed,int deleted,int review,int pending){
        this.stage=stage;this.issue=issue;this.reelCount=reelCount;this.urlsFound=urlsFound;this.collected=collected;this.partial=partial;this.failed=failed;this.deleted=deleted;this.review=review;this.pending=pending;
    }
    public boolean canRunInBatch() {
        return stage != Stage.COMPLETE && stage != Stage.EXCLUDED;
    }

    private static boolean excluded(JSONObject details) {
        if (details == null) return false;
        String account = details.optString("account_status");
        return details.optBoolean("excluded_from_collection") || details.optBoolean("excluded_from_analysis")
                || "deleted".equals(account) || "renamed".equals(account) || "unavailable".equals(account)
                || "deleted_or_username_changed".equals(account);
    }

    private static boolean desktopComplete(JSONObject workflow) {
        if (workflow == null || !workflow.optBoolean("profile_complete") || !workflow.optBoolean("grid_complete")) return false;
        int count = workflow.optInt("reel_count", -1);
        int urls = workflow.optInt("urls_found", 0);
        int handled = workflow.optInt("collected", 0) + workflow.optInt("deleted", 0);
        return count >= 0 && urls >= count && handled >= urls
                && workflow.optInt("pending") + workflow.optInt("partial") + workflow.optInt("failed") + workflow.optInt("review") == 0;
    }

    public static ProfileWorkflowState of(Profile profile,PendingReels queue){
        JSONObject details=profile.details;
        JSONObject desktop=details.optJSONObject("desktop_profile");
        JSONObject workflow=details.optJSONObject("desktop_workflow");
        String account=details.optString("account_status",desktop==null?workflow==null?"":workflow.optString("account_status",""):desktop.optString("account_status",""));
        boolean excluded=excluded(details)||excluded(desktop)||excluded(workflow);
        boolean unavailable="deleted".equals(account)||"renamed".equals(account)||"unavailable".equals(account)
                ||"deleted_or_username_changed".equals(account);
        int count=-1;
        if(details.has("reels_count")&&!details.isNull("reels_count"))count=details.optInt("reels_count",-1);
        else if(workflow!=null&&workflow.optBoolean("grid_complete"))count=workflow.optInt("reel_count",-1);
        JSONObject analysis=details.optJSONObject("complete_analysis");
        if(count<0&&analysis!=null&&analysis.optBoolean("scan_complete"))count=analysis.optInt("total_reels",-1);
        int urls=0,good=0,partial=0,failed=0,deleted=0,review=0,pending=0;
        if(queue!=null)for(int i=0;i<queue.reels.length();i++){
            JSONObject item=queue.reels.optJSONObject(i);if(item==null)continue;
            String owner=ProfileStore.normalizeUsername(item.optString("expected_account",item.optString("username","")));
            if(!profile.normalizedUsername.equals(owner))continue;
            urls++;
            String status=item.isNull("status")?"pending":item.optString("status","pending");
            switch(status){
                case "collected":good++;break;
                case "partial":partial++;break;
                case "failed":failed++;break;
                case "deleted":deleted++;break;
                case "needs_review":review++;break;
                case "rate_limited":review++;break;
                default:pending++;break;
            }
        }
        if(urls==0&&workflow!=null){
            urls=workflow.optInt("urls_found",0);good=workflow.optInt("collected",0);
            partial=workflow.optInt("partial",0);failed=workflow.optInt("failed",0);
            deleted=workflow.optInt("deleted",0);review=workflow.optInt("review",0);
            pending=workflow.optInt("pending",Math.max(0,urls-good-partial-failed-deleted-review));
        }
        boolean resumeFailed=analysis!=null && analysis.optJSONObject("resume_error")!=null;
        Issue issue=Issue.NONE;
        if(unavailable)issue=Issue.ACCOUNT_UNAVAILABLE;
        else if(resumeFailed)issue=Issue.RESUME_FAILED;
        else if(review>0)issue=Issue.MANUAL_REVIEW;
        else if(failed+partial>0)issue=Issue.REEL_FAILED;
        else if(details.has("reels_count_issue")||details.optString("batch_issue").startsWith("Reel count:"))issue=Issue.GRID_FAILED;
        else if("failed".equals(details.optString("capture_status"))||details.has("batch_issue"))issue=Issue.PROFILE_FAILED;
        Stage stage;
        boolean profileDone="complete".equals(details.optString("capture_status"))||desktop!=null&&!desktop.isNull("fetched_at")||workflow!=null&&workflow.optBoolean("profile_complete");
        if(excluded)stage=Stage.EXCLUDED;
        else if(resumeFailed)stage=Stage.REEL_DETAILS;
        else if(desktopComplete(workflow))stage=Stage.COMPLETE;
        else if(!profileDone)stage=Stage.PROFILE;
        else if(count<0&&analysis==null&&urls==0)stage=Stage.GRID_COUNT;
        else if(count>0&&urls<count&&analysis==null)stage=Stage.REEL_URLS;
        else if(pending+partial+failed+review>0)stage=Stage.REEL_DETAILS;
        else if(count==0||count>0&&urls>=count&&good+deleted>=count)stage=Stage.COMPLETE;
        else stage=Stage.REEL_DETAILS;
        return new ProfileWorkflowState(stage,stage==Stage.COMPLETE?Issue.NONE:issue,count,urls,good,partial,failed,deleted,review,pending);
    }
    public String summary(){
        String stageLabel;
        switch(stage){case PROFILE:stageLabel="Profile details pending";break;case GRID_COUNT:stageLabel="Ready for reel analysis";break;
            case REEL_URLS:stageLabel="Ready for reel analysis";break;case REEL_DETAILS:stageLabel="Reel details pending";break;
            case COMPLETE:stageLabel="Complete";break;default:stageLabel="Excluded";}
        if(issue==Issue.RESUME_FAILED && stage!=Stage.EXCLUDED)return "Resume verification failed · Review saved reel order";
        return stageLabel+(reelCount>=0?" · "+reelCount+" reels":"")+(canRunInBatch()&&failed+partial+review>0?" · "+(failed+partial+review)+" need attention":"");
    }
}
