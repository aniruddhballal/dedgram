package com.dedgram.collector;
import android.content.*;import android.net.Uri;import android.provider.OpenableColumns;import android.database.Cursor;import org.json.*;import java.io.*;import java.nio.charset.StandardCharsets;

/** A persisted SAF grant allows updating a computer-created Documents JSON. */
public final class PendingReelStore {
    private static final String PREFS="pending_reel_queue";
    public static Uri uri(Context c){if(SharedReelDocuments.folder(c)!=null)try{return SharedReelDocuments.file(c,"pending_reels.json",false);}catch(Exception e){return null;}String s=c.getSharedPreferences(PREFS,0).getString("uri",null);return s==null?null:Uri.parse(s);}
    public static void choose(Context c,Uri u)throws Exception {
        try(Cursor cursor=c.getContentResolver().query(u,new String[]{OpenableColumns.DISPLAY_NAME},null,null,null)){
            if(cursor==null||!cursor.moveToFirst()||!"pending_reels.json".equals(cursor.getString(0)))throw new IOException("Choose Documents/dedgram/pending_reels.json");}
        read(c,u);c.getContentResolver().takePersistableUriPermission(u,Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
        c.getSharedPreferences(PREFS,0).edit().putString("uri",u.toString()).commit();
    }
    public static PendingReels read(Context c)throws Exception {
        if(ProfileDocuments.enabled(c)){ProfileDocuments.bootstrap(c);return ProfileDocuments.queue(c);}
        Uri u=uri(c);if(u==null)throw new IOException("Choose pending_reels.json first");return read(c,u);
    }
    static PendingReels read(Context c,Uri u)throws Exception{
        try(InputStream in=c.getContentResolver().openInputStream(u);ByteArrayOutputStream out=new ByteArrayOutputStream()){
            if(in==null)throw new IOException("Queue cannot be read");byte[] b=new byte[8192];int n;
            while((n=in.read(b))!=-1){out.write(b,0,n);if(out.size()>4*1024*1024)throw new IOException("Queue exceeds 4 MB");}
            return new PendingReels(new String(out.toByteArray(),StandardCharsets.UTF_8));}
    }
    static JSONObject nextRunnable(Context context, PendingReels queue) {
        java.util.Set<String> skipped = new java.util.HashSet<>();
        for (Profile profile : ProfileStore.read(context)) {
            if (!ProfileWorkflowState.of(profile, queue).canRunInBatch()) skipped.add(profile.normalizedUsername);
        }
        return queue.next(skipped);
    }
    public static synchronized void result(Context c,String url,String status,String detail,String capturedAt)throws Exception{
        if(ProfileDocuments.enabled(c)){ProfileDocuments.bootstrap(c);ProfileDocuments.queueResult(c,url,status,detail,capturedAt);return;}
        PendingReels q=read(c);
        try(FileOutputStream backup=c.openFileOutput("pending-reels-last-good.json",0)){backup.write(q.document.toString(2).getBytes(StandardCharsets.UTF_8));backup.getFD().sync();}
        q.result(url,status,detail,capturedAt);
        byte[] bytes=(q.document.toString(2)+"\n").getBytes(StandardCharsets.UTF_8);
        try(OutputStream out=c.getContentResolver().openOutputStream(uri(c),"rwt")){if(out==null)throw new IOException("Queue is not writable");out.write(bytes);out.flush();}
        PendingReels verified=read(c);if(verified.done()!=q.done())throw new IOException("Queue write verification failed");
    }
    public static synchronized int mergeDiscovered(Context c,JSONArray incoming)throws Exception{
        if(ProfileDocuments.enabled(c)){ProfileDocuments.bootstrap(c);return ProfileDocuments.mergeQueue(c,incoming);}
        PendingReels queue=read(c);
        int original=queue.reels.length();
        int added=queue.mergeDiscovered(incoming);
        if(added==0)return 0;
        try(FileOutputStream backup=c.openFileOutput("pending-reels-last-good.json",0)){
            PendingReels before=read(c);
            backup.write((before.document.toString(2)+"\n").getBytes(StandardCharsets.UTF_8));backup.getFD().sync();
        }
        Uri target=uri(c);
        try(OutputStream out=c.getContentResolver().openOutputStream(target,"rwt")){
            if(out==null)throw new IOException("Queue is not writable");
            out.write((queue.document.toString(2)+"\n").getBytes(StandardCharsets.UTF_8));out.flush();
        }
        PendingReels check=read(c);
        if(check.reels.length()!=original+added)throw new IOException("Merged queue could not be verified");
        return added;
    }
    public static synchronized void selectProfiles(Context c,java.util.List<String> owners)throws Exception{
        if(ProfileDocuments.enabled(c)){
            ProfileDocuments.bootstrap(c);
            PendingReels queue=ProfileDocuments.queue(c);queue.selectProfiles(owners);
            android.content.SharedPreferences.Editor edit=c.getSharedPreferences("profile_queue_selection",0).edit();
            if(owners==null)edit.remove("owners");else edit.putString("owners",queue.document.getJSONArray("active_profiles").toString());
            if(!edit.commit())throw new IOException("Selected profiles could not be saved");
            return;
        }
        PendingReels queue=read(c);
        String previous=queue.document.toString(2)+"\n";
        queue.selectProfiles(owners);
        try(FileOutputStream backup=c.openFileOutput("pending-reels-last-good.json",0)){
            backup.write(previous.getBytes(StandardCharsets.UTF_8));backup.getFD().sync();
        }
        try(OutputStream out=c.getContentResolver().openOutputStream(uri(c),"rwt")){
            if(out==null)throw new IOException("Queue is not writable");
            out.write((queue.document.toString(2)+"\n").getBytes(StandardCharsets.UTF_8));out.flush();
        }
        PendingReels check=read(c);
        JSONArray selected=check.document.optJSONArray("active_profiles");
        if(owners==null ? selected!=null : selected==null||selected.length()!=owners.size())throw new IOException("Selected profiles could not be verified");
    }
    public static synchronized int retrySelected(Context c,java.util.List<String> owners)throws Exception{
        if(!ProfileDocuments.enabled(c))throw new IOException("Connect Documents/dedgram before retrying");
        ProfileDocuments.bootstrap(c);
        return ProfileDocuments.retrySelected(c,owners);
    }
    public static void progress(Context c,String text){c.getSharedPreferences(PREFS,0).edit().putString("progress",text).apply();}
    public static String progress(Context c){return c.getSharedPreferences(PREFS,0).getString("progress","Ready");}
    public static void arm(Context c){c.getSharedPreferences(PREFS,0).edit().putBoolean("armed",true).putLong("armed_at",System.currentTimeMillis()).commit();}
    public static boolean consumeArm(Context c){boolean b=c.getSharedPreferences(PREFS,0).getBoolean("armed",false);c.getSharedPreferences(PREFS,0).edit().remove("armed").commit();return b && System.currentTimeMillis()-c.getSharedPreferences(PREFS,0).getLong("armed_at",0)>=0 && System.currentTimeMillis()-c.getSharedPreferences(PREFS,0).getLong("armed_at",0)<=120000;}
}
