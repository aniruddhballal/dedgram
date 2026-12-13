package com.dedgram.collector;

import android.view.accessibility.AccessibilityNodeInfo;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Reads reel details from the active Instagram reel UI only. */
public final class ReelAccessibilityExtractor {
    private static final Pattern URL_PATTERN = Pattern.compile(
            "instagram\\.com/(?:reel|reels)/([A-Za-z0-9_-]+)", Pattern.CASE_INSENSITIVE);
    private static final Pattern DATE_PATTERN = Pattern.compile(
            "(?i)^(?:[0-9]{1,2}(?:st|nd|rd|th)?\\s+(?:January|February|March|April|May|June|July|August|September|October|November|December)(?:,?\\s+[0-9]{4})?|"
            + "(?:January|February|March|April|May|June|July|August|September|October|November|December)\\s+[0-9]{1,2}(?:,?\\s+[0-9]{4})?|"
            + "[0-9]+\\s*(?:s|m|h|d|w|seconds?|minutes?|hours?|days?|weeks?|months?|years?)(?:\\s+ago)?|yesterday|today|just now)$");
    private static final Pattern COUNT_PATTERN = Pattern.compile(
            "(?i)^\\s*([0-9][0-9,.]*)(?:\\s*)([KMB])?\\s*$");
    private static final Pattern EMBEDDED_COUNT_PATTERN = Pattern.compile(
            "(?i)(?:number is|reposted|reshare number is|save number is)\\s*([0-9][0-9,.]*)(?:\\s*)([KMB])?");
    private static final String[] MONTHS = {
            "january", "february", "march", "april", "may", "june", "july",
            "august", "september", "october", "november", "december"
    };

    private ReelAccessibilityExtractor() {}

    public static Snapshot snapshot(AccessibilityNodeInfo root) {
        List<Entry> entries = new ArrayList<>();
        android.graphics.Rect viewport = new android.graphics.Rect();
        if (root != null) root.getBoundsInScreen(viewport);
        collect(root, entries, viewport);
        return new Snapshot(entries);
    }

    public static final class Snapshot {
        private final List<Entry> entries;

        private Snapshot(List<Entry> entries) {
            this.entries = entries;
        }

        public boolean isLikelyReel() {
            return findLabel("repost") >= 0 && (findLabel("share") >= 0 || findLabel("save") >= 0);
        }

        public boolean hasLikesAndPlaysSheet() {
            return indexContaining("likes and plays") >= 0 || indexContaining("reactions and plays") >= 0;
        }

        public Long metric(String label) {
            return countAfter(label, 10);
        }

        /** An intact action strip with no count node between adjacent controls.
         * A present but unreadable count is never evidence of unavailability. */
        public String absentCountControl(String label) {
            if (!isLikelyReel() || hasCaptionSheet() || hasLikesAndPlaysSheet() || queueIssue()!=null) return null;
            String expected = label.equals("comment") ? ":id/comment_button"
                    : label.equals("share") ? ":id/direct_share_button"
                    : label.equals("save") ? ":id/save_button" : "";
            if (expected.isEmpty() && !label.equals("repost")) return null;
            for (int i=0; i<entries.size(); i++) {
                Entry action=entries.get(i);
                boolean matches=expected.isEmpty() ? action.display().equalsIgnoreCase("Repost")
                        : String.valueOf(action.node.getViewIdResourceName()).endsWith(expected);
                if (!matches || !action.display().equalsIgnoreCase(label)) continue;
                for (int j=i+1; j<entries.size(); j++) {
                    Entry following=entries.get(j);
                    if (following.display().isEmpty()) {
                        // Even an empty count node can be a loading placeholder.
                        if (following.node.getViewIdResourceName()!=null) return null;
                        continue;
                    }
                    String next=following.display().trim();
                    boolean boundary=isActionLabel(next) || next.equalsIgnoreCase("More");
                    if (!boundary) return null;
                    String expectedNext=label.equals("comment")?"Repost":label.equals("repost")?"Share":label.equals("share")?"Save":"More";
                    return next.equalsIgnoreCase(expectedNext) ? "visible_"+label+"_control_without_count_before_"+expectedNext.toLowerCase(Locale.ROOT) : null;
                }
            }
            return null;
        }

        public Long playsFromSheet() {
            for (Entry e : entries) if (String.valueOf(e.node.getViewIdResourceName()).endsWith(":id/video_view_count_text")) return parseCount(e.text());
            int title = indexContaining("likes and plays");
            if (title < 0) title = indexContaining("reactions and plays");
            if (title < 0) return null;
            for (Entry e : entries) {
                Matcher count = Pattern.compile("(?i)^([0-9][0-9,.]*\\s*[KMB]?)\\s+(?:views|plays)$").matcher(e.description.trim());
                if (count.matches()) return parseCount(count.group(1));
            }
            return null;
        }

