package com.dedgram.collector;

import android.view.accessibility.AccessibilityNodeInfo;
import android.graphics.Rect;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Only canonical destinations survive; share parameters and clipboard prose are never stored. */
public final class ReelLink {
    private ReelLink() {}
    public static String canonical(String text) throws Exception {
        Matcher links=Pattern.compile("https://(?:www\\.)?instagram\\.com/[^\\s<>\"']+",Pattern.CASE_INSENSITIVE).matcher(text==null?"":text);
        String result=null;
        while(links.find()){
            String candidate=PendingReels.canonicalUrl(links.group());
            if(result!=null && !result.equals(candidate))throw new Exception("Copied text contains different reel links.");
            result=candidate;
        }
        if(result==null)throw new Exception("Copy link did not expose a valid Instagram reel URL.");
        return result;
    }
    public static String fingerprint(AccessibilityNodeInfo root){
        ReelAccessibilityExtractor.Snapshot s=ReelAccessibilityExtractor.snapshot(root);
        return s.isLikelyReel() && !s.hasCaptionSheet() && !s.hasLikesAndPlaysSheet()
                ? s.account()+"\n"+s.caption()+"\n"+s.metric("like")+"\n"+s.metric("comment"):"";
    }
    public static boolean isAd(AccessibilityNodeInfo root){
        String id=String.valueOf(root.getViewIdResourceName());
        if((id.endsWith(":id/clips_video_container") || id.endsWith(":id/clips_media_component"))
                && String.valueOf(root.getContentDescription()).startsWith("Sponsored Reel by "))return true;
        for(int i=0;i<root.getChildCount();i++){
            AccessibilityNodeInfo child=root.getChild(i);
            if(child!=null){boolean ad=isAd(child);child.recycle();if(ad)return true;}
        }
        return false;
    }
    public static boolean hasCopy(AccessibilityNodeInfo root){return control(root,"button","Copy link",false) || control(root,"label","Copy link",false);}
    /** Activate Copy link itself, or its tightly bounded tile when Instagram exposes only a label. */
    public static boolean copy(AccessibilityNodeInfo root){
        if(control(root,"button","Copy link",true) || control(root,"label","Copy link",true))return true;
        AccessibilityNodeInfo label=findCopyNode(root);
        if(label==null)return false;
        AccessibilityNodeInfo ancestor=label.getParent();
        Rect labelBounds=new Rect();label.getBoundsInScreen(labelBounds);
        while(ancestor!=null){
            if(isExternalShareRow(ancestor)){ancestor.recycle();break;}
            if(inExternalShareRow(ancestor) && safeCopyTile(ancestor,labelBounds)
                    && ancestor.performAction(AccessibilityNodeInfo.ACTION_CLICK)){
                android.util.Log.i("dedgramAnalysis","Activated the verified Copy link tile container.");
                ancestor.recycle();label.recycle();return true;
            }
            AccessibilityNodeInfo next=ancestor.getParent();ancestor.recycle();ancestor=next;
        }
        label.recycle();return false;
    }
    private static AccessibilityNodeInfo findCopyNode(AccessibilityNodeInfo root){
        if(isCopyNode(root))return AccessibilityNodeInfo.obtain(root);
        for(int i=0;i<root.getChildCount();i++){AccessibilityNodeInfo child=root.getChild(i);if(child!=null){AccessibilityNodeInfo found=findCopyNode(child);child.recycle();if(found!=null)return found;}}
        return null;
    }
    private static boolean isCopyNode(AccessibilityNodeInfo node){
        String id=String.valueOf(node.getViewIdResourceName());
        return node.isVisibleToUser() && (id.endsWith(":id/button")||id.endsWith(":id/label"))
                && ("Copy link".equalsIgnoreCase(String.valueOf(node.getText()))||"Copy link".equalsIgnoreCase(String.valueOf(node.getContentDescription())));
    }
    private static boolean isExternalShareRow(AccessibilityNodeInfo node){return "com.instagram.android:id/direct_external_reshare_row".equals(node.getViewIdResourceName());}
    private static boolean inExternalShareRow(AccessibilityNodeInfo node){
        if(isExternalShareRow(node))return true;AccessibilityNodeInfo parent=node.getParent();
        while(parent!=null){boolean row=isExternalShareRow(parent);AccessibilityNodeInfo next=parent.getParent();parent.recycle();if(row){if(next!=null)next.recycle();return true;}parent=next;}
        return false;
    }
    private static boolean safeCopyTile(AccessibilityNodeInfo node,Rect labelBounds){
        if(!node.isVisibleToUser()||!node.isClickable()||!onlyCopyLabels(node)||isExternalShareRow(node))return false;
        Rect bounds=new Rect();node.getBoundsInScreen(bounds);if(labelBounds.isEmpty()||bounds.isEmpty())return false;
        return bounds.contains(labelBounds) && bounds.width()<=labelBounds.width()*3 && bounds.height()<=labelBounds.height()*3;
    }
    private static boolean onlyCopyLabels(AccessibilityNodeInfo root){
        for(CharSequence value:new CharSequence[]{root.getText(),root.getContentDescription()}){
            if(value!=null&&!value.toString().trim().isEmpty()&&!"Copy link".equalsIgnoreCase(value.toString().trim()))return false;
        }
        for(int i=0;i<root.getChildCount();i++){AccessibilityNodeInfo child=root.getChild(i);if(child!=null){boolean safe=onlyCopyLabels(child);child.recycle();if(!safe)return false;}}
        return true;
    }
    /** Instagram keeps Copy link in a horizontal action row that may start offscreen. */
    public static boolean scrollShareActions(AccessibilityNodeInfo root,boolean forward){
        if("com.instagram.android:id/direct_external_reshare_row".equals(root.getViewIdResourceName())
                && root.isVisibleToUser() && root.isScrollable())
            return root.performAction(forward?AccessibilityNodeInfo.ACTION_SCROLL_FORWARD:AccessibilityNodeInfo.ACTION_SCROLL_BACKWARD);
        for(int i=0;i<root.getChildCount();i++){
            AccessibilityNodeInfo child=root.getChild(i);
            if(child!=null){boolean moved=scrollShareActions(child,forward);child.recycle();if(moved)return true;}
        }
        return false;
    }
    public static boolean share(AccessibilityNodeInfo root){return control(root,"direct_share_button","Share",true);}
    /** Instagram may gate sharing a sensitive reel behind a confirmation sheet. */
    public static boolean hasShareAnyway(AccessibilityNodeInfo root){return textControl(root,"Share Anyway",false);}
    public static boolean shareAnyway(AccessibilityNodeInfo root){return textControl(root,"Share Anyway",true);}
    public static boolean dismiss(AccessibilityNodeInfo root){return control(root,"background_dimmer","Dismiss",true);}
    public static boolean hasShareSheet(AccessibilityNodeInfo root){return control(root,"background_dimmer","Dismiss",false);}
    private static boolean control(AccessibilityNodeInfo root,String id,String label,boolean click){
        if(("com.instagram.android:id/"+id).equals(root.getViewIdResourceName()) && root.isVisibleToUser()
                && (label.equalsIgnoreCase(String.valueOf(root.getText())) || label.equalsIgnoreCase(String.valueOf(root.getContentDescription())))){
                boolean result=!click || root.performAction(AccessibilityNodeInfo.ACTION_CLICK);
                if(result)return true;
        }
        for(int i=0;i<root.getChildCount();i++){
            AccessibilityNodeInfo child=root.getChild(i);
            if(child!=null){boolean result=control(child,id,label,click);child.recycle();if(result)return true;}
        }
        return false;
    }
    private static boolean textControl(AccessibilityNodeInfo root,String label,boolean click){
        if(root.isVisibleToUser() && root.isClickable()
                && (label.equalsIgnoreCase(String.valueOf(root.getText()))
                || label.equalsIgnoreCase(String.valueOf(root.getContentDescription()))))
            return !click || root.performAction(AccessibilityNodeInfo.ACTION_CLICK);
        for(int i=0;i<root.getChildCount();i++){
            AccessibilityNodeInfo child=root.getChild(i);
            if(child!=null){boolean result=textControl(child,label,click);child.recycle();if(result)return true;}
        }
        return false;
    }
}
