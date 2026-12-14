package com.dedgram.collector;

import android.os.Handler;
import android.view.accessibility.AccessibilityNodeInfo;
import java.util.function.BiConsumer;

/** One automatic Share/Copy link sequence, followed by verification of the original reel. */
public final class ReelLinkCapture {
    public interface Host {
        AccessibilityNodeInfo root();
        void clipboard(long copyIssuedAt,BiConsumer<String,String> result);
        void finished(String url,String error,boolean returned,long copiedAt);
    }
    private final Host host;private final Handler handler;private final String expected;private final String ownerOverride;
    private boolean running=true;private int attempts;private String url,error;private long copiedAt;
    public ReelLinkCapture(Handler handler,Host host,String fingerprint){this(handler,host,fingerprint,"");}
    public ReelLinkCapture(Handler handler,Host host,String fingerprint,String ownerOverride){this.handler=handler;this.host=host;expected=fingerprint;this.ownerOverride=ProfileStore.normalizeUsername(ownerOverride);}
    private CompleteAnalysisExtractor.Viewer anchor;
    public void start(){initial();}
    public void cancel(){running=false;}
    private void later(Runnable action){handler.postDelayed(()->{if(running)action.run();},550L);}
    private void initial(){
        AccessibilityNodeInfo root=host.root();
        if(root==null){if(++attempts<6)later(this::initial);else finish(null,"Reel disappeared before link capture.",false);return;}
        CompleteAnalysisExtractor.Viewer view=CompleteAnalysisExtractor.viewer(root,ownerOverride);
        if(blocked(root))return;
        if(!view.viewer || view.loading){root.recycle();if(++attempts<8)later(this::initial);else finish(null,"Reel did not stabilize before opening Share.",false);return;}
        if(anchor==null){
            if(expected.isEmpty() || !expected.equals(view.signature)){root.recycle();finish(null,"Reel identity changed before opening Share.",false);return;}
            anchor=view;root.recycle();later(this::initial);return;
        }
        if(!sameReel(anchor,view)){root.recycle();finish(null,"Reel identity changed before opening Share.",false);return;}
        boolean opened=ReelLink.share(root);root.recycle();
        if(!opened){finish(null,"The reel's Share control could not be opened.",true);return;}
        attempts=0;later(this::sheet);
    }
    private void sheet(){
        AccessibilityNodeInfo root=host.root();
        if(root==null){if(++attempts<8)later(this::sheet);else finish(null,"Share sheet did not load.",false);return;}
        if(blocked(root))return;
        if(ReelLink.hasShareAnyway(root)){
            boolean continued=ReelLink.shareAnyway(root);root.recycle();
            if(continued){attempts=0;later(this::sheet);return;}
        }
        if(!ReelLink.hasCopy(root)){
            if(++attempts<14){ReelLink.scrollShareActions(root,attempts<7);root.recycle();later(this::sheet);return;}
            error="Copy link control was not exposed in the reel's Share sheet.";
            if(ReelLink.hasShareSheet(root))ReelLink.dismiss(root);
            root.recycle();attempts=0;later(this::returned);return;
        }
        copiedAt=System.currentTimeMillis();boolean copied=ReelLink.copy(root);root.recycle();
        if(!copied){error="The visible Copy link control could not be activated.";attempts=0;later(this::returned);return;}
        host.clipboard(copiedAt,(link,failure)->{
            if(!running)return;
            if(failure!=null){
                AccessibilityNodeInfo state=host.root();
                String issue=null;
                if(state!=null){issue=ReelAccessibilityExtractor.snapshot(state).queueIssue();state.recycle();}
                if("rate_limited".equals(issue)){
                    finish(null,"Instagram requires attention: rate_limited",false);return;
                }
            }
            url=link;error=failure;attempts=0;later(this::returned);
        });
    }
    private void returned(){
        AccessibilityNodeInfo root=host.root();
        if(root==null){if(++attempts<8)later(this::returned);else finish(null,"Could not return to the captured reel after Copy link.",false);return;}
        if(blocked(root))return;
        if(ReelLink.hasShareSheet(root)){
            boolean dismissed=ReelLink.dismiss(root);root.recycle();
            if(dismissed && ++attempts<8){later(this::returned);return;}
            finish(null,"Could not dismiss the reel Share sheet.",false);return;
        }
        CompleteAnalysisExtractor.Viewer view=CompleteAnalysisExtractor.viewer(root,ownerOverride);
        if(!view.viewer || view.loading){root.recycle();if(++attempts<8)later(this::returned);else finish(null,"Reel viewer did not settle after Copy link.",false);return;}
        boolean same=sameReel(anchor,view);root.recycle();
        if(!same){
            android.util.Log.w("dedgramAnalysis","Copy link return mismatch: owner="+anchor.owner.equals(view.owner)
                    +" position="+anchor.index+"/"+view.index+" caption="+anchor.contentIdentity.equals(view.contentIdentity));
            finish(null,"Reel identity changed during link capture; copied URL was discarded.",false);return;
        }
        finish(url,error,true);
    }
    /** Collection position plus unchanged owner/caption survives live counter changes.
     * Without a position, keep the strict signature check; identical captions alone are ambiguous. */
    static boolean sameReel(CompleteAnalysisExtractor.Viewer before,CompleteAnalysisExtractor.Viewer after){
        if(before==null || !before.viewer || !after.viewer || after.loading
                || before.owner.isEmpty() || !before.owner.equals(after.owner)
                || !before.contentIdentity.equals(after.contentIdentity))return false;
        if(before.index>=0)return after.index==before.index;
        return !before.signature.isEmpty() && before.signature.equals(after.signature);
    }
    private boolean blocked(AccessibilityNodeInfo root){
        String issue=ReelAccessibilityExtractor.snapshot(root).queueIssue();
        if(issue==null)return false;
        root.recycle();finish(null,"Instagram requires attention: "+issue,false);return true;
    }
    private void finish(String link,String failure,boolean returned){
        if(!running)return;running=false;
        if(failure!=null)android.util.Log.w("dedgramAnalysis","Copy link stopped: "+failure+" returned="+returned);
        host.finished(link,failure,returned,copiedAt);
    }
}