        public boolean hasBlockingSessionGate() {
            for(Entry entry:entries)if(entry.display().toLowerCase(Locale.ROOT).matches(".*(?:log in to continue|log in or sign up|login required|security checkpoint|checkpoint_required).*"))return true;
            return false;
        }

        public String queueIssue() {
            // Throttling takes priority even when a warning is also present.
            for (Entry e : entries) {
                String t=e.display().trim().toLowerCase(Locale.ROOT).replace("\u2019", "'");
                if(t.contains("this action could not be completed")||t.contains("this action couldn't be completed")||t.contains("could not complete this action")||t.contains("couldn't complete this action")||t.matches(".*(?:http\\s*429|429.*too many requests|too many requests|please wait a few minutes|try again later).*"))return "rate_limited";
            }
            for (Entry e : entries) {
                String t=e.display().trim().toLowerCase(Locale.ROOT).replace("\u2019", "'").replaceAll("[.!]+$", "");
                if(t.matches(".*(?:age.restricted content|confirm your age|verify your age|sensitive content warning|security checkpoint|log in to continue).*" )||t.equals("sensitive content"))return "needs_review";
                if(t.equals("sorry, this page isn't available")||t.equals("this page isn't available")||t.equals("this reel is unavailable")||t.equals("this content isn't available right now")||t.equals("page isn't available"))return "deleted";
            }
            return null;
        }

        boolean isDismissibleSensitiveWarning() {
            boolean sensitive = false;
            for (Entry e : entries) {
                String text = e.display().trim().toLowerCase(Locale.ROOT);
                if (text.matches(".*(?:confirm your age|verify your age|age.restricted|log in|login required|security checkpoint|checkpoint_required|too many requests|http\\s*429).*")) return false;
                if (text.equals("sensitive content") || text.equals("sensitive content warning")) sensitive = true;
            }
            return sensitive && "needs_review".equals(queueIssue());
        }

        /** Confirms the interstitial through Instagram's labeled action in either layout. */
        public boolean continueSensitiveReel() {
            if (!isDismissibleSensitiveWarning()) return false;
            for (Entry e : entries) {
                if ((e.text.trim().equalsIgnoreCase("See reel") || e.description.trim().equalsIgnoreCase("See reel")) && click(e)) return true;
            }
            return false;
        }

        public boolean noCommentsYet() { return indexContaining("no comments yet") >= 0; }
        public boolean likesHidden() { return indexContaining("can see the total number of likes") >= 0; }
        public boolean hasCaptionSheet() {
            for (Entry e : entries) if (String.valueOf(e.node.getViewIdResourceName()).endsWith(":id/layout_container_bottom_sheet")) return !hasLikesAndPlaysSheet();
            return false;
        }

        public String account() {
            for (Entry entry : entries) {
                String id = String.valueOf(entry.node.getViewIdResourceName());
                if (id.contains("username") && !entry.text().isEmpty()) return entry.text().replace("@", "").replace("\u00a0", " ").trim();
            }
            for (Entry entry : entries) {
                String value = entry.text().trim();
                if (value.startsWith("@")) value = value.substring(1);
                String normalized = ProfileStore.normalizeUsername(value);
                if (!normalized.isEmpty() && !isCommonUiWord(normalized)) return normalized;
            }
            return "";
        }

        public String shortcode() {
            for (Entry entry : entries) {
                Matcher matcher = URL_PATTERN.matcher(entry.display());
                if (matcher.find()) return matcher.group(1);
            }
            return "";
        }

        public String datePosted() {
            for (Entry entry : entries) {
                Matcher matcher = DATE_PATTERN.matcher(entry.display());
                if (matcher.matches()) return entry.display().trim();
            }
            return "";
        }

        public String caption() {
            for (Entry entry : entries) if (entry.description.contains(" said ")) return entry.text().trim();
            for (Entry entry : entries) {
                String id = String.valueOf(entry.node.getViewIdResourceName());
                String text = entry.text().trim();
                if (entry.node.isClickable() && (id.equals("null") || id.isEmpty())
                        && (text.endsWith("\u2026") || text.endsWith("...")) && isCaptionCandidate(text)) return text;
            }
            for (Entry entry : entries) {
                String id = String.valueOf(entry.node.getViewIdResourceName());
                if (id.contains("caption") && !entry.text().trim().isEmpty() && !DATE_PATTERN.matcher(entry.text().trim()).matches()) return entry.text().trim();
            }
            Entry best = null;
            int bestScore = 0;
            for (Entry entry : entries) {
                String value = entry.text().trim();
                if (!isCaptionCandidate(value)) continue;
                int score = value.length();
                if (containsCaptionSignal(value)) score += 1000;
                if (score > bestScore) {
                    bestScore = score;
                    best = entry;
                }
            }
            return best == null ? "" : best.text().trim();
        }

