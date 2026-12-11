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
    private static final String PROFILES_DIR="profiles";
    private static final String REELS_DIR="reels";
    private static final String BACKUPS_DIR="backups";
    private static final String SYSTEM_DIR="system";
    private static final String UNATTRIBUTED_DIR="unattributed";
    private static final String CACHE_FILE="workspace-cache.json";
    private static final int CACHE_VERSION=1;
    private static Uri loadedFolder;
    private static LinkedHashMap<String,JSONObject> cache;
    private static List<Profile> profileCache;
    private static JSONArray unlinkedCache;
    private static boolean unlinkedCacheLoaded;
    private static boolean legacyArchived;
    private ProfileDocuments(){}
    static boolean enabled(Context context){return SharedReelDocuments.folder(context)!=null;}
    static void reset(){synchronized(LOCK){loadedFolder=null;cache=null;profileCache=null;unlinkedCache=null;unlinkedCacheLoaded=false;legacyArchived=false;}}
    static void bootstrap(Context context)throws Exception{
        synchronized(LOCK){
            Uri tree=SharedReelDocuments.folder(context);
            if(tree==null)throw new java.io.IOException("Choose Documents/dedgram first");
            if(tree.equals(loadedFolder)&&(cache!=null||profileCache!=null))return;
            if(loadWorkspaceCache(context,tree))return;
            Uri markerFile=categoryFile(context,tree,SYSTEM_DIR,"pipeline-ready.json",false);
            if(markerFile==null)markerFile=child(context,tree,"pipeline-ready.json",false);
            if(markerFile!=null)try{
                JSONObject marker=new JSONObject(new String(bytes(context,markerFile),StandardCharsets.UTF_8));
                if(marker.optInt("version")==3&&marker.optInt("profile_count",-1)>=0
                        &&profileDocumentCount(context,tree)>=marker.getInt("profile_count")){
                    clearLegacyInputs(context,tree);
                    return;
                }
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
            Uri ready=categoryFile(context,tree,SYSTEM_DIR,"pipeline-ready.json",true);
            try(OutputStream out=context.getContentResolver().openOutputStream(ready,"rwt")){
                if(out==null)throw new java.io.IOException("Cannot confirm storage migration");
                out.write((marker.toString()+"\n").getBytes(StandardCharsets.UTF_8));out.flush();
            }
            new JSONObject(new String(bytes(context,ready),StandardCharsets.UTF_8));
            clearLegacyInputs(context,tree);
        }
    }

    private static Uri child(Context context,Uri tree,String name,boolean create)throws Exception{
        return childIn(context,tree,DocumentsContract.getTreeDocumentId(tree),name,create,"application/json");
    }
    private static Uri childIn(Context context,Uri tree,String parentId,String name,boolean create,String mime)throws Exception{
        ContentResolver resolver=context.getContentResolver();
        Uri children=DocumentsContract.buildChildDocumentsUriUsingTree(tree,parentId);
        try(Cursor cursor=resolver.query(children,new String[]{DocumentsContract.Document.COLUMN_DOCUMENT_ID,DocumentsContract.Document.COLUMN_DISPLAY_NAME},null,null,null)){
            if(cursor==null)throw new java.io.IOException("Profile folder is not readable");
            while(cursor.moveToNext())if(name.equals(cursor.getString(1)))
                return DocumentsContract.buildDocumentUriUsingTree(tree,cursor.getString(0));
        }
        if(!create)return null;
        Uri created=DocumentsContract.createDocument(resolver,DocumentsContract.buildDocumentUriUsingTree(tree,parentId),mime,name);
        if(created==null)throw new java.io.IOException("Could not create "+name);
        return created;
    }
    private static Uri directory(Context context,Uri tree,String name)throws Exception{
        return directory(context,tree,name,true);
    }
    private static Uri directory(Context context,Uri tree,String name,boolean create)throws Exception{
        return childIn(context,tree,DocumentsContract.getTreeDocumentId(tree),name,create,DocumentsContract.Document.MIME_TYPE_DIR);
    }
    private static Uri categoryFile(Context context,Uri tree,String category,String name,boolean create)throws Exception{
        Uri folder=directory(context,tree,category);
        return childIn(context,tree,DocumentsContract.getDocumentId(folder),name,create,"application/json");
    }
    private static Uri profileFile(Context context,Uri tree,String name,boolean create)throws Exception{
        Uri folder=directory(context,tree,PROFILES_DIR);
        return childIn(context,tree,DocumentsContract.getDocumentId(folder),name,create,"application/json");
    }
    private static Uri backupFile(Context context,Uri tree,String name,boolean create)throws Exception{
        Uri folder=directory(context,tree,BACKUPS_DIR,create);
        if(folder==null)return null;
        Uri profiles=childIn(context,tree,DocumentsContract.getDocumentId(folder),PROFILES_DIR,create,DocumentsContract.Document.MIME_TYPE_DIR);
        if(profiles==null)return null;
        return childIn(context,tree,DocumentsContract.getDocumentId(profiles),name,create,"application/json");
    }
    private static Uri reelFile(Context context,Uri tree,String name,boolean create)throws Exception{
        Uri folder=directory(context,tree,REELS_DIR);
        return childIn(context,tree,DocumentsContract.getDocumentId(folder),name,create,"application/json");
    }
    private static Uri reelBackupFile(Context context,Uri tree,String name,boolean create)throws Exception{
        Uri folder=directory(context,tree,BACKUPS_DIR,create);
        if(folder==null)return null;
        Uri reels=childIn(context,tree,DocumentsContract.getDocumentId(folder),REELS_DIR,create,DocumentsContract.Document.MIME_TYPE_DIR);
        if(reels==null)return null;
        return childIn(context,tree,DocumentsContract.getDocumentId(reels),name,create,"application/json");
    }
    private static Map<String,Uri> listFiles(Context context,Uri tree,Uri folder)throws Exception{
        Map<String,Uri> found=new LinkedHashMap<>();
        String parentId=tree.equals(folder)?DocumentsContract.getTreeDocumentId(tree):DocumentsContract.getDocumentId(folder);
        Uri children=DocumentsContract.buildChildDocumentsUriUsingTree(tree,parentId);
        try(Cursor cursor=context.getContentResolver().query(children,new String[]{DocumentsContract.Document.COLUMN_DOCUMENT_ID,
                DocumentsContract.Document.COLUMN_DISPLAY_NAME},null,null,null)){
            if(cursor==null)throw new java.io.IOException("Folder is not readable: "+folder);
            while(cursor.moveToNext())found.put(cursor.getString(1),DocumentsContract.buildDocumentUriUsingTree(tree,cursor.getString(0)));
        }
        return found;
    }
    private static int profileDocumentCount(Context context,Uri tree)throws Exception{
        int count=0;
        for(String name:listFiles(context,tree,directory(context,tree,PROFILES_DIR)).keySet())
            if(isProfileName(name))count++;
        return count;
    }
    private static boolean isProfileName(String name){
        if(!name.startsWith(PREFIX)||!name.endsWith(".json")||name.endsWith(".bak.json"))return false;
        String username=name.substring(PREFIX.length(),name.length()-5);
        return username.equals(ProfileStore.normalizeUsername(username));
    }
    private static String directorySignature(Context context,Uri tree,Uri folder)throws Exception{
        if(folder==null)return "missing";
        String parentId=tree.equals(folder)?DocumentsContract.getTreeDocumentId(tree):DocumentsContract.getDocumentId(folder);
        Uri children=DocumentsContract.buildChildDocumentsUriUsingTree(tree,parentId);
        List<String> entries=new ArrayList<>();
        try(Cursor cursor=context.getContentResolver().query(children,new String[]{
                DocumentsContract.Document.COLUMN_DISPLAY_NAME,
                DocumentsContract.Document.COLUMN_LAST_MODIFIED,
                DocumentsContract.Document.COLUMN_SIZE},null,null,null)){
            if(cursor==null)throw new java.io.IOException("Folder is not readable: "+folder);
            while(cursor.moveToNext()){
                String name=cursor.getString(0);
                long modified=cursor.isNull(1)?-1L:cursor.getLong(1);
                long size=cursor.isNull(2)?-1L:cursor.getLong(2);
                entries.add(name+"|"+modified+"|"+size);
            }
        }
        entries.sort(String::compareTo);
        return Integer.toHexString(entries.toString().hashCode())+":"+entries.size();
    }
    private static String workspaceSignature(Context context,Uri tree)throws Exception{
        return directorySignature(context,tree,directory(context,tree,PROFILES_DIR,false))+"/"+
                directorySignature(context,tree,directory(context,tree,REELS_DIR,false));
    }
    private static boolean loadWorkspaceCache(Context context,Uri tree){
        try(InputStream in=context.openFileInput(CACHE_FILE);ByteArrayOutputStream out=new ByteArrayOutputStream()){
            byte[] buffer=new byte[8192];int n;
            while((n=in.read(buffer))!=-1){out.write(buffer,0,n);if(out.size()>64*1024*1024)return false;}
            JSONObject root=new JSONObject(new String(out.toByteArray(),StandardCharsets.UTF_8));
            if(root.optInt("version",-1)!=CACHE_VERSION||!tree.toString().equals(root.optString("folder"))
                    ||!workspaceSignature(context,tree).equals(root.optString("signature")))return false;
            JSONArray saved=root.optJSONArray("records");
            if(saved==null)return false;
            LinkedHashMap<String,JSONObject> found=new LinkedHashMap<>();
            for(int i=0;i<saved.length();i++){
                JSONObject document=new JSONObject(saved.getJSONObject(i).toString());
                JSONObject identity=document.optJSONObject("profile");
                if(identity==null)continue;
                String username=ProfileStore.normalizeUsername(identity.optString("username"));
                if(username.isEmpty()||found.containsKey(username))return false;
                found.put(username,document);
            }
            if(found.size()!=saved.length())return false;
            cache=found;profileCache=null;loadedFolder=tree;
            JSONArray savedUnlinked=root.optJSONArray("unlinked_captures");
            unlinkedCache=savedUnlinked==null?new JSONArray():new JSONArray(savedUnlinked.toString());
            unlinkedCacheLoaded=true;
            return true;
        }catch(Exception ignored){return false;}
    }
    private static JSONArray readUnlinked(Context context,Uri tree)throws Exception{
        Uri folder=directory(context,tree,UNATTRIBUTED_DIR,false);
        if(folder==null)return new JSONArray();
        Uri target=childIn(context,tree,DocumentsContract.getDocumentId(folder),"reels.json",false,"application/json");
        if(target==null)return new JSONArray();
        return new JSONObject(new String(bytes(context,target),StandardCharsets.UTF_8)).getJSONArray("reels");
    }
    private static void saveWorkspaceCache(Context context,Uri tree,Map<String,JSONObject> records){
        try{
            JSONArray saved=new JSONArray();
            for(JSONObject document:records.values())saved.put(document);
            JSONArray unlinked=readUnlinked(context,tree);
            JSONObject root=new JSONObject().put("version",CACHE_VERSION).put("folder",tree.toString())
                    .put("signature",workspaceSignature(context,tree)).put("records",saved)
                    .put("unlinked_captures",unlinked);
            try(OutputStream out=context.openFileOutput(CACHE_FILE,Context.MODE_PRIVATE)){
                out.write((root.toString()+"\n").getBytes(StandardCharsets.UTF_8));out.flush();
            }
            unlinkedCache=new JSONArray(unlinked.toString());
            unlinkedCacheLoaded=true;
        }catch(Exception ignored){
            // The Documents workspace remains the source of truth if the local snapshot cannot be written.
        }
    }
    private static Uri getOrCreate(Context context,Uri tree,Uri folder,Map<String,Uri> files,String name)throws Exception{
        Uri found=files.get(name);
        if(found!=null)return found;
        Uri created=DocumentsContract.createDocument(context.getContentResolver(),folder,"application/json",name);
        if(created==null)throw new java.io.IOException("Could not create "+name);
        try(Cursor cursor=context.getContentResolver().query(created,
                new String[]{DocumentsContract.Document.COLUMN_DISPLAY_NAME},null,null,null)){
            if(cursor==null||!cursor.moveToFirst()||!name.equals(cursor.getString(0)))
                throw new java.io.IOException("Provider did not create the exact requested filename: "+name);
        }
        files.put(name,created);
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
        Uri source=profileFile(context,tree,name,false);
        Uri backup=backupFile(context,tree,name,false);
        return loadOne(context,source,backup);
    }
    static JSONObject profilePart(JSONObject combined)throws Exception{
        JSONObject part=new JSONObject(combined.toString());
        part.remove("reels");part.remove("unlinked_captures");
        part.put("version",4);
        return part;
    }
    static JSONObject reelPart(JSONObject combined)throws Exception{
        JSONObject part=new JSONObject().put("version",4).put("reels",combined.optJSONArray("reels")==null?new JSONArray():
                new JSONArray(combined.getJSONArray("reels").toString()));
        if(combined.optJSONArray("unlinked_captures")!=null)
            part.put("unlinked_captures",new JSONArray(combined.getJSONArray("unlinked_captures").toString()));
        return part;
    }
    static JSONObject combine(JSONObject profile,JSONObject reels)throws Exception{
        JSONObject result=new JSONObject(profile.toString());
        result.put("reels",new JSONArray(reels.getJSONArray("reels").toString()));
        if(reels.optJSONArray("unlinked_captures")!=null)
            result.put("unlinked_captures",new JSONArray(reels.getJSONArray("unlinked_captures").toString()));
        return result;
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
            if(loadWorkspaceCache(context,tree))return cache;
            migrateLayout(context,tree);
            LinkedHashMap<String,JSONObject> found=new LinkedHashMap<>();
            Uri folder=directory(context,tree,PROFILES_DIR);
            Map<String,Uri> files=listFiles(context,tree,folder);
            Uri reelsFolder=directory(context,tree,REELS_DIR);
            Map<String,Uri> reelFiles=listFiles(context,tree,reelsFolder);
            Uri backupsFolder=directory(context,tree,BACKUPS_DIR,false);
            Uri profileBackupFolder=backupsFolder==null?null:childIn(context,tree,
                    DocumentsContract.getDocumentId(backupsFolder),PROFILES_DIR,false,DocumentsContract.Document.MIME_TYPE_DIR);
            Uri reelBackupFolder=backupsFolder==null?null:childIn(context,tree,
                    DocumentsContract.getDocumentId(backupsFolder),REELS_DIR,false,DocumentsContract.Document.MIME_TYPE_DIR);
            Map<String,Uri> profileBackups=profileBackupFolder==null?java.util.Collections.emptyMap():listFiles(context,tree,profileBackupFolder);
            Map<String,Uri> reelBackups=reelBackupFolder==null?java.util.Collections.emptyMap():listFiles(context,tree,reelBackupFolder);
            List<String> names=new ArrayList<>();
            for(String name:files.keySet())if(isProfileName(name))names.add(name);
            names.sort(String::compareTo);
            for(String name:names){
                JSONObject profile=loadOne(context,files.get(name),profileBackups.get(name));
                String reelName=name.replaceFirst("^profile-","reels-");
                Uri reelSource=reelFiles.get(reelName);
                if(reelSource==null)throw new java.io.IOException("Missing reel document for "+name);
                JSONObject reels=loadOne(context,reelSource,reelBackups.get(reelName));
                JSONObject document=combine(profile,reels);
                JSONObject identity=document==null?null:document.optJSONObject("profile");
                if(identity==null)throw new java.io.IOException("Invalid profile document: "+name);
                String username=ProfileStore.normalizeUsername(identity.optString("username"));
                if(username.isEmpty()||!name.equals(PREFIX+username+".json"))throw new java.io.IOException("Profile identity disagrees with filename: "+name);
                found.put(username,document);
            }
            cache=found;loadedFolder=tree;profileCache=null;saveWorkspaceCache(context,tree,cache);return cache;
        }
    }
    private static void migrateLayout(Context context,Uri tree)throws Exception{
        ContentResolver resolver=context.getContentResolver();
        Map<String,Uri> rootFiles=listFiles(context,tree,tree);
        boolean pending=false;
        for(String name:rootFiles.keySet())if(name.startsWith(PREFIX)||name.equals("pipeline-ready.json")
                ||name.equals("unattributed-reels.json")){pending=true;break;}
        if(!pending)return;
        Uri profilesFolder=directory(context,tree,PROFILES_DIR),reelsFolder=directory(context,tree,REELS_DIR);
        Uri backupsFolder=directory(context,tree,BACKUPS_DIR);
        Uri profileBackupsFolder=childIn(context,tree,DocumentsContract.getDocumentId(backupsFolder),
                PROFILES_DIR,true,DocumentsContract.Document.MIME_TYPE_DIR);
        Uri reelBackupsFolder=childIn(context,tree,DocumentsContract.getDocumentId(backupsFolder),
                REELS_DIR,true,DocumentsContract.Document.MIME_TYPE_DIR);
        Map<String,Uri> profileFiles=listFiles(context,tree,profilesFolder);
        Map<String,Uri> reelFiles=listFiles(context,tree,reelsFolder);
        Map<String,Uri> profileBackups=listFiles(context,tree,profileBackupsFolder);
        Map<String,Uri> reelBackups=listFiles(context,tree,reelBackupsFolder);
        java.util.Set<String> consumed=new java.util.HashSet<>();
        for(Map.Entry<String,Uri> entry:rootFiles.entrySet()){
            String name=entry.getKey();
            if(!name.startsWith(PREFIX)||!name.endsWith(".json")||name.endsWith(".bak.json"))continue;
            String key=name.substring(PREFIX.length(),name.length()-5);
            if(!key.equals(ProfileStore.normalizeUsername(key)))continue;
            JSONObject saved=new JSONObject(new String(bytes(context,entry.getValue()),StandardCharsets.UTF_8));
            if(!key.equals(ProfileStore.normalizeUsername(saved.getJSONObject("profile").getString("username"))))
                throw new java.io.IOException("Profile identity disagrees with filename: "+name);
            String reelName=name.replaceFirst("^profile-","reels-");
            writeExact(context,getOrCreate(context,tree,profilesFolder,profileFiles,name),profilePart(saved));
            writeExact(context,getOrCreate(context,tree,reelsFolder,reelFiles,reelName),reelPart(saved));
            Uri oldBackup=rootFiles.get(name+".bak");
            if(oldBackup==null)oldBackup=rootFiles.get(name+".bak.json");
            if(oldBackup!=null){
                JSONObject previous=new JSONObject(new String(bytes(context,oldBackup),StandardCharsets.UTF_8));
                writeExact(context,getOrCreate(context,tree,profileBackupsFolder,profileBackups,name),profilePart(previous));
                writeExact(context,getOrCreate(context,tree,reelBackupsFolder,reelBackups,reelName),reelPart(previous));
                if(!DocumentsContract.deleteDocument(resolver,oldBackup))throw new java.io.IOException("Could not remove migrated backup for "+name);
            }
            if(!DocumentsContract.deleteDocument(resolver,entry.getValue()))throw new java.io.IOException("Could not remove migrated profile: "+name);
            consumed.add(name);
            if(oldBackup!=null)consumed.add(name+(rootFiles.get(name+".bak")!=null?".bak":".bak.json"));
        }
        Uri historicalFolder=childIn(context,tree,DocumentsContract.getDocumentId(backupsFolder),
                "legacy",true,DocumentsContract.Document.MIME_TYPE_DIR);
        Map<String,Uri> historicalFiles=listFiles(context,tree,historicalFolder);
        for(Map.Entry<String,Uri> entry:rootFiles.entrySet()){
            String name=entry.getKey();
            if(!name.startsWith(PREFIX)||consumed.contains(name))continue;
            byte[] original=bytes(context,entry.getValue());
            new JSONObject(new String(original,StandardCharsets.UTF_8));
            String archiveName=name+".archive.json";
            Uri archived=getOrCreate(context,tree,historicalFolder,historicalFiles,archiveName);
            try(OutputStream out=resolver.openOutputStream(archived,"rwt")){
                if(out==null)throw new java.io.IOException("Cannot archive "+name);
                out.write(original);out.flush();
            }
            if(!java.util.Arrays.equals(original,bytes(context,archived)))
                throw new java.io.IOException("Historical backup verification failed: "+name);
            if(!DocumentsContract.deleteDocument(resolver,entry.getValue()))
                throw new java.io.IOException("Could not remove archived backup: "+name);
        }
        migrateOtherFile(context,tree,rootFiles,"pipeline-ready.json",SYSTEM_DIR,"pipeline-ready.json");
        migrateOtherFile(context,tree,rootFiles,"unattributed-reels.json",UNATTRIBUTED_DIR,"reels.json");
    }
    private static void migrateOtherFile(Context context,Uri tree,Map<String,Uri> rootFiles,
                                         String oldName,String category,String newName)throws Exception{
        Uri old=rootFiles.get(oldName);
        if(old==null)return;
        JSONObject data=new JSONObject(new String(bytes(context,old),StandardCharsets.UTF_8));
        writeExact(context,categoryFile(context,tree,category,newName,true),data);
        if(!DocumentsContract.deleteDocument(context.getContentResolver(),old))
            throw new java.io.IOException("Could not remove migrated "+oldName);
    }
    private static void clearLegacyInputs(Context context,Uri tree)throws Exception{
        if(legacyArchived)return;
        for(String name:new String[]{"profiles.json","pending_reels.json","reels.json"}){
            Uri old=child(context,tree,name,false);
            if(old==null)continue;
            new JSONObject(new String(bytes(context,old),StandardCharsets.UTF_8));
            if(!DocumentsContract.deleteDocument(context.getContentResolver(),old))
                throw new java.io.IOException("Could not remove migrated input "+name);
        }
        legacyArchived=true;
    }
    private static void writeExact(Context context,Uri target,JSONObject document)throws Exception{
        byte[] next=(document.toString(2)+"\n").getBytes(StandardCharsets.UTF_8);
        try(OutputStream out=context.getContentResolver().openOutputStream(target,"rwt")){
            if(out==null)throw new java.io.IOException("Cannot write "+target);
            out.write(next);out.flush();
        }
        JSONObject verified=new JSONObject(new String(bytes(context,target),StandardCharsets.UTF_8));
        if(!verified.toString().equals(document.toString()))throw new java.io.IOException("Document verification failed: "+target);
    }
    private static JSONObject blank(Profile profile)throws Exception{
        return new JSONObject().put("version",3).put("profile",profile.toJson()).put("reels",new JSONArray());
    }
    private static void write(Context context,String username,JSONObject document)throws Exception{
        synchronized(LOCK){
            String key=ProfileStore.normalizeUsername(username);
            if(key.isEmpty())throw new java.io.IOException("Invalid profile identity");
            Uri tree=SharedReelDocuments.folder(context);
            String profileName=PREFIX+key+".json",reelName="reels-"+key+".json";
            JSONObject profile=profilePart(document),reels=reelPart(document);
            savePart(context,profileFile(context,tree,profileName,false),
                    profileFile(context,tree,profileName,true),profile);
            savePart(context,reelFile(context,tree,reelName,false),
                    reelFile(context,tree,reelName,true),reels);
            records(context).put(key,combine(profile,reels));
            profileCache=null;
            saveWorkspaceCache(context,tree,cache);
        }
    }
    private static void savePart(Context context,Uri old,Uri target,JSONObject next)throws Exception{
        if(old!=null){
            byte[] previous=bytes(context,old);
            JSONObject parsed=new JSONObject(new String(previous,StandardCharsets.UTF_8));
            if(parsed.toString().equals(next.toString()))return;
        }
        writeExact(context,target,next);
    }
    static List<Profile> profiles(Context context)throws Exception{
        synchronized(LOCK){
            Uri tree=SharedReelDocuments.folder(context);
            if(profileCache!=null&&tree.equals(loadedFolder))return new ArrayList<>(profileCache);
            if(cache!=null&&tree.equals(loadedFolder)){
                List<Profile> result=new ArrayList<>();
                for(JSONObject document:cache.values())result.add(Profile.fromJson(document.getJSONObject("profile")));
                profileCache=result;return new ArrayList<>(result);
            }
            List<Profile> result=new ArrayList<>();
            for(JSONObject data:records(context).values()){
                Profile profile=Profile.fromJson(data.getJSONObject("profile"));
                result.add(profile);
            }
            profileCache=result;loadedFolder=tree;return new ArrayList<>(result);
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
            Uri target=profileFile(context,tree,PREFIX+oldKey+".json",false);
            if(target==null||!DocumentsContract.deleteDocument(context.getContentResolver(),target)){
                Uri rollback=profileFile(context,tree,PREFIX+newKey+".json",false);
                if(rollback!=null&&DocumentsContract.deleteDocument(context.getContentResolver(),rollback))records(context).remove(newKey);
                throw new java.io.IOException("Old profile document could not be removed during rename");
            }
            Uri backup=backupFile(context,tree,PREFIX+oldKey+".json",false);
            if(backup!=null)DocumentsContract.deleteDocument(context.getContentResolver(),backup);
            Uri oldReels=reelFile(context,tree,"reels-"+oldKey+".json",false);
            if(oldReels!=null&&!DocumentsContract.deleteDocument(context.getContentResolver(),oldReels))
                throw new java.io.IOException("Old reel document could not be removed during rename");
            Uri oldReelBackup=reelBackupFile(context,tree,"reels-"+oldKey+".json",false);
            if(oldReelBackup!=null)DocumentsContract.deleteDocument(context.getContentResolver(),oldReelBackup);
            records(context).remove(oldKey);
            saveWorkspaceCache(context,tree,cache);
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
            if(!unlinkedCacheLoaded){
                unlinkedCache=readUnlinked(context,SharedReelDocuments.folder(context));
                unlinkedCacheLoaded=true;
            }
            for(int i=0;i<unlinkedCache.length();i++)result.add(Reel.fromJson(unlinkedCache.getJSONObject(i)));
            return result;
        }
    }
    static List<Reel> captures(Context context, String username) throws Exception {
        synchronized (LOCK) {
            List<Reel> result = new ArrayList<>();
            JSONObject document = records(context).get(ProfileStore.normalizeUsername(username));
            if (document == null) return result;
            JSONArray entries = document.optJSONArray("reels");
            if (entries != null) for (int i = 0; i < entries.length(); i++) {
                JSONObject saved = entries.getJSONObject(i).optJSONObject("capture");
                if (saved != null) result.add(Reel.fromJson(saved));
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
        Uri target=categoryFile(context,tree,UNATTRIBUTED_DIR,"reels.json",true);
        JSONObject root;
        try{root=new JSONObject(new String(bytes(context,target),StandardCharsets.UTF_8));}
        catch(Exception empty){root=new JSONObject().put("version",3).put("reels",new JSONArray());}
        root.getJSONArray("reels").put(capture.toJson());
        try(OutputStream out=context.getContentResolver().openOutputStream(target,"rwt")){
            if(out==null)throw new java.io.IOException("Cannot save unattributed reel");
            out.write((root.toString(2)+"\n").getBytes(StandardCharsets.UTF_8));out.flush();
        }
        JSONObject verified=new JSONObject(new String(bytes(context,target),StandardCharsets.UTF_8));
        unlinkedCache=new JSONArray(verified.getJSONArray("reels").toString());
        unlinkedCacheLoaded=true;
        saveWorkspaceCache(context,tree,cache);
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
