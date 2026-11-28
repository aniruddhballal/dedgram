package com.dedgram.collector;

import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.view.accessibility.AccessibilityNodeInfo;
import org.json.JSONArray;
import java.util.ArrayList;
import java.util.List;

/** Counts a profile's reel grid without opening any reel. Unknown stays unknown. */
public final class GridCountBatchRunner {
    public interface Host {
        AccessibilityNodeInfo root();void open(String username);void progress(String message);void stopSession();
    }
    private static final String PREFS="grid_count_batch";
    private final Context context;private final Host host;private final Handler handler=new Handler(Looper.getMainLooper());
    private final List<String> names;private int index,scrolls,total=-1,endReads;
    private boolean running,gridVerified;private long openedAt;private String prior="";
    private GridCountBatchRunner(Context c,Host h,List<String> n){context=c;host=h;names=n;}
    public static void arm(Context c,List<String> names){JSONArray array=new JSONArray();for(String n:names)array.put(ProfileStore.normalizeUsername(n));
        c.getSharedPreferences(PREFS,0).edit().putString("selected",array.toString()).putLong("armed_at",System.currentTimeMillis()).commit();}
    public static GridCountBatchRunner consume(Context c,Host h){
        android.content.SharedPreferences p=c.getSharedPreferences(PREFS,0);String data=p.getString("selected",null);long age=System.currentTimeMillis()-p.getLong("armed_at",0);
        p.edit().remove("selected").remove("armed_at").commit();if(data==null||age<0||age>120000)return null;
        try{JSONArray a=new JSONArray(data);List<String> n=new ArrayList<>();for(int i=0;i<a.length();i++){String v=ProfileStore.normalizeUsername(a.getString(i));if(!v.isEmpty()&&!n.contains(v))n.add(v);}return n.isEmpty()?null:new GridCountBatchRunner(c,h,n);}catch(Exception e){return null;}
    }
    public boolean isRunning(){return running;}
    public boolean isNavigating(){return running&&SystemClock.elapsedRealtime()-openedAt<8000;}
    public void observeScroll(int count){if(running&&count>0)total=Math.max(total,count);}
    public void start(){running=true;handler.post(this::next);}
    public void stop(){running=false;handler.removeCallbacksAndMessages(null);}
    private void next(){
        if(!running)return;
        while(index<names.size()){
            String name=names.get(index);Profile profile=null;
            for(Profile candidate:ProfileStore.read(context))if(candidate.normalizedUsername.equals(name)){profile=candidate;break;}
            if(profile==null||profile.details.optBoolean("excluded_from_collection")){index++;continue;}
            scrolls=0;total=-1;endReads=0;prior="";gridVerified=false;openedAt=SystemClock.elapsedRealtime();
            host.progress((index+1)+" / "+names.size()+" · Counting @"+name);
            host.open(name);handler.postDelayed(this::poll,1000);return;
        }
        host.progress("Grid count batch finished");stop();
    }
    private void fail(String issue){
        if(!ProfileStore.saveBatchIssue(context,names.get(index),"Reel count: "+issue)){host.progress("Storage failed; stopped");stop();host.stopSession();return;}
        index++;handler.postDelayed(this::next,800);
    }
    private void finish(int count,String evidence){
        if(!ProfileStore.saveCount(context,names.get(index),count,evidence)){host.progress("Storage failed; stopped");stop();host.stopSession();return;}
        host.progress((index+1)+" / "+names.size()+" · "+count+" reels saved for @"+names.get(index));
        index++;handler.postDelayed(this::next,800);
    }
    private void poll(){
        if(!running||index>=names.size())return;
        String name=names.get(index);AccessibilityNodeInfo root=host.root();
        if(root!=null){
            ReelAccessibilityExtractor.Snapshot access=ReelAccessibilityExtractor.snapshot(root);
            String issue=access.queueIssue();
            if("rate_limited".equals(issue)||access.hasBlockingSessionGate()){
                root.recycle();host.progress("Stopped at @"+name+": "+(issue==null?"access gate":issue));stop();host.stopSession();return;
            }
            ProfileAccessibilityExtractor.Snapshot profile=ProfileAccessibilityExtractor.snapshot(root);
            if(!gridVerified&&profile.isHeader(name)){
                if(!CompleteAnalysisExtractor.selectedReels(root)){
                    CompleteAnalysisExtractor.openReels(root);root.recycle();handler.postDelayed(this::poll,900);return;
                }
                gridVerified=true;
            }
            String visibleName=InstagramUsernameExtractor.extract(root);
            if(gridVerified&&!visibleName.isEmpty()&&!name.equals(visibleName)){
                root.recycle();fail("Profile identity changed while scrolling.");return;
            }
            if(gridVerified){
                if(CompleteAnalysisExtractor.emptyGrid(root)){root.recycle();finish(0,"Instagram showed an explicit empty Reels tab.");return;}
                if(!CompleteAnalysisExtractor.hasGrid(root)){root.recycle();handler.postDelayed(this::poll,600);return;}
                String fingerprint=profile.headerText()+"|"+total;
                boolean stable=fingerprint.equals(prior);prior=fingerprint;
                int movement=CompleteAnalysisExtractor.advanceGrid(root);
                root.recycle();
                if(movement==1){scrolls++;endReads=0;handler.postDelayed(this::poll,550);return;}
                if(movement<=0&&stable)endReads++;else endReads=0;
                if(endReads>=3){if(total>=0)finish(total,"Grid end verified on three stable observations; total item count exposed by Instagram scroll events.");else fail("Grid reached a stable end but Instagram did not expose a total item count.");return;}
            }else root.recycle();
        }
        if(scrolls>=3000||SystemClock.elapsedRealtime()-openedAt>=120000){fail("Grid end or account identity was not verified within limits.");return;}
        handler.postDelayed(this::poll,600);
    }
}
