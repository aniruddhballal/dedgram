package com.dedgram.collector;

import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.view.accessibility.AccessibilityNodeInfo;
import org.json.JSONArray;
import java.util.ArrayList;
import java.util.List;

/** Runs the existing account analysis for selected profiles, checkpointing through its stores. */
public final class DirectAnalysisBatchRunner {
    public interface Host {
        AccessibilityNodeInfo root();
        void open(String username);
        void analyze();
        void progress(String message);
        void stopSession();
    }
    private static final String PREFS="direct_analysis_batch";
    private final Context context;
    private final Host host;
    private final Handler handler=new Handler(Looper.getMainLooper());
    private final List<String> names;
    private int index,completed,failed,excluded;
    private String lastFailure="";
    private boolean running,analyzing;
    private long openedAt;
    private String stable="";
    private int stableReads;

    private DirectAnalysisBatchRunner(Context context,Host host,List<String> names){
        this.context=context;this.host=host;this.names=names;
    }
    public static void arm(Context context,List<String> names){
        JSONArray selected=new JSONArray();for(String name:names)selected.put(ProfileStore.normalizeUsername(name));
        context.getSharedPreferences(PREFS,0).edit().putString("selected",selected.toString())
                .putLong("armed_at",System.currentTimeMillis()).commit();
    }
    public static DirectAnalysisBatchRunner consume(Context context,Host host){
        android.content.SharedPreferences prefs=context.getSharedPreferences(PREFS,0);
        String value=prefs.getString("selected",null);
        long age=System.currentTimeMillis()-prefs.getLong("armed_at",0);
        prefs.edit().remove("selected").remove("armed_at").commit();
        if(value==null||age<0||age>120000)return null;
        try{
            JSONArray array=new JSONArray(value);List<String> names=new ArrayList<>();
            for(int i=0;i<array.length();i++){
                String name=ProfileStore.normalizeUsername(array.getString(i));
                if(!name.isEmpty()&&!names.contains(name))names.add(name);
            }
            return names.isEmpty()?null:new DirectAnalysisBatchRunner(context,host,names);
        }catch(Exception ignored){return null;}
    }
    public boolean isRunning(){return running;}
    String currentUsername(){return running && analyzing && index<names.size()?names.get(index):"";}
    public boolean isNavigating(){return running&&!analyzing&&SystemClock.elapsedRealtime()-openedAt<8000;}
    public void start(){running=true;handler.post(this::next);}
    public void stop(){running=false;handler.removeCallbacksAndMessages(null);}
    private void next(){
        if(!running)return;
        while(index<names.size()){
            String name=names.get(index);
            if(!ProfileStore.canRunInBatch(context,name)){excluded++;index++;continue;}
            analyzing=false;stable="";stableReads=0;openedAt=SystemClock.elapsedRealtime();
            host.progress((index+1)+" / "+names.size()+" · Opening @"+name);
            host.open(name);handler.postDelayed(this::poll,800);return;
        }
        host.progress("Account analysis ended: "+completed+" complete, "+failed+" failed, "+excluded+" excluded"
                +(lastFailure.isEmpty()?"":" · "+lastFailure));stop();
    }
    private void poll(){
        if(!running||index>=names.size())return;
        String name=names.get(index);
        AccessibilityNodeInfo root=host.root();
        if(root!=null){
            ReelAccessibilityExtractor.Snapshot access=ReelAccessibilityExtractor.snapshot(root);
            if("rate_limited".equals(access.queueIssue())||access.hasBlockingSessionGate()){
                root.recycle();host.progress("Stopped at @"+name+": Instagram access blocked");stop();host.stopSession();return;
            }
            ProfileAccessibilityExtractor.Snapshot snapshot=ProfileAccessibilityExtractor.snapshot(root);
            if(snapshot.isUnavailableProfile()){
                root.recycle();
                if(!ProfileStore.markAccountUnavailable(context,name,"Instagram reported that this profile does not exist or is unavailable.")){
                    host.progress("Storage failed; batch stopped");stop();host.stopSession();return;
                }
                host.progress((index+1)+" / "+names.size()+" Â· Excluded unavailable @"+name);
                excluded++;index++;handler.postDelayed(this::next,800);return;
            }
            String fingerprint=snapshot.isHeader(name)?snapshot.headerText():"";
            root.recycle();
            stableReads=!fingerprint.isEmpty()&&fingerprint.equals(stable)?stableReads+1:0;
            stable=fingerprint;
            if(stableReads>=1){
                analyzing=true;host.progress((index+1)+" / "+names.size()+" · Analyzing @"+name);
                host.analyze();return;
            }
        }
        if(SystemClock.elapsedRealtime()-openedAt>=45000){
            if(!ProfileStore.saveBatchIssue(context,name,"Profile header was not verified within 45 seconds.")){
                host.progress("Storage failed; batch stopped");stop();host.stopSession();return;
            }
            failed++;lastFailure="@"+name+": Profile header was not verified within 45 seconds.";
            index++;handler.postDelayed(this::next,800);return;
        }
        handler.postDelayed(this::poll,500);
    }
    public void finished(String message,boolean rateLimited,boolean complete){
        if(!running||!analyzing)return;
        analyzing=false;
        if(rateLimited){host.progress("Stopped at @"+names.get(index)+": "+message);stop();host.stopSession();return;}
        if(complete)completed++;else{failed++;lastFailure="@"+names.get(index)+": "+message;}
        host.progress((index+1)+" / "+names.size()+" · "+message);
        index++;handler.postDelayed(this::next,1000);
    }
}
