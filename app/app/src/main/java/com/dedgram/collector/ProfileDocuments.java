package com.dedgram.collector;

import android.content.ContentResolver;
import android.content.Context;
import android.database.Cursor;
import android.net.Uri;
import android.provider.DocumentsContract;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** One durable document per profile. Existing capture code talks through the store adapters. */
final class ProfileDocuments {
    private static final Object LOCK=new Object();
    private static final String PREFIX="profile-";
    private static Uri loadedFolder;
    private static LinkedHashMap<String,JSONObject> cache;
    private ProfileDocuments(){}
    static boolean enabled(Context context){return SharedReelDocuments.folder(context)!=null;}
    static void reset(){synchronized(LOCK){loadedFolder=null;cache=null;}}
    static void bootstrap(Context context)throws Exception{
        synchronized(LOCK){
            Uri tree=SharedReelDocuments.folder(context);
            if(tree==null)throw new java.io.IOException("Choose Documents/dedgram first");
            Uri markerFile=child(context,tree,"pipeline-ready.json",false);
            if(markerFile!=null)try{
                JSONObject marker=new JSONObject(new String(bytes(context,markerFile),StandardCharsets.UTF_8));
                if(marker.optInt("version")==3&&marker.optInt("profile_count",-1)>=0
                        &&records(context).size()>=marker.getInt("profile_count"))return;
            }catch(Exception incompleteMarker){
                // A process can die after creating the marker but before writing it.
            }
            Map<String,JSONObject> migrated=new LinkedHashMap<>();
            Uri oldProfiles=SharedReelDocuments.file(context,"profiles.json",false);
            if(oldProfiles!=null){
                JSONArray profiles=new JSONObject(new String(bytes(context,oldProfiles),StandardCharsets.UTF_8)).getJSONArray("profiles");
                for(int i=0;i<profiles.length();i++){
                    Profile profile=Profile.fromJson(profiles.getJSONObject(i));
                    if(profile.normalizedUsername.isEmpty())throw new java.io.IOException("Legacy catalog has an invalid username");
                    migrated.put(profile.normalizedUsername,blank(profile));
                }
            }
            Uri oldQueue=SharedReelDocuments.file(context,"pending_reels.json",false);
            if(oldQueue!=null){
                PendingReels queue=new PendingReels(new String(bytes(context,oldQueue),StandardCharsets.UTF_8));
                for(int i=0;i<queue.reels.length();i++){
                    JSONObject entry=queue.reels.getJSONObject(i);
                    String owner=ProfileStore.normalizeUsername(entry.optString("expected_account",entry.optString("username","")));
                    JSONObject record=migrated.get(owner);
                    if(record==null)throw new java.io.IOException("Legacy queue owner is missing from catalog: "+owner);
                    record.getJSONArray("reels").put(new JSONObject(entry.toString()));
                }
            }
            Uri oldReels=SharedReelDocuments.file(context,"reels.json",false);
            if(oldReels!=null){
                JSONArray captures=new JSONObject(new String(bytes(context,oldReels),StandardCharsets.UTF_8)).getJSONArray("reels");
                for(int i=0;i<captures.length();i++){
                    JSONObject saved=captures.getJSONObject(i);Reel capture=Reel.fromJson(saved);
                    String owner=ProfileStore.normalizeUsername(capture.account);
                    JSONObject record=migrated.get(owner);
                    if(record==null||capture.url.isEmpty()){
                        saveUnlinked(context,capture);continue;
                    }
                    String url=PendingReels.canonicalUrl(capture.url);JSONArray entries=record.getJSONArray("reels");
                    boolean matched=false;
                    for(int j=0;j<entries.length();j++)if(url.equals(PendingReels.canonicalUrl(entries.getJSONObject(j).getString("url")))){
                        entries.getJSONObject(j).put("capture",saved);matched=true;break;
                    }
                    if(!matched)entries.put(new JSONObject().put("url",url).put("expected_account",owner)
                            .put("status",PendingReels.outcome(capture)).put("capture",saved));
                }
            }
            for(Map.Entry<String,JSONObject> entry:migrated.entrySet()){
                JSONObject existing=records(context).get(entry.getKey());
                if(existing==null)write(context,entry.getKey(),entry.getValue());
                else {
                    JSONObject combined=new JSONObject(existing.toString());
                    JSONArray current=combined.getJSONArray("reels"),legacy=entry.getValue().getJSONArray("reels");
                    java.util.HashSet<String> seen=new java.util.HashSet<>();
                    for(int i=0;i<current.length();i++)seen.add(PendingReels.shortcode(current.getJSONObject(i).getString("url")));
                    boolean changed=false;
                    for(int i=0;i<legacy.length();i++){
                        JSONObject oldEntry=legacy.getJSONObject(i);
                        String code=PendingReels.shortcode(oldEntry.getString("url"));
                        if(seen.add(code)){current.put(oldEntry);changed=true;continue;}
                        for(int j=0;j<current.length();j++){
                            JSONObject saved=current.getJSONObject(j);
                            if(!code.equals(PendingReels.shortcode(saved.getString("url"))))continue;
                            if(saved.optJSONObject("capture")==null&&oldEntry.optJSONObject("capture")!=null){
                                saved.put("capture",oldEntry.getJSONObject("capture"));changed=true;
                            }
                            break;
                        }
                    }
                    if(changed)write(context,entry.getKey(),combined);
                }
            }
            JSONObject marker=new JSONObject().put("version",3).put("migrated_at",System.currentTimeMillis())
                    .put("profile_count",records(context).size());
            Uri ready=child(context,tree,"pipeline-ready.json",true);
            try(OutputStream out=context.getContentResolver().openOutputStream(ready,"rwt")){
                if(out==null)throw new java.io.IOException("Cannot confirm storage migration");
                out.write((marker.toString()+"\n").getBytes(StandardCharsets.UTF_8));out.flush();
            }
            new JSONObject(new String(bytes(context,ready),StandardCharsets.UTF_8));
        }
    }

