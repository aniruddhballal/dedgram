package com.dedgram.collector;

import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.view.accessibility.AccessibilityNodeInfo;
import org.json.JSONArray;
import java.util.ArrayList;
import java.util.List;

/** Opens one selected profile at a time and checkpoints each result in profiles.json. */
public final class ProfileBatchRunner {
    public interface Host {
        AccessibilityNodeInfo root();
        void open(String username);
        void capture();
        void progress(String message);
        void stopSession();
    }
    private static final String PREFS="profile_batch";
    private final Context context;
    private final Host host;
    private final Handler handler=new Handler(Looper.getMainLooper());
    private final List<String> usernames;
    private int index;
    private boolean running,capturing;
    private long openedAt;
    private String stable="";
    private int stableReads;

    private ProfileBatchRunner(Context context,Host host,List<String> usernames){
        this.context=context;this.host=host;this.usernames=usernames;
    }
    public static void arm(Context context,List<String> usernames){
        JSONArray array=new JSONArray();for(String name:usernames)array.put(ProfileStore.normalizeUsername(name));
        context.getSharedPreferences(PREFS,0).edit().putString("selected",array.toString())
                .putLong("armed_at",System.currentTimeMillis()).commit();
    }
    public static ProfileBatchRunner consume(Context context,Host host){
        android.content.SharedPreferences prefs=context.getSharedPreferences(PREFS,0);
        String data=prefs.getString("selected",null);long age=System.currentTimeMillis()-prefs.getLong("armed_at",0);
        prefs.edit().remove("selected").remove("armed_at").commit();
        if(data==null||age<0||age>120000)return null;
        try{
            JSONArray array=new JSONArray(data);List<String> names=new ArrayList<>();
            for(int i=0;i<array.length();i++){String name=ProfileStore.normalizeUsername(array.getString(i));if(!name.isEmpty()&&!names.contains(name))names.add(name);}
            return names.isEmpty()?null:new ProfileBatchRunner(context,host,names);
        }catch(Exception ignored){return null;}
    }
    public boolean isRunning(){return running;}
    public boolean isNavigating(){return running&&!capturing&&SystemClock.elapsedRealtime()-openedAt<8000;}
    public void start(){running=true;handler.post(this::next);}
    public void stop(){running=false;handler.removeCallbacksAndMessages(null);}
    private void next(){
        if(!running)return;
        while(index<usernames.size()){
            String name=usernames.get(index);
            if(!ProfileStore.canRunInBatch(context,name)){index++;continue;}
            capturing=false;stable="";stableReads=0;openedAt=SystemClock.elapsedRealtime();
            host.progress((index+1)+" / "+usernames.size()+" · Opening @"+name);
            host.open(name);handler.postDelayed(this::poll,800);return;
        }
        host.progress("Profile batch finished");stop();
    }
    private void poll(){
        if(!running||index>=usernames.size())return;
        String name=usernames.get(index);
        AccessibilityNodeInfo root=host.root();
        if(root!=null){
            ReelAccessibilityExtractor.Snapshot issue=ReelAccessibilityExtractor.snapshot(root);
            String block=issue.queueIssue();
            if("rate_limited".equals(block)||issue.hasBlockingSessionGate()){
                root.recycle();host.progress("Stopped at @"+name+": "+(block==null?"Instagram access gate":block));stop();host.stopSession();return;
            }
            ProfileAccessibilityExtractor.Snapshot profile=ProfileAccessibilityExtractor.snapshot(root);
            if(profile.isUnavailableProfile()){
                root.recycle();
                if(!ProfileStore.markAccountUnavailable(context,name,"Instagram reported that this profile does not exist or is unavailable.")){
                    host.progress("Storage failed; batch stopped");stop();host.stopSession();return;
                }
                host.progress((index+1)+" / "+usernames.size()+" Â· Excluded unavailable @"+name);
                index++;handler.postDelayed(this::next,800);return;
            }
            boolean valid=profile.isHeader(name);
            String fingerprint=valid?profile.headerText():"";
            root.recycle();
            stableReads=valid&&!fingerprint.isEmpty()&&fingerprint.equals(stable)?stableReads+1:0;
            stable=fingerprint;
            if(stableReads>=1){
                capturing=true;host.progress((index+1)+" / "+usernames.size()+" · Capturing @"+name);host.capture();return;
            }
        }
        if(SystemClock.elapsedRealtime()-openedAt>=45000){
            if(!ProfileStore.saveBatchIssue(context,name,"Profile header was not verified within 45 seconds.")){
                host.progress("Storage failed; batch stopped");stop();host.stopSession();return;
            }
            index++;handler.postDelayed(this::next,800);return;
        }
        handler.postDelayed(this::poll,500);
    }
    /** Called only after the profile extractor has returned. */
    public void finished(ProfileCaptureRecord record){
        if(!running||!capturing)return;
        capturing=false;
        String expected=usernames.get(index);
        AccessibilityNodeInfo active=host.root();
        if(active!=null){
            ReelAccessibilityExtractor.Snapshot state=ReelAccessibilityExtractor.snapshot(active);
            boolean blocked="rate_limited".equals(state.queueIssue())||state.hasBlockingSessionGate();
            active.recycle();
            if(blocked){host.progress("Stopped at @"+expected+": Instagram access blocked");stop();host.stopSession();return;}
        }
        boolean matches=record!=null&&expected.equals(ProfileStore.normalizeUsername(record.username));
        boolean saved=matches?ProfileStore.saveCapture(context,record.finish()):ProfileStore.saveBatchIssue(context,expected,"Profile identity changed during capture.");
        if(!saved){host.progress("Storage failed; batch stopped");stop();host.stopSession();return;}
        host.progress((index+1)+" / "+usernames.size()+" · "+(matches&&!record.hasFailures()?"Saved":"Needs retry")+" @"+expected);
        index++;handler.postDelayed(this::next,1000);
    }
}
