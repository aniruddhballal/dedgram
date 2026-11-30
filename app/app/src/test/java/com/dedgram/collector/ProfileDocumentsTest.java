package com.dedgram.collector;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;

import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 28)
public final class ProfileDocumentsTest {
    @Test public void splitKeepsProfileEvidenceAndReelCapturesSeparate() throws Exception {
        JSONObject combined = new JSONObject()
                .put("version", 3)
                .put("profile", new JSONObject().put("username", "example"))
                .put("future_profile_field", "keep")
                .put("reels", new JSONArray().put(new JSONObject().put("url", "https://www.instagram.com/reel/ABC/")
                        .put("capture", new JSONObject().put("caption", "saved"))))
                .put("unlinked_captures", new JSONArray().put(new JSONObject().put("caption", "unmatched")));

        JSONObject profile = ProfileDocuments.profilePart(combined);
        JSONObject reels = ProfileDocuments.reelPart(combined);
        assertFalse(profile.has("reels"));
        assertFalse(profile.has("unlinked_captures"));
        assertFalse(reels.has("profile"));
        assertEquals("keep", profile.getString("future_profile_field"));
        assertEquals("saved", reels.getJSONArray("reels").getJSONObject(0)
                .getJSONObject("capture").getString("caption"));

        JSONObject restored = ProfileDocuments.combine(profile, reels);
        assertEquals("example", restored.getJSONObject("profile").getString("username"));
        assertEquals("unmatched", restored.getJSONArray("unlinked_captures")
                .getJSONObject(0).getString("caption"));
    }
}
