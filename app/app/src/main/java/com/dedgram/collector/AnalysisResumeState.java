package com.dedgram.collector;

import android.content.Context;
import org.json.JSONObject;
import java.io.IOException;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.ArrayList;
import org.json.JSONArray;
import java.util.Map;
import java.util.Set;

/** Ordered saved observations for entry/exit-verified resume blocks. */
final class AnalysisResumeState {
    final String username;
    final Profile profile;
    final Set<String> savedCodes = new LinkedHashSet<>();
    private final Map<String, Reel> saved = new LinkedHashMap<>();
    private final List<String> orderedUrls = new ArrayList<>();
    private final boolean verifySavedReelsIndividually;

    AnalysisResumeState(String username, Profile profile, List<Reel> reels) {
        this.username = ProfileStore.normalizeUsername(username);
        if (this.username.isEmpty()) throw new IllegalArgumentException("A resume needs a verified account");
        this.profile = profile;
        for (Reel reel : reels) {
            try {
                if (!this.username.equals(ProfileStore.normalizeUsername(reel.account))
                        || reel.urlError != null || !PendingReels.canonicalUrl(reel.url).equals(reel.url)
                        || !PendingReels.shortcode(reel.url).equals(reel.shortcode)) continue;
                savedCodes.add(reel.shortcode);
                saved.put(reel.url, reel);
            } catch (Exception invalid) { /* Unverified legacy identities require a fresh capture. */ }
        }
        // The last traversal order takes precedence over insertion order in imported inventories.
        Set<String> ordered = new LinkedHashSet<>();
        JSONObject checkpoint = profile == null ? null : profile.details.optJSONObject("complete_analysis");
        verifySavedReelsIndividually = checkpoint != null && checkpoint.optJSONObject("resume_error") != null;
        JSONArray codes = checkpoint == null ? null : checkpoint.optJSONArray("captured_shortcodes");
        if (codes != null) for (int i = 0; i < codes.length(); i++) {
            String code = codes.optString(i);
            if (code.matches("[A-Za-z0-9_-]+")) ordered.add("https://www.instagram.com/reel/" + code + "/");
            else ordered.add("unverified-position-" + i); // A hole ends a reusable block.
        }
        // Older checkpoints may contain only a prefix (or no order). Native capture times
        // preserve the capture sequence even when a desktop URL inventory was inserted backwards.
        List<Reel> chronological = new ArrayList<>(reels);
        chronological.sort((a, b) -> Long.compare(captureTime(a), captureTime(b)));
        for (Reel reel : chronological) {
            try { ordered.add(PendingReels.canonicalUrl(reel.url)); }
            catch (Exception invalid) { ordered.add("unverified-record-" + ordered.size()); }
        }
        orderedUrls.addAll(ordered);
    }

    private static long captureTime(Reel reel) {
        try { return Long.parseLong(reel.capturedAt); } catch (Exception invalid) { return 0; }
    }

    /** Includes the entry reel; never crosses a missing or incomplete saved capture. */
    List<Reel> blockFrom(String entryUrl, String owner) {
        List<Reel> result = new ArrayList<>();
        // A failed boundary check makes the saved order unreliable on the next run.
        if (verifySavedReelsIndividually || !username.equals(ProfileStore.normalizeUsername(owner))) return result;
        int start = orderedUrls.indexOf(entryUrl);
        if (start < 0) return result;
        for (int i = start; i < orderedUrls.size(); i++) {
            Reel reel = reusable(orderedUrls.get(i), owner);
            if (reel == null) break;
            result.add(reel);
        }
        return result;
    }

    static AnalysisResumeState load(Context context, String username) throws Exception {
        username = ProfileStore.normalizeUsername(username);
        Profile savedProfile = null;
        for (Profile profile : ProfileStore.read(context)) {
            if (username.equals(profile.normalizedUsername)) savedProfile = profile;
        }
        String error = ProfileStore.lastReadError();
        if (error != null) throw new IOException(error);
        return new AnalysisResumeState(username, savedProfile, ReelStore.readForProfile(context, username));
    }

    boolean hasCompleteProfile() {
        if (profile == null || !username.equals(profile.normalizedUsername)) return false;
        JSONObject details = profile.details;
        if (!"complete".equals(details.optString("capture_status"))
                || details.optString("fetched_at").isEmpty() || !details.isNull("navigation_error")) return false;
        JSONObject availability = details.optJSONObject("field_availability");
        if (availability == null) return false;
        for (String field : ProfileCaptureRecord.FIELDS) {
            JSONObject evidence = availability.optJSONObject(field);
            String status = evidence == null ? "" : evidence.optString("status");
            if ((!"available".equals(status) && !"not_shown".equals(status)) || !evidence.isNull("error")) return false;
        }
        return true;
    }

    Reel reusable(String verifiedUrl, String owner) {
        if (!username.equals(ProfileStore.normalizeUsername(owner))) return null;
        Reel reel = saved.get(verifiedUrl);
        // Failed/partial captures (including retained older fields) must be attempted again.
        return reel != null && !reel.capturedAt.isEmpty()
                && "collected".equals(PendingReels.outcome(reel)) ? reel : null;
    }
}