        public boolean captionLooksTruncated() {
            String caption = caption();
            return caption.endsWith("...") || caption.endsWith("…") || caption.contains("…");
        }

        private int findLabel(String label) {
            String wanted = label.toLowerCase(Locale.ROOT);
            for (int index = 0; index < entries.size(); index++) {
                String value = entries.get(index).display().trim().toLowerCase(Locale.ROOT);
                if (value.equals(wanted) || value.startsWith(wanted + ",") || value.startsWith(wanted + " ")) return index;
            }
            return -1;
        }

        private int indexContaining(String value) {
            String wanted = value.toLowerCase(Locale.ROOT);
            for (int index = 0; index < entries.size(); index++) {
                if (entries.get(index).display().toLowerCase(Locale.ROOT).contains(wanted)) return index;
            }
            return -1;
        }

        private Long countAfter(String label, int maxDistance) {
            int start = findLabel(label);
            if (start < 0) return null;
            for (int index = start; index < entries.size() && index <= start + maxDistance; index++) {
                Long count = parseCount(entries.get(index).display());
                if (count != null) return count;
                if (index > start && isActionLabel(entries.get(index).display())) break;
            }
            return null;
        }
    }

    private static boolean isActionLabel(String text) {
        return text.toLowerCase(Locale.ROOT).matches("(?:like|unlike|comment|repost|share|save)(?:,.*)?");
    }

    public static boolean dismissSheet(AccessibilityNodeInfo root) {
        if (root == null || !isInstagramNode(root)) return false;
        if (dismissNode(root)) return true;
        Snapshot s = snapshot(root);
        for (Entry e : s.entries) {
            String id = String.valueOf(e.node.getViewIdResourceName());
            if ((id.endsWith(":id/background_dimmer") || e.description.equalsIgnoreCase("Dismiss")
                    || e.description.equalsIgnoreCase("Close")) && click(e)) return true;
        }
        return false;
    }

    private static boolean dismissNode(AccessibilityNodeInfo node) {
        if (!isInstagramNode(node) || !node.isVisibleToUser()) return false;
        if (node.getActionList().contains(AccessibilityNodeInfo.AccessibilityAction.ACTION_DISMISS)
                && node.performAction(AccessibilityNodeInfo.ACTION_DISMISS)) return true;
        for (int i = 0; i < node.getChildCount(); i++) {
            AccessibilityNodeInfo child = node.getChild(i); if (child == null) continue;
            boolean dismissed = dismissNode(child); child.recycle(); if (dismissed) return true;
        }
        return false;
    }

    public static boolean clickCaption(AccessibilityNodeInfo root) {
        if (root == null || !isInstagramNode(root)) return false;
        Snapshot s = snapshot(root);
        for (Entry e : s.entries) {
            String id = String.valueOf(e.node.getViewIdResourceName());
            // Only open Instagram's explicit caption expander. Never click a generic
            // caption/audio/title container: those are navigable links in the reel UI.
            if (id.endsWith(":id/clips_caption_component") && e.node.isClickable() && click(e)) return true;
            if (e.description.equalsIgnoreCase("See more") && click(e)) return true;
        }
        String caption = s.caption();
        for (Entry e : s.entries) {
            if (!caption.isEmpty() && e.node.isClickable() && e.description.equals(caption)
                    && !looksLikeNavigableMedia(e.description) && click(e)) return true;
        }
        return false;
    }

    private static boolean looksLikeNavigableMedia(String text) {
        String value = text == null ? "" : text.toLowerCase(Locale.ROOT);
        return value.matches(".*(?:use audio|original audio|\baudio\b|sound by|reel by .*double-tap|double-tap to play).*" );
    }

    public static boolean scrollCaption(AccessibilityNodeInfo root) {
        if (root == null || !isInstagramNode(root)) return false;
        String id = String.valueOf(root.getViewIdResourceName()).toLowerCase(Locale.ROOT);
        if (root.isScrollable() && (id.contains("caption") || id.contains("description") || id.endsWith(":id/sticky_header_list")))
            return root.performAction(AccessibilityNodeInfo.ACTION_SCROLL_FORWARD);
        for (int i = 0; i < root.getChildCount(); i++) {
            AccessibilityNodeInfo child = root.getChild(i);
            if (child == null) continue;
            boolean result = scrollCaption(child); child.recycle(); if (result) return true;
        }
        return false;
    }

