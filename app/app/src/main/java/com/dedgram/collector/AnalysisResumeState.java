package com.dedgram.collector;

import android.content.Context;
import org.json.JSONObject;
import java.io.IOException;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/** Saved observations are reused by verified account and URL, never by their old list position. */
final class AnalysisResumeState {
    final String username;
    final Profile profile;
    final Set<String> savedCodes = new LinkedHashSet<>();
    private final Map<String, Reel> saved = new LinkedHashMap<>();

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
