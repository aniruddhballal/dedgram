package com.dedgram.collector;

import org.json.*;
import java.net.URI;
import java.util.*;

/** Lossless queue document model. Only null-status entries are eligible. */
public final class PendingReels {
    public final JSONObject document;
    public final JSONArray reels;
    public PendingReels(String json) throws JSONException {
        Object parsed = new JSONTokener(json).nextValue();
        document = parsed instanceof JSONArray ? new JSONObject().put("version",1).put("reels",parsed) : (JSONObject)parsed;
        reels = document.getJSONArray("reels");
        Set<String> seen = new HashSet<>();
        for (int i=0;i<reels.length();i++) {
            JSONObject entry=reels.getJSONObject(i);
            String url=canonicalUrl(entry.getString("url"));
            if (!seen.add(url)) throw new JSONException("Duplicate reel URL: "+url);
            String status=entry.isNull("status")?null:entry.getString("status");
            if (status!=null && !Arrays.asList("collected","partial","failed","deleted","needs_review","rate_limited").contains(status)) throw new JSONException("Unknown queue status: "+status);
        }
    }
    public static String canonicalUrl(String input) throws JSONException {
        try {
            URI u=new URI(input.trim());String host=u.getHost();
            if (!"https".equalsIgnoreCase(u.getScheme()) || !("instagram.com".equalsIgnoreCase(host)||"www.instagram.com".equalsIgnoreCase(host)) || u.getUserInfo()!=null || u.getPort()!=-1) throw new Exception();
            java.util.regex.Matcher m=java.util.regex.Pattern.compile("^/(?:reel|reels|p)/([A-Za-z0-9_-]+)/?$").matcher(u.getPath());
            if(!m.matches())throw new Exception();
            return "https://www.instagram.com/reel/"+m.group(1)+"/";
        }catch(Exception e){throw new JSONException("Expected an Instagram reel URL: "+input);}
    }
    public static String shortcode(String url) throws JSONException {String[] p=canonicalUrl(url).split("/");return p[p.length-1];}
    /** Merge laptop-discovered URLs without resetting a phone result or losing queue metadata. */
    public int mergeDiscovered(JSONArray incoming) throws JSONException {
        Set<String> seen = new HashSet<>();
        for (int i = 0; i < reels.length(); i++) seen.add(shortcode(reels.getJSONObject(i).getString("url")));
        JSONArray additions = new JSONArray();
        int added = 0;
        for (int i = 0; i < incoming.length(); i++) {
            JSONObject candidate = incoming.getJSONObject(i);
            String url = canonicalUrl(candidate.getString("url"));
            String code = shortcode(url);
            if (!seen.add(code)) continue;
            String owner = ProfileStore.normalizeUsername(candidate.optString("username", candidate.optString("account", "")));
            if (owner.isEmpty()) throw new JSONException("Reel " + code + " has no valid profile username");
            JSONObject entry = new JSONObject(candidate.toString());
            entry.put("url", url).put("username", owner).put("status", JSONObject.NULL);
            entry.remove("detail"); entry.remove("captured_at"); entry.remove("updated_at");
            additions.put(entry);
            added++;
        }
        for (int i = 0; i < additions.length(); i++) reels.put(additions.getJSONObject(i));
        return added;
    }
    public int done(){int n=0;for(int i=0;i<reels.length();i++)if(!reels.optJSONObject(i).isNull("status"))n++;return n;}
    public JSONObject next(){
        return next(Collections.emptySet());
    }
    JSONObject next(Set<String> skippedOwners){
        JSONArray selected=document.optJSONArray("active_profiles");
        if(selected!=null){
            for(int ownerIndex=0;ownerIndex<selected.length();ownerIndex++){
                String owner=ProfileStore.normalizeUsername(selected.optString(ownerIndex));
                if(skippedOwners.contains(owner))continue;
                for(int i=0;i<reels.length();i++){
                    JSONObject entry=reels.optJSONObject(i);
                    if(entry!=null && entry.isNull("status") && owner.equals(ProfileStore.normalizeUsername(entry.optString("expected_account",entry.optString("username","")))))return entry;
                }
            }
            return null;
        }
        for(int i=0;i<reels.length();i++){
            JSONObject e=reels.optJSONObject(i);
            String owner=ProfileStore.normalizeUsername(e.optString("expected_account",e.optString("username","")));
            if(e.isNull("status")&&!skippedOwners.contains(owner))return e;
        }
        return null;
    }
    public void selectProfiles(List<String> owners)throws JSONException{
        if(owners==null){document.remove("active_profiles");return;}
        JSONArray selected=new JSONArray();Set<String> seen=new HashSet<>();
        for(String name:owners){String key=ProfileStore.normalizeUsername(name);if(key.isEmpty())throw new JSONException("Invalid selected profile: "+name);if(seen.add(key))selected.put(key);}
        document.put("active_profiles",selected);
    }
    public void result(String url,String status,String detail,String capturedAt) throws JSONException {
        for(int i=0;i<reels.length();i++){JSONObject e=reels.getJSONObject(i);if(canonicalUrl(e.getString("url")).equals(canonicalUrl(url))){
            e.put("status",status).put("updated_at",System.currentTimeMillis()).put("detail",detail==null?JSONObject.NULL:detail).put("captured_at",capturedAt==null?JSONObject.NULL:capturedAt);return;}}
        throw new JSONException("Active URL was removed from queue");
    }
    public static String outcome(Reel r){
        return r.hasErrors() || !r.captionExpanded || r.caption.isEmpty() || r.datePosted.isEmpty()
            || r.viewsOrPlays==null || (r.comments==null&&!r.metricNotExposed("comments")) || (r.likes==null&&!"owner_only".equals(r.likesAvailability))
            || (r.shares==null&&!r.metricNotExposed("shares")) || (r.reposts==null&&!r.metricNotExposed("reposts"))
            || (r.saves==null&&!r.metricNotExposed("saves")) ? "partial" : "collected";
    }
}