    public static boolean clickLikesCount(AccessibilityNodeInfo root) {
        if (root == null || !CaptureSession.INSTAGRAM_PACKAGE.contentEquals(
                root.getPackageName() == null ? "" : root.getPackageName())) return false;
        Snapshot snapshot = snapshot(root);
        for (Entry e : snapshot.entries) if (String.valueOf(e.node.getViewIdResourceName()).endsWith(":id/like_count")) return click(e);
        int label = snapshot.findLabel("like");
        if (label < 0) return false;
        for (int index = label + 1; index < snapshot.entries.size() && index <= label + 8; index++) {
            Entry entry = snapshot.entries.get(index);
            String description = entry.display().toLowerCase(Locale.ROOT);
            if (isActionLabel(description)) break;
            if (parseCount(entry.display()) == null && !description.contains("like number")
                    && !description.contains("view likes")) continue;
            return click(entry);
        }
        return false;
    }

    private static boolean click(Entry entry) {
        if (!isInstagramNode(entry.node) || !entry.node.isVisibleToUser()) return false;
        return entry.node.isClickable() && entry.node.performAction(AccessibilityNodeInfo.ACTION_CLICK);
    }

    private static boolean isInstagramNode(AccessibilityNodeInfo node) {
        return CaptureSession.INSTAGRAM_PACKAGE.equals(String.valueOf(node.getPackageName()));
    }

    private static void collect(AccessibilityNodeInfo node, List<Entry> entries, android.graphics.Rect viewport) {
        if (node == null || !node.isVisibleToUser()) return;
        android.graphics.Rect bounds = new android.graphics.Rect(); node.getBoundsInScreen(bounds);
        if (!viewport.isEmpty() && !bounds.isEmpty() && !android.graphics.Rect.intersects(viewport, bounds)) return;
        String text = node.getText() == null ? "" : node.getText().toString();
        String description = node.getContentDescription() == null ? "" : node.getContentDescription().toString();
        if (!text.trim().isEmpty() || !description.trim().isEmpty() || node.getViewIdResourceName() != null) entries.add(new Entry(node, text, description));
        for (int index = 0; index < node.getChildCount(); index++) collect(node.getChild(index), entries, viewport);
    }

    private static Long parseCount(String value) {
        if (value == null) return null;
        String normalized = value.replace("\u00a0", " ").trim();
        Matcher matcher = COUNT_PATTERN.matcher(normalized);
        if (!matcher.matches()) {
            matcher = EMBEDDED_COUNT_PATTERN.matcher(normalized);
            if (!matcher.find()) return null;
        }
        try {
            double number = Double.parseDouble(matcher.group(1).replace(",", ""));
            String suffix = matcher.group(2);
            if (suffix != null) {
                if (suffix.equalsIgnoreCase("K")) number *= 1000d;
                else if (suffix.equalsIgnoreCase("M")) number *= 1000000d;
                else if (suffix.equalsIgnoreCase("B")) number *= 1000000000d;
            }
            return Math.round(number);
        } catch (NumberFormatException ignored) {
            return null;
        }
    }

    private static boolean isCaptionCandidate(String value) {
        if (value.length() < 3 || value.length() > 10000) return false;
        String lower = value.toLowerCase(Locale.ROOT);
        String[] excluded = {"add comment", "what do you think", "see translation", "follow", "try it",
                "likes and plays", "liked by", "video player", "adjust volume", "press to play",
                "reel by ", "double-tap", "followed by", "reels navigation", "navigate to", "ai-generated profile", "instagram.com"};
        for (String item : excluded) if (lower.contains(item)) return false;
        if (lower.contains("profile picture of ")) return false;
        if (parseCount(value) != null) return false;
        return true;
    }

    private static boolean containsCaptionSignal(String value) {
        for (int index = 0; index < value.length(); index++) {
            char character = value.charAt(index);
            if (character >= 0x3000 || character == '#' || character == '@' || character == '\n') return true;
        }
        return false;
    }

    private static boolean isCommonUiWord(String value) {
        if (value.equals("reels") || value.equals("instagram") || value.equals("video")) return true;
        for (String month : MONTHS) if (value.equals(month)) return true;
        return false;
    }

    private static final class Entry {
        private final AccessibilityNodeInfo node;
        private final String text;
        private final String description;

        private Entry(AccessibilityNodeInfo node, String text, String description) {
            this.node = node;
            this.text = text;
            this.description = description;
        }

        private String text() { return text.isEmpty() ? description : text; }
        private String display() { return text.isEmpty() ? description : text; }
    }
}