    private static Uri child(Context context,Uri tree,String name,boolean create)throws Exception{
        ContentResolver resolver=context.getContentResolver();
        String root=DocumentsContract.getTreeDocumentId(tree);
        Uri children=DocumentsContract.buildChildDocumentsUriUsingTree(tree,root);
        try(Cursor cursor=resolver.query(children,new String[]{DocumentsContract.Document.COLUMN_DOCUMENT_ID,DocumentsContract.Document.COLUMN_DISPLAY_NAME},null,null,null)){
            if(cursor==null)throw new java.io.IOException("Profile folder is not readable");
            while(cursor.moveToNext())if(name.equals(cursor.getString(1)))
                return DocumentsContract.buildDocumentUriUsingTree(tree,cursor.getString(0));
        }
        if(!create)return null;
        Uri created=DocumentsContract.createDocument(resolver,DocumentsContract.buildDocumentUriUsingTree(tree,root),"application/json",name);
        if(created==null)throw new java.io.IOException("Could not create "+name);
        return created;
    }
    private static byte[] bytes(Context context,Uri uri)throws Exception{
        try(InputStream in=context.getContentResolver().openInputStream(uri);ByteArrayOutputStream out=new ByteArrayOutputStream()){
            if(in==null)throw new java.io.IOException("Document cannot be read");
            byte[] buffer=new byte[8192];int n;
            while((n=in.read(buffer))!=-1){out.write(buffer,0,n);if(out.size()>32*1024*1024)throw new java.io.IOException("Profile document exceeds 32 MB");}
            return out.toByteArray();
        }
    }
    private static JSONObject loadOne(Context context,Uri tree,String name)throws Exception{
        Uri source=child(context,tree,name,false);
        Uri backup=child(context,tree,name+".bak",false);
        return loadOne(context,source,backup);
    }
    private static JSONObject loadOne(Context context,Uri source,Uri backup)throws Exception{
        if(source==null)return null;
        try{return new JSONObject(new String(bytes(context,source),StandardCharsets.UTF_8));}
        catch(Exception damaged){
            if(backup==null)throw damaged;
            return new JSONObject(new String(bytes(context,backup),StandardCharsets.UTF_8));
        }
    }
    private static LinkedHashMap<String,JSONObject> records(Context context)throws Exception{
        synchronized(LOCK){
            Uri tree=SharedReelDocuments.folder(context);
            if(tree==null)throw new java.io.IOException("Choose Documents/dedgram first");
            if(cache!=null&&tree.equals(loadedFolder))return cache;
            LinkedHashMap<String,JSONObject> found=new LinkedHashMap<>();
            Uri children=DocumentsContract.buildChildDocumentsUriUsingTree(tree,DocumentsContract.getTreeDocumentId(tree));
            Map<String,Uri> files=new LinkedHashMap<>();
            List<String> names=new ArrayList<>();
            try(Cursor cursor=context.getContentResolver().query(children,new String[]{DocumentsContract.Document.COLUMN_DOCUMENT_ID,
                    DocumentsContract.Document.COLUMN_DISPLAY_NAME},null,null,null)){
                if(cursor==null)throw new java.io.IOException("Profile folder is not readable");
                while(cursor.moveToNext()){
                    String name=cursor.getString(1);
                    files.put(name,DocumentsContract.buildDocumentUriUsingTree(tree,cursor.getString(0)));
                    if(name.startsWith(PREFIX)&&name.endsWith(".json")&&ProfileStore.normalizeUsername(name.substring(PREFIX.length(),name.length()-5)).equals(name.substring(PREFIX.length(),name.length()-5)))names.add(name);
                }
            }
            names.sort(String::compareTo);
            for(String name:names){
                JSONObject document=loadOne(context,files.get(name),files.get(name+".bak"));
                JSONObject profile=document==null?null:document.optJSONObject("profile");
                if(profile==null)throw new java.io.IOException("Invalid profile document: "+name);
                String username=ProfileStore.normalizeUsername(profile.optString("username"));
                if(username.isEmpty()||!name.equals(PREFIX+username+".json"))throw new java.io.IOException("Profile identity disagrees with filename: "+name);
                found.put(username,document);
            }
            cache=found;loadedFolder=tree;return cache;
        }
    }
    private static JSONObject blank(Profile profile)throws Exception{
        return new JSONObject().put("version",3).put("profile",profile.toJson()).put("reels",new JSONArray());
    }
    private static void write(Context context,String username,JSONObject document)throws Exception{
        synchronized(LOCK){
            String key=ProfileStore.normalizeUsername(username);
            if(key.isEmpty())throw new java.io.IOException("Invalid profile identity");
            Uri tree=SharedReelDocuments.folder(context);String name=PREFIX+key+".json";
            Uri target=child(context,tree,name,false);
            ContentResolver resolver=context.getContentResolver();
            if(target!=null){
                byte[] previous=bytes(context,target);
                new JSONObject(new String(previous,StandardCharsets.UTF_8));
                Uri backup=child(context,tree,name+".bak",true);
                try(OutputStream out=resolver.openOutputStream(backup,"rwt")){
                    if(out==null)throw new java.io.IOException("Cannot back up "+name);
                    out.write(previous);out.flush();
                }
                new JSONObject(new String(bytes(context,backup),StandardCharsets.UTF_8));
            }else target=child(context,tree,name,true);
            byte[] next=(document.toString(2)+"\n").getBytes(StandardCharsets.UTF_8);
            try(OutputStream out=resolver.openOutputStream(target,"rwt")){
                if(out==null)throw new java.io.IOException("Cannot save "+name);
                out.write(next);out.flush();
            }
            JSONObject verified=new JSONObject(new String(bytes(context,target),StandardCharsets.UTF_8));
            if(!verified.toString().equals(document.toString()))throw new java.io.IOException("Profile write verification failed: "+name);
            records(context).put(key,verified);
        }
    }
    static List<Profile> profiles(Context context)throws Exception{
        synchronized(LOCK){List<Profile> result=new ArrayList<>();
            for(JSONObject document:records(context).values())result.add(Profile.fromJson(document.getJSONObject("profile")));
            return result;
        }
    }
    static void saveProfiles(Context context,List<Profile> profiles)throws Exception{
        synchronized(LOCK){
            Map<String,JSONObject> existing=records(context);
            for(Profile profile:profiles){
                String key=profile.normalizedUsername;
                JSONObject old=existing.get(key);
                JSONObject next=old==null?blank(profile):new JSONObject(old.toString()).put("profile",profile.toJson());
                if(old==null||!old.getJSONObject("profile").toString().equals(profile.toJson().toString()))write(context,key,next);
            }
        }
    }
    static void renameProfile(Context context,Profile previous,Profile renamed)throws Exception{
        synchronized(LOCK){
            String oldKey=previous.normalizedUsername,newKey=renamed.normalizedUsername;
            JSONObject old=records(context).get(oldKey);
            if(old==null||records(context).containsKey(newKey))throw new java.io.IOException("Profile rename conflicts with saved documents");
            if(old.optJSONArray("reels")!=null&&old.getJSONArray("reels").length()>0)
                throw new java.io.IOException("A profile with reel URLs cannot be renamed here");
            JSONObject updated=new JSONObject(old.toString()).put("profile",renamed.toJson());
            write(context,newKey,updated);
            Uri tree=SharedReelDocuments.folder(context);
            Uri target=child(context,tree,PREFIX+oldKey+".json",false);
            if(target==null||!DocumentsContract.deleteDocument(context.getContentResolver(),target)){
                Uri rollback=child(context,tree,PREFIX+newKey+".json",false);
                if(rollback!=null&&DocumentsContract.deleteDocument(context.getContentResolver(),rollback))records(context).remove(newKey);
                throw new java.io.IOException("Old profile document could not be removed during rename");
            }
            Uri backup=child(context,tree,PREFIX+oldKey+".json.bak",false);
            if(backup!=null)DocumentsContract.deleteDocument(context.getContentResolver(),backup);
            records(context).remove(oldKey);
        }
    }
    static List<Reel> captures(Context context)throws Exception{
        synchronized(LOCK){List<Reel> result=new ArrayList<>();
            for(JSONObject document:records(context).values()){
                JSONArray entries=document.optJSONArray("reels");if(entries==null)continue;
                for(int i=0;i<entries.length();i++){
                    JSONObject saved=entries.getJSONObject(i).optJSONObject("capture");
                    if(saved!=null)result.add(Reel.fromJson(saved));
                }
                JSONArray unlinked=document.optJSONArray("unlinked_captures");
                if(unlinked!=null)for(int i=0;i<unlinked.length();i++)result.add(Reel.fromJson(unlinked.getJSONObject(i)));
            }
            Uri extra=child(context,SharedReelDocuments.folder(context),"unattributed-reels.json",false);
            if(extra!=null){JSONArray unlinked=new JSONObject(new String(bytes(context,extra),StandardCharsets.UTF_8)).getJSONArray("reels");
                for(int i=0;i<unlinked.length();i++)result.add(Reel.fromJson(unlinked.getJSONObject(i)));
            }
            return result;
        }
    }
    private static void saveUnlinked(Context context,Reel capture)throws Exception{
        String owner=ProfileStore.normalizeUsername(capture.account);
        JSONObject current=records(context).get(owner);
        if(current!=null){
            JSONObject document=new JSONObject(current.toString());
            JSONArray captures=document.optJSONArray("unlinked_captures");
            if(captures==null){captures=new JSONArray();document.put("unlinked_captures",captures);}
            captures.put(capture.toJson());write(context,owner,document);return;
        }
        Uri tree=SharedReelDocuments.folder(context);
        Uri target=child(context,tree,"unattributed-reels.json",true);
        JSONObject root;
        try{root=new JSONObject(new String(bytes(context,target),StandardCharsets.UTF_8));}
        catch(Exception empty){root=new JSONObject().put("version",3).put("reels",new JSONArray());}
        root.getJSONArray("reels").put(capture.toJson());
        try(OutputStream out=context.getContentResolver().openOutputStream(target,"rwt")){
            if(out==null)throw new java.io.IOException("Cannot save unattributed reel");
            out.write((root.toString(2)+"\n").getBytes(StandardCharsets.UTF_8));out.flush();
        }
        new JSONObject(new String(bytes(context,target),StandardCharsets.UTF_8));
    }
    static boolean saveCapture(Context context,Reel capture)throws Exception{
        synchronized(LOCK){
            String owner=ProfileStore.normalizeUsername(capture.account);
            if(owner.isEmpty()||capture.url==null||capture.url.isEmpty()){
                saveUnlinked(context,capture);return true;
            }
            JSONObject old=records(context).get(owner);
            if(old==null){saveUnlinked(context,capture);return true;}
            JSONObject document=new JSONObject(old.toString());JSONArray entries=document.getJSONArray("reels");
            String url;
            try{url=PendingReels.canonicalUrl(capture.url);}catch(Exception invalid){saveUnlinked(context,capture);return true;}
            for(int i=0;i<entries.length();i++){
                JSONObject entry=entries.getJSONObject(i);
                if(!url.equals(PendingReels.canonicalUrl(entry.getString("url"))))continue;
                JSONObject previous=entry.optJSONObject("capture");
                if(previous!=null)capture.retainMissingFrom(Reel.fromJson(previous));
                entry.put("capture",capture.toJson()).put("status",PendingReels.outcome(capture))
                        .put("captured_at",capture.capturedAt).put("updated_at",System.currentTimeMillis());
                write(context,owner,document);return true;
            }
            entries.put(new JSONObject().put("url",url).put("expected_account",owner)
                    .put("status",PendingReels.outcome(capture)).put("capture",capture.toJson())
                    .put("captured_at",capture.capturedAt).put("updated_at",System.currentTimeMillis()));
            write(context,owner,document);return true;
        }
    }
    static PendingReels queue(Context context)throws Exception{
        synchronized(LOCK){JSONArray entries=new JSONArray();
            for(JSONObject document:records(context).values()){
                JSONArray source=document.optJSONArray("reels");if(source==null)continue;
                for(int i=0;i<source.length();i++){
                    JSONObject entry=new JSONObject(source.getJSONObject(i).toString());entry.remove("capture");entries.put(entry);
                }
            }
            JSONObject root=new JSONObject().put("version",3).put("reels",entries);
            String selected=context.getSharedPreferences("profile_queue_selection",0).getString("owners",null);
            if(selected!=null)root.put("active_profiles",new JSONArray(selected));
            return new PendingReels(root.toString());
        }
    }
    static int mergeQueue(Context context,JSONArray incoming)throws Exception{
        synchronized(LOCK){
            PendingReels merged=queue(context);int added=merged.mergeDiscovered(incoming);
            if(added==0)return 0;
            Map<String,JSONObject> changed=new LinkedHashMap<>();
            for(int i=merged.reels.length()-added;i<merged.reels.length();i++){
                JSONObject entry=merged.reels.getJSONObject(i);
                String owner=ProfileStore.normalizeUsername(entry.optString("expected_account",entry.optString("username")));
                JSONObject current=changed.get(owner);
                if(current==null){JSONObject old=records(context).get(owner);
                    if(old==null)throw new java.io.IOException("Import profiles before their reel URLs: @"+owner);
                    current=new JSONObject(old.toString());changed.put(owner,current);
                }
                current.getJSONArray("reels").put(entry);
            }
            for(Map.Entry<String,JSONObject> update:changed.entrySet())write(context,update.getKey(),update.getValue());
            return added;
        }
    }
    static void queueResult(Context context,String url,String status,String detail,String capturedAt)throws Exception{
        synchronized(LOCK){
            String canonical=PendingReels.canonicalUrl(url);
            for(Map.Entry<String,JSONObject> record:records(context).entrySet()){
                JSONObject document=record.getValue();JSONArray entries=document.optJSONArray("reels");if(entries==null)continue;
                for(int i=0;i<entries.length();i++){
                    JSONObject entry=entries.getJSONObject(i);
                    if(!canonical.equals(PendingReels.canonicalUrl(entry.getString("url"))))continue;
                    JSONObject updated=new JSONObject(document.toString());JSONObject target=updated.getJSONArray("reels").getJSONObject(i);
                    target.put("status",status).put("updated_at",System.currentTimeMillis())
                            .put("detail",detail==null?JSONObject.NULL:detail)
                            .put("captured_at",capturedAt==null?JSONObject.NULL:capturedAt);
                    write(context,record.getKey(),updated);return;
                }
            }
            throw new java.io.IOException("Active URL was removed from the profile document");
        }
    }
    static int retrySelected(Context context,List<String> owners)throws Exception{
        synchronized(LOCK){
            PendingReels currentQueue=queue(context);
            int reset=0;
            for(String input:owners){
                String owner=ProfileStore.normalizeUsername(input);
                JSONObject old=records(context).get(owner);
                if(old==null)continue;
                Profile profile=Profile.fromJson(old.getJSONObject("profile"));
                if(!ProfileWorkflowState.of(profile,currentQueue).canRunInBatch())continue;
                JSONObject updated=new JSONObject(old.toString());
                JSONArray entries=updated.getJSONArray("reels");boolean changed=false;
                for(int i=0;i<entries.length();i++){
                    JSONObject entry=entries.getJSONObject(i);
                    String status=entry.optString("status","");
                    if(!"failed".equals(status)&&!"partial".equals(status)&&!"needs_review".equals(status))continue;
                    JSONArray history=entry.optJSONArray("retry_history");
                    if(history==null){history=new JSONArray();entry.put("retry_history",history);}
                    history.put(new JSONObject().put("status",status)
                            .put("detail",entry.opt("detail")).put("captured_at",entry.opt("captured_at"))
                            .put("updated_at",entry.opt("updated_at")));
                    entry.put("status",JSONObject.NULL).put("detail",JSONObject.NULL);
                    changed=true;reset++;
                }
                if(changed)write(context,owner,updated);
            }
            return reset;
        }
    }
}
