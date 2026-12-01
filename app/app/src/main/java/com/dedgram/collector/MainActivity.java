package com.dedgram.collector;

import android.app.Activity;
import android.content.ComponentName;
import android.content.Intent;
import android.graphics.Color;
import android.os.Bundle;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.text.Editable;
import android.text.TextUtils;
import android.text.TextWatcher;
import android.view.Gravity;
import android.view.View;
import android.text.InputType;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Switch;
import android.widget.CheckBox;
import android.widget.ImageView;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.HashSet;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONObject;

public final class MainActivity extends Activity {
    private LinearLayout profileList;
    private LinearLayout reelList;
    private LinearLayout profileModeContainer;
    private LinearLayout reelModeContainer;
    private TextView headerCount;
    private TextView profileCount;
    private TextView reelCount;
    private TextView pendingCount, pendingProgress, pendingStart;
    private long pendingRefresh;
    private boolean startAfterFolder;
    private static final int PICK_PENDING_REELS = 901;
    private static final int IMPORT_DISCOVERED_REELS = 902;
    private static final int IMPORT_PROFILE_CATALOG = 903;
    private final Set<String> selectedProfiles = new HashSet<>();
    private TextView selectedCount;
    private LinearLayout savedReelsSection;
    private Switch captureToggle;
    private boolean updatingCaptureToggle;
    private int savedReelCount = -1;
    private final Handler statusHandler = new Handler(Looper.getMainLooper());
    private final Runnable statusUpdate = new Runnable() {
        @Override public void run() {
            refreshCaptureStatus();
            statusHandler.postDelayed(this, 500L);
        }
    };
    private EditText searchInput;
    private List<Profile> loadedProfiles = new ArrayList<>();
    private boolean keyboardVisible;
    private int scrollBeforeKeyboard;
    private ProfileWorkflowState.Stage stageFilter;
    private boolean workFilter=true;
    private boolean analysisReadyFilter;
    private boolean countNeededFilter;
    private ProfileWorkflowState.Issue issueFilter;
    private int orderMode=1;
    private PendingReels catalogQueue;
    private TextView filterSummary;
    private TextView storageStatus;
    private final java.util.concurrent.ExecutorService catalogExecutor = java.util.concurrent.Executors.newSingleThreadExecutor();
    private int refreshGeneration;
    private boolean screenVisible;
    private boolean needsWorkspaceRefresh = true;
    private int visibleProfileLimit = 80;
    private final Runnable searchRefresh = () -> {
        if (screenVisible) renderProfiles();
    };

    private android.app.Dialog loadingDialog;
    private int activeLoads;
    private TextView loadingTitle;

    private void showLoading(String message) {
        activeLoads++;
        if (loadingDialog == null) {
            loadingDialog = new android.app.Dialog(this, android.R.style.Theme_Material_Light_NoActionBar);
            loadingDialog.setCancelable(false);
            loadingDialog.setCanceledOnTouchOutside(false);
            LinearLayout surface = new LinearLayout(this);
            surface.setOrientation(LinearLayout.VERTICAL);
            surface.setGravity(Gravity.CENTER);
            int padding = UiStyles.dp(this, 32);
            surface.setPadding(padding, padding, padding, padding);
            surface.setBackgroundColor(UiStyles.BACKGROUND);
            android.widget.ProgressBar spinner = new android.widget.ProgressBar(this);
            spinner.setIndeterminateTintList(android.content.res.ColorStateList.valueOf(UiStyles.INK));
            surface.addView(spinner, new LinearLayout.LayoutParams(UiStyles.dp(this, 72), UiStyles.dp(this, 72)));
            TextView title = UiStyles.text(this, message, 22, UiStyles.INK, true);
            loadingTitle = title;
            title.setGravity(Gravity.CENTER);
            surface.addView(title, margin(0, 24, 0, 12));
            TextView help = UiStyles.text(this, "Please wait. Do not tap, click, or perform any actions until this finishes.", 15, UiStyles.MUTED, false);
            help.setGravity(Gravity.CENTER);
            surface.addView(help);
            surface.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
            loadingDialog.setContentView(surface);
        }
        loadingTitle.setText(message);
        android.view.inputmethod.InputMethodManager keyboard =
                (android.view.inputmethod.InputMethodManager) getSystemService(INPUT_METHOD_SERVICE);
        if (keyboard != null) keyboard.hideSoftInputFromWindow(getWindow().getDecorView().getWindowToken(), 0);
        loadingDialog.show();
        loadingDialog.getWindow().setLayout(-1, -1);
        loadingDialog.getWindow().setStatusBarColor(UiStyles.BACKGROUND);
        loadingDialog.getWindow().setNavigationBarColor(UiStyles.BACKGROUND);
        loadingDialog.getWindow().setSoftInputMode(android.view.WindowManager.LayoutParams.SOFT_INPUT_STATE_ALWAYS_HIDDEN);
    }

    private void finishLoading() {
        activeLoads = Math.max(0, activeLoads - 1);
        if (activeLoads == 0 && loadingDialog != null) {
            loadingDialog.dismiss();
            loadingDialog = null;
        }
    }

    /** Storage work never blocks the frame that acknowledges the user's action. */
    private void runLoading(String message, java.util.concurrent.Callable<Runnable> work) {
        showLoading(message);
        catalogExecutor.execute(() -> {
            Runnable completion;
            try { completion = work.call(); }
            catch (Exception error) {
                completion = () -> {
                    startAfterFolder = false;
                    android.widget.Toast.makeText(this, message + " failed: " + error.getMessage(),
                            android.widget.Toast.LENGTH_LONG).show();
                };
            }
            final Runnable result = completion;
            runOnUiThread(() -> {
                try { if (!isDestroyed() && !isFinishing() && result != null) result.run(); }
                finally { finishLoading(); }
            });
        });
    }

    @Override protected void onDestroy() {
        if (loadingDialog != null) { loadingDialog.dismiss(); loadingDialog = null; }
        catalogExecutor.shutdown();
        super.onDestroy();
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        String selected=getSharedPreferences("catalog_selection",0).getString("usernames","");
        for(String name:selected.split(","))if(!ProfileStore.normalizeUsername(name).isEmpty())selectedProfiles.add(name);
        getWindow().setStatusBarColor(UiStyles.BACKGROUND);
        getWindow().setNavigationBarColor(UiStyles.BACKGROUND);
        getWindow().getDecorView().setSystemUiVisibility(0);
        getWindow().setSoftInputMode(android.view.WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
        setContentView(buildScreen());
    }

    @Override
    protected void onResume() {
        super.onResume();
        screenVisible = true;
        if (profileList != null && needsWorkspaceRefresh) refreshScreen();
        for(Profile profile:loadedProfiles){
            org.json.JSONObject analysis=profile.details.optJSONObject("complete_analysis");
            if(analysis!=null && "running".equals(analysis.optString("status"))){statusHandler.postDelayed(this::refreshScreen,650L);break;}
        }
        statusHandler.post(statusUpdate);
    }

    @Override
    protected void onPause() {
        screenVisible = false;
        refreshGeneration++;
        statusHandler.removeCallbacksAndMessages(null);
        super.onPause();
    }

    private View buildScreen() {
        ScrollView scroll = new ScrollView(this);
        scroll.setBackgroundColor(UiStyles.BACKGROUND);
        scroll.setClipToPadding(true);

        LinearLayout content = new LinearLayout(this);
        content.setOrientation(LinearLayout.VERTICAL);
        int horizontalPadding = UiStyles.dp(this, 20);
        int baseTopPadding = UiStyles.dp(this, 10);
        int baseBottomPadding = UiStyles.dp(this, 14);
        content.setPadding(horizontalPadding, baseTopPadding, horizontalPadding, baseBottomPadding);
        scroll.setOnApplyWindowInsetsListener((view, insets) -> {
            int topInset;
            int bottomInset;
            boolean imeVisible;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                android.graphics.Insets bars = insets.getInsets(android.view.WindowInsets.Type.systemBars());
                android.graphics.Insets ime = insets.getInsets(android.view.WindowInsets.Type.ime());
                topInset = bars.top;
                bottomInset = Math.max(bars.bottom, ime.bottom);
                imeVisible = ime.bottom > bars.bottom;
            } else {
                topInset = insets.getSystemWindowInsetTop();
                bottomInset = insets.getSystemWindowInsetBottom();
                imeVisible = bottomInset > UiStyles.dp(this, 160);
            }
            view.setPadding(0, topInset, 0, bottomInset);
            content.setPadding(horizontalPadding, baseTopPadding, horizontalPadding, baseBottomPadding);
            updateKeyboardState(scroll, imeVisible);
            return insets;
        });
        scroll.addView(content);
        scroll.post(scroll::requestApplyInsets);

        content.addView(buildHeader());
        content.addView(UiStyles.rule(this, Color.BLACK, 1));
        content.addView(buildCaptureSessionControls(), margin(0, 16, 0, 0));
        content.addView(buildImportControls(), margin(0, 16, 0, 0));
        profileModeContainer = buildProfileMode();
        reelModeContainer = buildReelMode();
        content.addView(reelModeContainer);
        content.addView(profileModeContainer);
        content.addView(buildSavedReelsSection());
        return scroll;
    }

    private View buildImportControls(){
        LinearLayout controls=new LinearLayout(this);controls.setOrientation(LinearLayout.VERTICAL);
        controls.addView(UiStyles.utility(this,"YOUR WORKSPACE"));
        storageStatus=UiStyles.text(this,"Connect Documents/dedgram →",12,UiStyles.MUTED,false);
        storageStatus.setContentDescription("Choose Documents/dedgram folder");
        storageStatus.setOnClickListener(v->choosePendingQueue());
        controls.addView(storageStatus,margin(0,8,0,8));
        LinearLayout row=new LinearLayout(this);row.setGravity(Gravity.CENTER_VERTICAL);
        row.addView(UiStyles.button(this,"IMPORT DATA",v->showImportChoices(),true),
                new LinearLayout.LayoutParams(0,UiStyles.dp(this,48),1));
        row.addView(UiStyles.button(this,"ADD PROFILES",v->showAddProfiles(),false),
                new LinearLayout.LayoutParams(0,UiStyles.dp(this,48),1));
        controls.addView(row,margin(0,8,0,0));
        return controls;
    }
    private void showImportChoices(){
        showChoiceSheet("Import data",java.util.Arrays.asList("Profiles and saved stages","Discovered reel URLs"),
                java.util.Arrays.asList(this::chooseProfileCatalog,this::chooseDiscoveredReels));
    }

    private LinearLayout buildProfileMode() {
        LinearLayout container = new LinearLayout(this);
        container.setOrientation(LinearLayout.VERTICAL);
        container.addView(spacer(20));
        LinearLayout heading = new LinearLayout(this);
        heading.setGravity(Gravity.CENTER_VERTICAL);
        heading.setOrientation(LinearLayout.HORIZONTAL);
        TextView saved = UiStyles.text(this, "Saved profiles", 24, Color.BLACK, true);
        saved.setLetterSpacing(-0.02f);
        heading.addView(saved, new LinearLayout.LayoutParams(0, -2, 1));
        profileCount = UiStyles.utility(this, "0 PROFILES");
        heading.addView(profileCount);
        container.addView(heading);
        searchInput = buildSearchInput();
        LinearLayout.LayoutParams searchParams = new LinearLayout.LayoutParams(-1, UiStyles.dp(this, 56));
        searchParams.setMargins(0, UiStyles.dp(this, 10), 0, 0);
        container.addView(searchInput, searchParams);
        selectedCount=UiStyles.utility(this,"0 SELECTED");
        LinearLayout controls=new LinearLayout(this);controls.setOrientation(LinearLayout.HORIZONTAL);controls.setGravity(Gravity.CENTER_VERTICAL);
        controls.addView(compactAction("✓","Results",v -> selectMatches()),new LinearLayout.LayoutParams(0,UiStyles.dp(this,62),1));
        controls.addView(compactAction("×","Clear",v -> {selectedProfiles.clear();persistSelection();renderProfiles();}),new LinearLayout.LayoutParams(0,UiStyles.dp(this,62),1));
        controls.addView(compactAction("⇅","Filter",v -> showCatalogFilters()),new LinearLayout.LayoutParams(0,UiStyles.dp(this,62),1));
        controls.addView(compactAction("▶","Run",v -> showProfileActions()),new LinearLayout.LayoutParams(0,UiStyles.dp(this,62),1));
        container.addView(controls,margin(0,8,0,0));
        container.addView(selectedCount,margin(0,4,0,0));
        filterSummary=UiStyles.text(this,"All stages · All issues · Fewest reels first",11,0xFF555555,false);
        container.addView(filterSummary,margin(0,4,0,0));
        profileList = new LinearLayout(this);
        profileList.setOrientation(LinearLayout.VERTICAL);
        container.addView(profileList, margin(0, 10, 0, 0));
        return container;
    }

    private LinearLayout buildReelMode() {
        LinearLayout container = new LinearLayout(this);
        container.setOrientation(LinearLayout.VERTICAL);
        container.addView(spacer(20));
        container.addView(UiStyles.utility(this, "PENDING REELS"));
        LinearLayout queueRow = new LinearLayout(this);queueRow.setGravity(Gravity.CENTER_VERTICAL);
        pendingCount = UiStyles.text(this, "No queue", 15, Color.BLACK, true);
        queueRow.addView(pendingCount,new LinearLayout.LayoutParams(0,-2,1));
        pendingStart = UiStyles.button(this, "RUN", v -> startPendingQueue(), true);queueRow.addView(pendingStart);
        container.addView(queueRow,margin(0,10,0,0));
        LinearLayout reelTools=new LinearLayout(this);reelTools.setOrientation(LinearLayout.HORIZONTAL);
        reelTools.addView(compactAction("▣","Folder",v -> choosePendingQueue()),new LinearLayout.LayoutParams(0,UiStyles.dp(this,62),1));
        reelTools.addView(compactAction("◎","All",v -> {
            runLoading("Selecting all reel URLs…", () -> {
                PendingReelStore.selectProfiles(this, null);
                return this::refreshPendingQueue;
            });
        }),new LinearLayout.LayoutParams(0,UiStyles.dp(this,62),1));
        container.addView(reelTools,margin(0,8,0,0));
        pendingProgress = UiStyles.text(this,"",12,0xFF555555,false);
        container.addView(pendingProgress,margin(0,8,0,0));
        return container;
    }
    private View buildSavedReelsSection(){
        LinearLayout container=new LinearLayout(this);container.setOrientation(LinearLayout.VERTICAL);
        container.addView(UiStyles.button(this,"SAVED REEL RECORDS",v->{
            boolean opening = savedReelsSection.getVisibility() != View.VISIBLE;
            savedReelsSection.setVisibility(opening ? View.VISIBLE : View.GONE);
            if (opening) runLoading("Loading saved reels…", () -> {
                List<Reel> reels = ReelStore.read(this);
                return () -> { if (savedReelsSection.getVisibility() == View.VISIBLE) renderReels(reels); };
            });
        },false),margin(0,18,0,0));
        savedReelsSection=new LinearLayout(this);savedReelsSection.setOrientation(LinearLayout.VERTICAL);
        savedReelsSection.setVisibility(View.GONE);
        LinearLayout heading = new LinearLayout(this);
        heading.setGravity(Gravity.CENTER_VERTICAL);
        heading.setOrientation(LinearLayout.HORIZONTAL);
        TextView saved = UiStyles.text(this, "Saved reels", 24, 0xFF312E81, true);
        saved.setLetterSpacing(-0.02f);
        heading.addView(saved, new LinearLayout.LayoutParams(0, -2, 1));
        reelCount = UiStyles.utility(this, "0 REELS");
        heading.addView(reelCount);
        savedReelsSection.addView(heading);
        reelList = new LinearLayout(this);
        reelList.setOrientation(LinearLayout.VERTICAL);
        savedReelsSection.addView(reelList, margin(0, 10, 0, 0));
        container.addView(savedReelsSection);
        return container;
    }
    private View compactAction(String icon,String label,View.OnClickListener action){
        LinearLayout item=new LinearLayout(this);item.setOrientation(LinearLayout.VERTICAL);item.setGravity(Gravity.CENTER);
        int drawable;
        switch(label){
            case "Add":drawable=R.drawable.lucide_plus;break;
            case "Results":drawable=R.drawable.lucide_list_checks;break;
            case "Clear":drawable=R.drawable.lucide_x;break;
            case "Filter":drawable=R.drawable.lucide_sliders_horizontal;break;
            case "Run":drawable=R.drawable.lucide_play;break;
            case "Folder":drawable=R.drawable.lucide_folder_open;break;
            default:drawable=R.drawable.lucide_list;break;
        }
        ImageView symbol=new ImageView(this);symbol.setImageResource(drawable);
        symbol.setContentDescription(null);
        item.addView(symbol,new LinearLayout.LayoutParams(UiStyles.dp(this,22),UiStyles.dp(this,22)));
        TextView title=UiStyles.text(this,label.toUpperCase(Locale.ROOT),9,0xFF555555,true);title.setGravity(Gravity.CENTER);item.addView(title);
        item.setContentDescription(label);item.setOnClickListener(action);
        android.util.TypedValue ripple=new android.util.TypedValue();getTheme().resolveAttribute(android.R.attr.selectableItemBackgroundBorderless,ripple,true);
        if(ripple.resourceId!=0)item.setBackgroundResource(ripple.resourceId);
        return item;
    }
    private void showProfileActions(){
        showChoiceSheet(selectedProfiles.size()+" selected profiles",
                java.util.Arrays.asList("Run profile details","Count reel grids (optional)","Analyze selected accounts","Run reel URLs","Retry failed/partial URLs"),
                java.util.Arrays.asList(this::startSelectedProfiles,this::startSelectedCounts,this::startSelectedAnalysis,this::startSelectedReels,this::retrySelectedReels));
    }
    private void retrySelectedReels(){
        if(selectedProfiles.isEmpty()){android.widget.Toast.makeText(this,"Select profiles first",android.widget.Toast.LENGTH_LONG).show();return;}
        List<String> selected = new ArrayList<>(selectedProfiles);
        runLoading("Preparing failed URLs for retry…", () -> {
            int reset = PendingReelStore.retrySelected(this, selected);
            return () -> {
                android.widget.Toast.makeText(this,reset+" reel URLs ready to retry; previous captures kept",android.widget.Toast.LENGTH_LONG).show();
                refreshScreen();
            };
        });
    }

    private void refreshPendingQueue() {
        final long request = ++pendingRefresh;
        runLoading("Updating reel queue…", () -> {
            PendingReels queue = null;
            String error = null;
            boolean runnable = false;
            try {
                queue = PendingReelStore.read(this);
                runnable = PendingReelStore.nextRunnable(this, queue) != null;
            } catch (Exception failure) { error = failure.getMessage(); }
            final PendingReels result = queue;
            final String problem = error;
            final boolean canRun = runnable;
            final String progress = PendingReelStore.progress(this);
            final boolean connected = SharedReelDocuments.folder(this) != null;
            return () -> {
                if (!screenVisible || request != pendingRefresh || isDestroyed() || pendingCount == null) return;
                if (result != null) {
                    pendingCount.setText((result.reels.length() - result.done()) + " pending / " + result.reels.length() + " total" +
                            (result.document.optJSONArray("active_profiles") == null ? "" : " - selected profiles only"));
                    pendingStart.setEnabled(canRun);
                    pendingProgress.setText(progress);
                    reelModeContainer.setVisibility(result.reels.length() == 0 ? View.GONE : View.VISIBLE);
                } else {
                    pendingCount.setText(connected ? "Queue unavailable" : "No queue");
                    pendingStart.setEnabled(false);
                    pendingProgress.setText(connected ? problem : "");
                }
                pendingProgress.setVisibility(TextUtils.isEmpty(pendingProgress.getText()) ? View.GONE : View.VISIBLE);
            };
        });
    }
    private void choosePendingQueue() {
        Intent intent=new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_GRANT_WRITE_URI_PERMISSION|Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
        if(Build.VERSION.SDK_INT>=26)intent.putExtra("android.provider.extra.INITIAL_URI",android.net.Uri.parse("content://com.android.externalstorage.documents/document/primary%3ADocuments%2Fdedgram"));
        startActivityForResult(intent,PICK_PENDING_REELS);
    }
    @Override protected void onActivityResult(int request,int result,Intent data) {
        super.onActivityResult(request,result,data);
        if (result != RESULT_OK || data == null || data.getData() == null) {
            if (request == PICK_PENDING_REELS) startAfterFolder = false;
            return;
        }
        android.net.Uri uri = data.getData();
        if (request == PICK_PENDING_REELS) {
            runLoading("Connecting your workspace…", () -> {
                SharedReelDocuments.choose(this, uri);
                return () -> {
                    boolean start = startAfterFolder;
                    startAfterFolder = false;
                    refreshScreen();
                    if (start) startPendingQueue();
                };
            });
        } else if (request == IMPORT_DISCOVERED_REELS || request == IMPORT_PROFILE_CATALOG) {
            runLoading(request == IMPORT_PROFILE_CATALOG ? "Importing profiles…" : "Importing reel URLs…", () -> {
                Object parsed;
                try (java.io.InputStream input = getContentResolver().openInputStream(uri);
                     java.io.ByteArrayOutputStream out = new java.io.ByteArrayOutputStream()) {
                    if (input == null) throw new java.io.IOException("Import file could not be opened");
                    byte[] buffer = new byte[8192]; int count;
                    while ((count = input.read(buffer)) != -1) {
                        out.write(buffer, 0, count);
                        if (out.size() > 32 * 1024 * 1024) throw new java.io.IOException("Import exceeds 32 MB");
                    }
                    parsed = new org.json.JSONTokener(out.toString("UTF-8")).nextValue();
                }
                boolean profiles = request == IMPORT_PROFILE_CATALOG;
                JSONArray records = profiles ? ((JSONObject) parsed).getJSONArray("profiles")
                        : parsed instanceof JSONArray ? (JSONArray) parsed : ((JSONObject) parsed).getJSONArray("reels");
                int added = profiles ? ProfileStore.mergeCatalog(this, records) : PendingReelStore.mergeDiscovered(this, records);
                if (added < 0) throw new java.io.IOException("Imported data could not be saved");
                return () -> {
                    android.widget.Toast.makeText(this, added + (profiles ? " new profiles merged" : " new URLs merged; saved results kept"), android.widget.Toast.LENGTH_LONG).show();
                    refreshScreen();
                };
            });
        }
    }
    private void chooseDiscoveredReels(){
        if(SharedReelDocuments.folder(this)==null){choosePendingQueue();android.widget.Toast.makeText(this,"Connect the folder, then import again",android.widget.Toast.LENGTH_LONG).show();return;}
        Intent intent=new Intent(Intent.ACTION_OPEN_DOCUMENT).setType("application/json").addCategory(Intent.CATEGORY_OPENABLE);
        startActivityForResult(intent,IMPORT_DISCOVERED_REELS);
    }
    private void chooseProfileCatalog(){
        if(SharedReelDocuments.folder(this)==null){choosePendingQueue();android.widget.Toast.makeText(this,"Connect the folder, then import again",android.widget.Toast.LENGTH_LONG).show();return;}
        Intent intent=new Intent(Intent.ACTION_OPEN_DOCUMENT).setType("application/json").addCategory(Intent.CATEGORY_OPENABLE);
        startActivityForResult(intent,IMPORT_PROFILE_CATALOG);
    }
    private void showAddProfiles(){
        if(SharedReelDocuments.folder(this)==null){choosePendingQueue();android.widget.Toast.makeText(this,"Connect the folder, then add profiles",android.widget.Toast.LENGTH_LONG).show();return;}
        android.app.Dialog dialog=new android.app.Dialog(this);
        LinearLayout sheet=new LinearLayout(this);sheet.setOrientation(LinearLayout.VERTICAL);
        sheet.setPadding(UiStyles.dp(this,24),UiStyles.dp(this,25),UiStyles.dp(this,24),UiStyles.dp(this,28));
        android.graphics.drawable.GradientDrawable surface=new android.graphics.drawable.GradientDrawable();
        surface.setColor(UiStyles.SURFACE);
        float radius=UiStyles.dp(this,24);surface.setCornerRadii(new float[]{radius,radius,radius,radius,0,0,0,0});
        sheet.setBackground(surface);
        TextView eyebrow=UiStyles.utility(this,"YOUR WORKSPACE");eyebrow.setTextColor(UiStyles.MUTED);
        sheet.addView(eyebrow);
        TextView title=UiStyles.text(this,"Add profiles",26,UiStyles.INK,true);
        sheet.addView(title,margin(0,8,0,0));
        TextView help=UiStyles.text(this,"Paste usernames or profile links. Use a new line for each one.",13,UiStyles.MUTED,false);
        sheet.addView(help,margin(0,5,0,17));
        EditText input=new EditText(this);input.setHint("@username\ninstagram.com/another.profile/");
        input.setTextColor(UiStyles.INK);input.setHintTextColor(UiStyles.MUTED);
        input.setTextSize(15);input.setGravity(Gravity.TOP|Gravity.START);
        input.setMinLines(4);input.setMaxLines(8);
        input.setInputType(InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_FLAG_MULTI_LINE|InputType.TYPE_TEXT_VARIATION_URI);
        input.setPadding(UiStyles.dp(this,16),UiStyles.dp(this,15),UiStyles.dp(this,16),UiStyles.dp(this,15));
        input.setBackground(UiStyles.outline(this,UiStyles.BACKGROUND,UiStyles.BORDER));
        sheet.addView(input,new LinearLayout.LayoutParams(-1,-2));
        LinearLayout buttons=new LinearLayout(this);buttons.setGravity(Gravity.END|Gravity.CENTER_VERTICAL);
        TextView cancel=UiStyles.text(this,"Cancel",14,UiStyles.MUTED,true);cancel.setGravity(Gravity.CENTER);
        cancel.setPadding(UiStyles.dp(this,18),0,UiStyles.dp(this,18),0);
        cancel.setOnClickListener(v->dialog.dismiss());
        buttons.addView(cancel,new LinearLayout.LayoutParams(-2,UiStyles.dp(this,48)));
        android.widget.Button save=UiStyles.button(this,"Add profiles",v->{
            String usernames = input.getText().toString();
            runLoading("Adding profiles…", () -> {
                int added = ProfileStore.addMany(this, usernames);
                return () -> {
                    android.widget.Toast.makeText(this,added<0?"Could not save profiles":added+" profiles added",android.widget.Toast.LENGTH_LONG).show();
                    if(added>=0){dialog.dismiss();refreshScreen();}
                };
            });
        },true);
        save.setEnabled(false);save.setAlpha(0.38f);buttons.addView(save);
        input.addTextChangedListener(new TextWatcher(){
            public void beforeTextChanged(CharSequence s,int start,int count,int after){}
            public void onTextChanged(CharSequence s,int start,int before,int count){
                boolean ready=s.toString().trim().length()>0;save.setEnabled(ready);save.setAlpha(ready?1f:0.38f);
            }
            public void afterTextChanged(Editable e){}
        });
        sheet.addView(buttons,margin(0,19,0,0));
        dialog.setContentView(sheet);dialog.show();
        android.view.Window window=dialog.getWindow();
        if(window!=null){
            window.setBackgroundDrawableResource(android.R.color.transparent);
            window.addFlags(android.view.WindowManager.LayoutParams.FLAG_DIM_BEHIND);
            android.view.WindowManager.LayoutParams params=window.getAttributes();
            params.width=-1;params.height=-2;params.gravity=Gravity.BOTTOM;params.dimAmount=0.64f;
            window.setAttributes(params);
            window.setSoftInputMode(android.view.WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
        }
    }
    private void showChoiceSheet(String title,List<String> labels,List<Runnable> actions){
        android.app.Dialog dialog=new android.app.Dialog(this);
        LinearLayout sheet=new LinearLayout(this);sheet.setOrientation(LinearLayout.VERTICAL);
        sheet.setPadding(UiStyles.dp(this,24),UiStyles.dp(this,24),UiStyles.dp(this,24),UiStyles.dp(this,22));
        android.graphics.drawable.GradientDrawable surface=new android.graphics.drawable.GradientDrawable();
        surface.setColor(UiStyles.SURFACE);
        float radius=UiStyles.dp(this,24);surface.setCornerRadii(new float[]{radius,radius,radius,radius,0,0,0,0});
        sheet.setBackground(surface);
        TextView heading=UiStyles.text(this,title,23,UiStyles.INK,true);
        sheet.addView(heading,margin(0,0,0,12));
        ScrollView scroll=new ScrollView(this);scroll.setFillViewport(false);
        LinearLayout rows=new LinearLayout(this);rows.setOrientation(LinearLayout.VERTICAL);
        for(int i=0;i<labels.size();i++){
            final int position=i;
            LinearLayout row=new LinearLayout(this);row.setGravity(Gravity.CENTER_VERTICAL);
            TextView label=UiStyles.text(this,labels.get(i),14,UiStyles.INK,false);
            row.addView(label,new LinearLayout.LayoutParams(0,-2,1));
            ImageView arrow=new ImageView(this);arrow.setImageResource(R.drawable.lucide_chevron_down);arrow.setRotation(-90);
            row.addView(arrow,new LinearLayout.LayoutParams(UiStyles.dp(this,17),UiStyles.dp(this,17)));
            row.setMinimumHeight(UiStyles.dp(this,52));row.setOnClickListener(v->{dialog.dismiss();actions.get(position).run();});
            rows.addView(row);
            if(i<labels.size()-1)rows.addView(UiStyles.rule(this,UiStyles.BORDER,1));
        }
        scroll.addView(rows);sheet.addView(scroll);
        dialog.setContentView(sheet);dialog.show();
        android.view.Window window=dialog.getWindow();
        if(window!=null){
            window.setBackgroundDrawableResource(android.R.color.transparent);
            android.view.WindowManager.LayoutParams params=window.getAttributes();
            params.width=-1;params.height=-2;params.gravity=Gravity.BOTTOM;params.dimAmount=0.64f;
            window.addFlags(android.view.WindowManager.LayoutParams.FLAG_DIM_BEHIND);
            window.setAttributes(params);
            int available=getResources().getDisplayMetrics().heightPixels;
            scroll.getLayoutParams().height=Math.min(UiStyles.dp(this,labels.size()*53),
                    Math.min(UiStyles.dp(this,580),(int)(available*0.67f)));
        }
    }
    static JSONArray reelUrlsForProfile(String username, String input) throws Exception {
        String owner = ProfileStore.normalizeUsername(username);
        if (owner.isEmpty()) throw new IllegalArgumentException("Choose a valid profile first");
        if (input.trim().isEmpty()) throw new IllegalArgumentException("Paste at least one reel URL");
        JSONArray records = new JSONArray();
        for (String link : input.trim().split("\\s+")) {
            records.put(new JSONObject().put("username", owner).put("url", PendingReels.canonicalUrl(link)));
        }
        return records;
    }

    private void showAddReelUrls(Profile profile) {
        if (SharedReelDocuments.folder(this) == null) {
            choosePendingQueue();
            android.widget.Toast.makeText(this,"Connect the folder, then add reel URLs",android.widget.Toast.LENGTH_LONG).show();
            return;
        }
        LinearLayout content = new LinearLayout(this);
        content.setOrientation(LinearLayout.VERTICAL);
        int padding = UiStyles.dp(this, 24);
        content.setPadding(padding, padding, padding, padding);
        content.addView(UiStyles.text(this,
                "Paste reel links for @" + profile.username + ", one per line. Then select this profile and choose Run reel URLs from Run.",
                14, UiStyles.MUTED, false));
        EditText input = new EditText(this);
        input.setHint("https://www.instagram.com/reel/…/");
        input.setTextColor(UiStyles.INK);
        input.setHintTextColor(UiStyles.MUTED);
        input.setMinLines(3);
        input.setMaxLines(7);
        input.setGravity(Gravity.TOP | Gravity.START);
        input.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_MULTI_LINE | InputType.TYPE_TEXT_VARIATION_URI);
        content.addView(input, margin(0, 12, 0, 0));
        android.app.AlertDialog dialog = new android.app.AlertDialog.Builder(this,
                android.app.AlertDialog.THEME_DEVICE_DEFAULT_DARK)
                .setTitle("Add reel URLs")
                .setView(content)
                .setNegativeButton("Cancel", null)
                .setPositiveButton("Add URLs", null)
                .create();
        dialog.setOnShowListener(ignored -> dialog.getButton(android.app.AlertDialog.BUTTON_POSITIVE).setOnClickListener(v -> {
            String links = input.getText().toString();
            if (links.trim().isEmpty()) { input.setError("Paste at least one reel URL"); return; }
            runLoading("Adding reel URLs…", () -> {
                JSONArray records = reelUrlsForProfile(profile.normalizedUsername, links);
                int added = PendingReelStore.mergeDiscovered(this, records);
                return () -> {
                    dialog.dismiss();
                    android.widget.Toast.makeText(this, added + " new reel URLs added", android.widget.Toast.LENGTH_LONG).show();
                    refreshScreen();
                };
            });
        }));
        dialog.show();
    }

    private void showEditUsername(Profile profile){
        android.app.Dialog dialog=new android.app.Dialog(this);
        LinearLayout sheet=new LinearLayout(this);sheet.setOrientation(LinearLayout.VERTICAL);
        sheet.setPadding(UiStyles.dp(this,24),UiStyles.dp(this,24),UiStyles.dp(this,24),UiStyles.dp(this,28));
        android.graphics.drawable.GradientDrawable surface=new android.graphics.drawable.GradientDrawable();
        surface.setColor(UiStyles.SURFACE);
        float radius=UiStyles.dp(this,24);surface.setCornerRadii(new float[]{radius,radius,radius,radius,0,0,0,0});
        sheet.setBackground(surface);
        sheet.addView(UiStyles.text(this,"Edit username",24,UiStyles.INK,true));
        sheet.addView(UiStyles.text(this,"Available before the profile is captured.",13,UiStyles.MUTED,false),margin(0,5,0,17));
        EditText input=new EditText(this);input.setSingleLine(true);input.setText(profile.username);
        input.setTextSize(16);input.setTextColor(UiStyles.INK);input.setHintTextColor(UiStyles.MUTED);
        input.setSelectAllOnFocus(true);
        input.setPadding(UiStyles.dp(this,15),UiStyles.dp(this,12),UiStyles.dp(this,15),UiStyles.dp(this,12));
        input.setBackground(UiStyles.outline(this,UiStyles.BACKGROUND,UiStyles.BORDER));
        sheet.addView(input);
        LinearLayout buttons=new LinearLayout(this);buttons.setGravity(Gravity.END|Gravity.CENTER_VERTICAL);
        TextView cancel=UiStyles.text(this,"Cancel",14,UiStyles.MUTED,true);cancel.setGravity(Gravity.CENTER);
        cancel.setPadding(UiStyles.dp(this,18),0,UiStyles.dp(this,18),0);cancel.setOnClickListener(v->dialog.dismiss());
        buttons.addView(cancel,new LinearLayout.LayoutParams(-2,UiStyles.dp(this,48)));
        buttons.addView(UiStyles.button(this,"Save",v->{
            String username = input.getText().toString();
            runLoading("Saving username…", () -> {
                boolean saved = ProfileStore.renameUncaptured(this,profile.normalizedUsername,username);
                return () -> {
                    if(saved){selectedProfiles.remove(profile.normalizedUsername);dialog.dismiss();refreshScreen();}
                    else android.widget.Toast.makeText(this,"Username is invalid or already saved",android.widget.Toast.LENGTH_LONG).show();
                };
            });
        },true));
        sheet.addView(buttons,margin(0,18,0,0));
        dialog.setContentView(sheet);dialog.show();
        android.view.Window window=dialog.getWindow();
        if(window!=null){
            window.setBackgroundDrawableResource(android.R.color.transparent);
            window.addFlags(android.view.WindowManager.LayoutParams.FLAG_DIM_BEHIND);
            android.view.WindowManager.LayoutParams params=window.getAttributes();
            params.width=-1;params.height=-2;params.gravity=Gravity.BOTTOM;params.dimAmount=0.64f;
            window.setAttributes(params);
            window.setSoftInputMode(android.view.WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
        }
    }
    private void startPendingQueue() {
        if (SharedReelDocuments.folder(this) == null) { startAfterFolder = true; choosePendingQueue(); return; }
        ProfileAccessibilityService.stopCapture();
        runLoading("Preparing reel collection…", () -> {
            if (PendingReelStore.nextRunnable(this, PendingReelStore.read(this)) == null)
                return () -> android.widget.Toast.makeText(this,"No pending reel URLs to run",android.widget.Toast.LENGTH_LONG).show();
            ProfileAccessibilityService.prepareCaptureSession(this);
            PendingReelStore.arm(this);
            PendingReelStore.progress(this,"Waiting for accessibility permission; Instagram will open the first pending URL automatically");
            return () -> startActivity(new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS));
        });
    }

    private void updateKeyboardState(ScrollView scroll, boolean nowVisible) {
        if (nowVisible == keyboardVisible) return;
        keyboardVisible = nowVisible;
        if (nowVisible) {
            scrollBeforeKeyboard = scroll.getScrollY();
            scroll.postDelayed(() -> {
                if (!keyboardVisible || searchInput == null) return;
                int target = Math.max(0, searchInput.getTop() - UiStyles.dp(this, 100));
                scroll.smoothScrollTo(0, target);
            }, 100L);
        } else {
            scroll.postDelayed(() -> {
                if (!keyboardVisible) scroll.smoothScrollTo(0, scrollBeforeKeyboard);
            }, 100L);
        }
    }

    private View buildHeader() {
        LinearLayout header = new LinearLayout(this);
        header.setGravity(Gravity.BOTTOM);
        header.setOrientation(LinearLayout.HORIZONTAL);
        header.setPadding(0, 0, 0, UiStyles.dp(this, 12));

        LinearLayout brand = new LinearLayout(this);
        brand.setOrientation(LinearLayout.VERTICAL);
        TextView wordmark = UiStyles.text(this, "dedgram", 30, Color.BLACK, true);
        wordmark.setLetterSpacing(-0.05f);
        brand.addView(wordmark);
        LinearLayout subtitle=new LinearLayout(this);subtitle.setGravity(Gravity.CENTER_VERTICAL);
        TextView subtitleLabel=UiStyles.utility(this,"BOT SCRAPER");
        subtitle.addView(subtitleLabel);
        TextView info=UiStyles.text(this,"ⓘ",12,Color.BLACK,false);
        info.setIncludeFontPadding(false);
        info.setGravity(Gravity.CENTER);info.setContentDescription("App information");
        info.setOnClickListener(v->showAppInformation());
        subtitle.addView(info,new LinearLayout.LayoutParams(UiStyles.dp(this,28),-1));
        subtitleLabel.measure(View.MeasureSpec.UNSPECIFIED,View.MeasureSpec.UNSPECIFIED);
        LinearLayout.LayoutParams subtitleParams=new LinearLayout.LayoutParams(-1,subtitleLabel.getMeasuredHeight());
        subtitleParams.topMargin=UiStyles.dp(this,3);brand.addView(subtitle,subtitleParams);
        // Keep the visual row as tall as its text, with a larger touch target in the header.
        header.addOnLayoutChangeListener((v,l,t,r,b,oldL,oldT,oldR,oldB)->{
            android.graphics.Rect hit=new android.graphics.Rect();info.getDrawingRect(hit);
            header.offsetDescendantRectToMyCoords(info,hit);
            int half=UiStyles.dp(this,24),centerX=hit.centerX(),centerY=hit.centerY();
            hit.set(Math.max(0,centerX-half),Math.max(0,centerY-half),
                    Math.min(header.getWidth(),centerX+half),Math.min(header.getHeight(),centerY+half));
            header.setTouchDelegate(new android.view.TouchDelegate(hit,info));
        });
        header.addView(brand, new LinearLayout.LayoutParams(0, -2, 1));

        LinearLayout versionAndCount = new LinearLayout(this);
        versionAndCount.setGravity(Gravity.END);
        versionAndCount.setOrientation(LinearLayout.VERTICAL);
        TextView version = UiStyles.utility(this, "v" + BuildConfig.VERSION_NAME);
        version.setGravity(Gravity.END);
        version.setTextColor(0xFF555555);
        versionAndCount.addView(version);
        headerCount = UiStyles.text(this, "0 PROFILES / 0 REELS",9,Color.BLACK,true);
        headerCount.setGravity(Gravity.END);
        versionAndCount.addView(headerCount, margin(0, 3, 0, 0));
        header.addView(versionAndCount);
        return header;
    }

    private View buildCaptureSessionControls() {
        LinearLayout row = new LinearLayout(this);
        row.setOrientation(LinearLayout.VERTICAL);
        row.setPadding(0, UiStyles.dp(this, 14), 0, UiStyles.dp(this, 14));
        row.setBackgroundColor(UiStyles.BACKGROUND);

        LinearLayout top = new LinearLayout(this);
        top.setGravity(Gravity.CENTER_VERTICAL);
        TextView title = UiStyles.text(this, "CAPTURE SESSION", 15, Color.BLACK, true);
        title.setLetterSpacing(0.02f);
        top.addView(title, new LinearLayout.LayoutParams(0, -2, 1));
        captureToggle=new Switch(this);
        captureToggle.setContentDescription("Capture session");
        captureToggle.setShowText(false);
        captureToggle.setMinHeight(UiStyles.dp(this,48));
        captureToggle.setOnCheckedChangeListener((button,checked)->{
            if(updatingCaptureToggle)return;
            if(checked)openAccessibilitySettings();
            else if(!ProfileAccessibilityService.stopCapture() && isAccessibilityEnabled())openAccessibilitySettings();
            refreshCaptureStatus();
        });
        top.addView(captureToggle);
        row.addView(top);
        row.addView(UiStyles.rule(this, 0xFFDDDDDD, 1), ruleMargin(0xFFDDDDDD, 1, 0, 14, 0, 0));
        return row;
    }

    private void refreshScreen() {
        final int generation = ++refreshGeneration;
        runLoading("Loading your workspace…", () -> {
            List<Profile> profiles = ProfileStore.read(this);
            String profileError = ProfileStore.lastReadError();
            boolean connected = SharedReelDocuments.folder(this) != null;
            List<Reel> reels = ReelStore.read(this);
            PendingReels queue = null;
            try { queue = PendingReelStore.read(this); } catch (Exception ignored) { }
            final PendingReels loadedQueue = queue;
            return () -> {
                if (!screenVisible || generation != refreshGeneration) return;
                needsWorkspaceRefresh = false;
                loadedProfiles = profiles;
                savedReelCount = reels.size();
                catalogQueue = loadedQueue;
                storageStatus.setText(profileError != null ? "Profiles unavailable: " + profileError : connected ? "Documents/dedgram connected - Change folder" : "Connect Documents/dedgram");
                updateHeaderCount();
                refreshCaptureStatus();
                renderProfiles();
                refreshPendingQueue();
                if (savedReelsSection.getVisibility() == View.VISIBLE) renderReels(reels);
            };
        });
    }

    private void refreshCaptureStatus() {
        boolean enabled = isAccessibilityEnabled();
        if(captureToggle!=null){
            updatingCaptureToggle=true;
            captureToggle.setChecked(enabled);
            updatingCaptureToggle=false;
        }
    }

    private void updateHeaderCount(){
        if(headerCount!=null)headerCount.setText(loadedProfiles.size()+" PROFILES / "+
                (savedReelCount<0?"LOADING REELS...":savedReelCount+" REELS"));
    }

    private void showAppInformation(){
        ScrollView scroll=new ScrollView(this);
        LinearLayout content=new LinearLayout(this);content.setOrientation(LinearLayout.VERTICAL);
        int padding=UiStyles.dp(this,20);content.setPadding(padding,padding,padding,padding);scroll.addView(content);
        information(content,"Capture session","Choose a run from dedgram to prepare the selected profiles or reel URLs and open Android Accessibility settings. The Capture session switch also opens settings and lets you stop an active session. Enable dedgram there within 2 minutes, then return to Instagram within 60 seconds if it does not open automatically. The switch reflects Android's actual accessibility state; opening settings alone does not turn capture on. Turn the switch off to stop capture and disable access. If Android cannot stop it directly, the switch opens settings so you can disable it there.\n\nCapture stops when you leave Instagram, lock the phone, press Stop in the queue overlay, or reach 30 minutes. Return to dedgram to start another session. Payment apps such as Google Pay may block payments while accessibility is enabled. Stop capture and verify the switch is off before making payments.");

        information(content,"Profiles","Add profiles or import a profile catalog, select the profiles in dedgram, then choose Run → Run profile details. Enable accessibility when prompted. The app opens each profile, expands the bio, captures counts and the visible profile picture, opens About this account and, if needed, Former usernames, and saves the result automatically. Keep Instagram open until the run finishes. Usernames are deduplicated and existing records keep their first-saved time.");
        information(content,"Complete analysis","Select profiles in dedgram and choose Run → Analyze selected accounts. Enable accessibility when prompted. The app opens each account, saves its profile details, opens the Reels tab and captures reel details and clean links automatically. Keep Instagram open; use the progress panel’s Stop button to pause. Saved reels and checkpoints survive interruption. A confirmed total requires a verified end of the account’s reels. Resume checks new reels from the top. Once a URL matches a successful saved capture, the app finds the remaining consecutive complete captures in saved order, scrolls past them without copying intermediate URLs and verifies the last skipped reel against the saved exit URL. Only after the exit matches is that whole block reused. New or incomplete reels receive full captures. A mismatched or unreadable exit stops that profile, saves a Resume verification failed issue and continues to the next account in the batch. The progress panel shows skipping and exit verification. A successful saved profile is reused after verifying the account header. Resume keeps the original saved observation times; use Run profile details when you want to refresh profile data. Leaving Instagram, locking the phone, an access gate, rate limit or the 30-minute session limit stops the run.");
        information(content,"Reels","Expand a saved profile and choose Add reels to paste one or more reel URLs for that account. You can also import discovered reel URLs. Select the profile and choose Run → Run reel URLs, or use the reel queue’s Run button. Enable accessibility when prompted; the app opens the URLs and captures their caption, displayed posting date, likes, comments, reposts, shares, saves and plays automatically. Fields are recorded independently, and unavailable fields retain errors. Saved results include an Open reel action. Profile and reel capture actions are started inside dedgram; there is no floating action menu.");
        information(content,"Reading saved results","Each profile and reel starts as a compact entry bar. Tap its bar to expand or collapse the full saved details. Entries work independently, and each choice is remembered across searches, tab changes and reopening the app. An exclamation mark keeps capture failures visible even when collapsed.\n\nNot shown means the verified Instagram UI did not expose the value; missing values are unknown, never zero. Failed fields show the actual extraction error. Rounded counts are labeled. Captured, finished and first-saved times use the phone's local timezone.\n\nShow saved header reveals the profile's original header text. A failed refresh can show the previous successful capture separately, so older values are not confused with the latest attempt. Capture and storage failures also appear in Instagram's status banner.");
        information(content,"Pending reel queue","Import reel URLs from your laptop into the selected profiles, then run the saved URL queue. Each result is saved in its profile document before the next URL opens. Failed or partial results can be selected for retry; previous capture data is kept. A rate limit stops the batch without retry.");
        information(content,"Storage and privacy","Profile details are stored in Documents/dedgram/profiles/ and account reel URLs, captures and checkpoints in Documents/dedgram/reels/. Storage metadata is in system/, and captures without an account are in unattributed/. Writes are verified; older copies are not kept. These files remain visible after app uninstall. Profile capture saves the bio and a PNG crop of the visible avatar. The temporary full screenshot is discarded; the app does not collect other apps' text, screenshots or direct messages. Avatar capture requires Android 11 or newer. Catalog viewing needs no capture permission.");
        android.app.Dialog dialog=new android.app.Dialog(this);
        LinearLayout sheet=new LinearLayout(this);sheet.setOrientation(LinearLayout.VERTICAL);
        sheet.setPadding(UiStyles.dp(this,20),UiStyles.dp(this,22),UiStyles.dp(this,20),UiStyles.dp(this,22));
        android.graphics.drawable.GradientDrawable surface=new android.graphics.drawable.GradientDrawable();
        surface.setColor(UiStyles.SURFACE);float radius=UiStyles.dp(this,24);
        surface.setCornerRadii(new float[]{radius,radius,radius,radius,0,0,0,0});sheet.setBackground(surface);
        sheet.addView(UiStyles.text(this,"About dedgram",24,UiStyles.INK,true));
        sheet.addView(scroll,margin(0,8,0,10));
        sheet.addView(UiStyles.button(this,"Done",v->dialog.dismiss(),true));
        dialog.setContentView(sheet);dialog.show();
        android.view.Window window=dialog.getWindow();
        if(window!=null){
            window.setBackgroundDrawableResource(android.R.color.transparent);
            window.addFlags(android.view.WindowManager.LayoutParams.FLAG_DIM_BEHIND);
            android.view.WindowManager.LayoutParams params=window.getAttributes();
            params.width=-1;params.height=-2;params.gravity=Gravity.BOTTOM;params.dimAmount=0.64f;
            window.setAttributes(params);
            scroll.getLayoutParams().height=(int)(getResources().getDisplayMetrics().heightPixels*0.62f);
        }
    }

    private void information(LinearLayout content,String title,String body){
        content.addView(UiStyles.text(this,title,16,Color.BLACK,true),margin(0,12,0,0));
        TextView text=UiStyles.text(this,body,13,0xFF555555,false);
        text.setTextIsSelectable(true);text.setLineSpacing(UiStyles.dp(this,3),1f);
        content.addView(text,margin(0,6,0,10));
    }

    private EditText buildSearchInput() {
        EditText input = new EditText(this);
        input.setSingleLine(true);
        input.setTextSize(15);
        input.setTextColor(UiStyles.INK);
        input.setHintTextColor(UiStyles.MUTED);
        input.setHint("Search username or profile URL");
        input.setContentDescription("Search saved profiles");
        input.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        input.setPadding(UiStyles.dp(this, 14), 0, UiStyles.dp(this, 14), 0);
        input.setBackground(UiStyles.outline(this, Color.WHITE, Color.BLACK));
        input.addTextChangedListener(new TextWatcher() {
            @Override
            public void beforeTextChanged(CharSequence text, int start, int count, int after) {
            }

            @Override
            public void onTextChanged(CharSequence text, int start, int before, int count) {
                visibleProfileLimit = 80;
                searchInput.removeCallbacks(searchRefresh);
                searchInput.postDelayed(searchRefresh, 120L);
            }

            @Override
            public void afterTextChanged(Editable editable) {
            }
        });
        return input;
    }

    private void renderProfiles() {
        if (profileList == null) return;
        profileList.removeAllViews();
        if (loadedProfiles.isEmpty()) {
            if (profileCount != null) profileCount.setText("0 PROFILES");
            profileList.addView(buildEmptyState());
            return;
        }

        String query=normalizeSearchQuery(searchInput==null?"":searchInput.getText().toString().trim().toLowerCase(Locale.ROOT));
        List<Profile> matches=filteredProfiles();
        if(filterSummary!=null)filterSummary.setText((workFilter?"Unfinished work":analysisReadyFilter?"Account analysis ready":countNeededFilter?"Reel count missing":stageFilter==null?"All work":stageLabel(stageFilter))+" · "+(issueFilter==null?"All issues":issueLabel(issueFilter))+" · "+orderLabel());

        if (profileCount != null) {
            if (query.isEmpty()&&stageFilter==null&&!analysisReadyFilter&&!countNeededFilter&&issueFilter==null) {
                profileCount.setText(loadedProfiles.size() + (loadedProfiles.size() == 1 ? " PROFILE" : " PROFILES"));
            } else {
                profileCount.setText(matches.size() + (matches.size() == 1 ? " MATCH" : " MATCHES"));
            }
        }
        if (matches.isEmpty()) {
            profileList.addView(buildNoMatchesState());
            return;
        }
        if(selectedCount!=null)selectedCount.setText(selectedProfiles.size()+" SELECTED");
        for (Profile profile : matches.subList(0, Math.min(matches.size(), visibleProfileLimit))) {
            LinearLayout line=new LinearLayout(this);line.setOrientation(LinearLayout.HORIZONTAL);line.setGravity(Gravity.TOP);
            CheckBox select=new CheckBox(this);select.setChecked(selectedProfiles.contains(profile.normalizedUsername));
            select.setContentDescription("Select @"+profile.username);
            select.setOnCheckedChangeListener((button,checked)->{if(checked)selectedProfiles.add(profile.normalizedUsername);else selectedProfiles.remove(profile.normalizedUsername);persistSelection();selectedCount.setText(selectedProfiles.size()+" SELECTED");});
            LinearLayout.LayoutParams checkParams=new LinearLayout.LayoutParams(-2,-2);
            checkParams.topMargin=UiStyles.dp(this,22);
            line.addView(select,checkParams);
            line.addView(buildProfileRow(profile),new LinearLayout.LayoutParams(0,-2,1));
            profileList.addView(line);
        }
        if (matches.size() > visibleProfileLimit) {
            LinearLayout pagination = new LinearLayout(this);
            pagination.setOrientation(LinearLayout.VERTICAL);
            pagination.setGravity(Gravity.CENTER_HORIZONTAL);
            TextView showing = UiStyles.utility(this, "SHOWING " + Math.min(matches.size(), visibleProfileLimit) + " OF " + matches.size());
            showing.setGravity(Gravity.CENTER);
            pagination.addView(showing, margin(0, 16, 0, 8));
            pagination.addView(UiStyles.button(this, "SHOW MORE PROFILES (" + (matches.size() - visibleProfileLimit) + " LEFT)", v -> {
                visibleProfileLimit += 80;
                renderProfiles();
            }, false), new LinearLayout.LayoutParams(-1, UiStyles.dp(this, 52)));
            profileList.addView(pagination, margin(0, 8, 0, 24));
        }
    }
    private void selectMatches(){
        for(Profile profile:filteredProfiles())selectedProfiles.add(profile.normalizedUsername);
        persistSelection();
        renderProfiles();
    }
    private List<Profile> filteredProfiles(){
        String query=normalizeSearchQuery(searchInput==null?"":searchInput.getText().toString().trim().toLowerCase(Locale.ROOT));
        List<Profile> result=new ArrayList<>();
        for(Profile profile:loadedProfiles){
            ProfileWorkflowState state=ProfileWorkflowState.of(profile,catalogQueue);
            if(workFilter&&stageFilter==null&&(state.stage==ProfileWorkflowState.Stage.COMPLETE||state.stage==ProfileWorkflowState.Stage.EXCLUDED))continue;
            if(stageFilter!=null&&state.stage!=stageFilter)continue;
            if(stageFilter==null&&analysisReadyFilter&&(state.stage==ProfileWorkflowState.Stage.PROFILE||state.stage==ProfileWorkflowState.Stage.COMPLETE||state.stage==ProfileWorkflowState.Stage.EXCLUDED))continue;
            if(countNeededFilter&&(state.reelCount>=0||state.stage==ProfileWorkflowState.Stage.PROFILE||!state.canRunInBatch()))continue;
            if(issueFilter!=null&&state.issue!=issueFilter)continue;
            String searchable=("@"+profile.username+" "+profile.normalizedUsername+" instagram.com/"+profile.normalizedUsername+"/").toLowerCase(Locale.ROOT);
            if(query.isEmpty()||searchable.contains(query))result.add(profile);
        }
        result.sort((a,b)->{
            if(orderMode==0)return a.normalizedUsername.compareTo(b.normalizedUsername);
            int ac=savedReelCount(a),bc=savedReelCount(b);
            if(ac==bc)return a.normalizedUsername.compareTo(b.normalizedUsername);
            if(ac==Integer.MAX_VALUE)return 1;if(bc==Integer.MAX_VALUE)return -1;
            return orderMode==2?Integer.compare(bc,ac):Integer.compare(ac,bc);
        });
        return result;
    }
    private String stageLabel(ProfileWorkflowState.Stage stage){
        switch(stage){case PROFILE:return "Profile details pending";case GRID_COUNT:return "Ready for reel analysis";
            case REEL_URLS:return "URL inventory incomplete";case REEL_DETAILS:return "Reel details pending";
            case COMPLETE:return "Complete";default:return "Excluded";}
    }
    private String issueLabel(ProfileWorkflowState.Issue issue){
        switch(issue){case PROFILE_FAILED:return "Profile failed";case GRID_FAILED:return "Grid failed";
            case REEL_FAILED:return "Reel failed/partial";case RESUME_FAILED:return "Resume verification failed";case MANUAL_REVIEW:return "Manual review";
            case ACCOUNT_UNAVAILABLE:return "Account unavailable";default:return "No issue";}
    }
    private String orderLabel(){return orderMode==0?"Username A-Z":orderMode==2?"Most reels first":"Fewest reels first";}
    private void showCatalogFilters(){
        List<String> labels=new ArrayList<>();List<Runnable> actions=new ArrayList<>();
        labels.add("Work · All ("+loadedProfiles.size()+")");actions.add(()->{stageFilter=null;analysisReadyFilter=false;countNeededFilter=false;});
        actions.set(0,()->{workFilter=false;stageFilter=null;analysisReadyFilter=false;countNeededFilter=false;});
        int ready=0,counts=0;
        for(Profile profile:loadedProfiles){ProfileWorkflowState state=ProfileWorkflowState.of(profile,catalogQueue);
            if(state.stage!=ProfileWorkflowState.Stage.PROFILE&&state.stage!=ProfileWorkflowState.Stage.COMPLETE&&state.stage!=ProfileWorkflowState.Stage.EXCLUDED)ready++;
            if(state.reelCount<0&&state.stage!=ProfileWorkflowState.Stage.PROFILE&&state.canRunInBatch())counts++;
        }
        labels.add("Work · Ready for account reel analysis ("+ready+")");
        actions.add(()->{stageFilter=null;analysisReadyFilter=true;countNeededFilter=false;});
        labels.add("Work · Reel count missing ("+counts+")");
        actions.add(()->{stageFilter=null;analysisReadyFilter=false;countNeededFilter=true;});
        for(ProfileWorkflowState.Stage stage:ProfileWorkflowState.Stage.values()){
            int count=0;for(Profile profile:loadedProfiles)if(ProfileWorkflowState.of(profile,catalogQueue).stage==stage)count++;
            labels.add("Work · "+stageLabel(stage)+" ("+count+")");actions.add(()->{stageFilter=stage;analysisReadyFilter=false;countNeededFilter=false;});
        }
        labels.add("Issue · All");actions.add(()->issueFilter=null);
        for(ProfileWorkflowState.Issue issue:ProfileWorkflowState.Issue.values()){
            int count=0;for(Profile profile:loadedProfiles)if(ProfileWorkflowState.of(profile,catalogQueue).issue==issue)count++;
            labels.add("Issue · "+issueLabel(issue)+" ("+count+")");actions.add(()->issueFilter=issue);
        }
        for(int mode=0;mode<3;mode++){
            final int selected=mode;String name=mode==0?"Username A-Z":mode==1?"Fewest reels first":"Most reels first";
            labels.add("Order · "+name);actions.add(()->orderMode=selected);
        }
        List<Runnable> wrapped=new ArrayList<>();
        for(Runnable action:actions)wrapped.add(()->{action.run();renderProfiles();});
        showChoiceSheet("Filter profiles",labels,wrapped);
    }
    private void persistSelection(){getSharedPreferences("catalog_selection",0).edit().putString("usernames",TextUtils.join(",",selectedProfiles)).apply();}
    private void startSelectedReels(){
        if(selectedProfiles.isEmpty()){android.widget.Toast.makeText(this,"Select profiles first",android.widget.Toast.LENGTH_LONG).show();return;}
        List<Profile> sorted=new ArrayList<>();
        for(Profile profile:loadedProfiles)if(isSelectedForBatch(profile))sorted.add(profile);
        sorted.sort((a,b)->{int ca=savedReelCount(a),cb=savedReelCount(b);return ca==cb?a.normalizedUsername.compareTo(b.normalizedUsername):Integer.compare(ca,cb);});
        List<String> owners=new ArrayList<>();for(Profile profile:sorted)owners.add(profile.normalizedUsername);
        runLoading("Selecting reel URLs…", () -> {
            PendingReelStore.selectProfiles(this, owners);
            return this::startPendingQueue;
        });
    }
    private void startSelectedProfiles(){
        List<String> owners=new ArrayList<>();
        for(Profile profile:loadedProfiles)if(isSelectedForBatch(profile))owners.add(profile.normalizedUsername);
        if(owners.isEmpty()){android.widget.Toast.makeText(this,"Select active profiles first",android.widget.Toast.LENGTH_LONG).show();return;}
        ProfileAccessibilityService.stopCapture();
        runLoading("Preparing profile capture…", () -> {
            ProfileAccessibilityService.prepareCaptureSession(this);
            ProfileBatchRunner.arm(this,owners);
            return () -> startActivity(new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS));
        });
    }
    private void startSelectedAnalysis(){
        List<Profile> selected=new ArrayList<>();
        for(Profile profile:loadedProfiles)if(isSelectedForBatch(profile))selected.add(profile);
        if(selected.isEmpty()){android.widget.Toast.makeText(this,"Select active profiles first",android.widget.Toast.LENGTH_LONG).show();return;}
        // Known counts are useful for scheduling, never a prerequisite for capture.
        selected.sort((a,b)->{
            int ca=savedReelCount(a),cb=savedReelCount(b);
            return ca==cb?a.normalizedUsername.compareTo(b.normalizedUsername):Integer.compare(ca,cb);
        });
        List<String> owners=new ArrayList<>();for(Profile profile:selected)owners.add(profile.normalizedUsername);
        ProfileAccessibilityService.stopCapture();
        runLoading("Preparing account analysis…", () -> {
            ProfileAccessibilityService.prepareCaptureSession(this);
            DirectAnalysisBatchRunner.arm(this,owners);
            return () -> startActivity(new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS));
        });
    }
    private void startSelectedCounts(){
        List<String> owners=new ArrayList<>();
        for(Profile profile:loadedProfiles)if(isSelectedForBatch(profile)&&
                ("complete".equals(profile.details.optString("capture_status"))||profile.details.optJSONObject("desktop_profile")!=null))owners.add(profile.normalizedUsername);
        if(owners.isEmpty()){android.widget.Toast.makeText(this,"Select profiles with saved profile details first",android.widget.Toast.LENGTH_LONG).show();return;}
        ProfileAccessibilityService.stopCapture();
        runLoading("Preparing reel counts…", () -> {
            ProfileAccessibilityService.prepareCaptureSession(this);
            GridCountBatchRunner.arm(this,owners);
            return () -> startActivity(new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS));
        });
    }
    private boolean isSelectedForBatch(Profile profile) {
        return selectedProfiles.contains(profile.normalizedUsername)
                && ProfileWorkflowState.of(profile,catalogQueue).canRunInBatch();
    }
    private int savedReelCount(Profile profile){
        JSONObject analysis=profile.details.optJSONObject("complete_analysis");
        if(analysis!=null && analysis.optBoolean("scan_complete"))return analysis.optInt("total_reels",Integer.MAX_VALUE);
        if(profile.details.has("reels_count") && !profile.details.isNull("reels_count"))return profile.details.optInt("reels_count",Integer.MAX_VALUE);
        JSONObject desktop=profile.details.optJSONObject("desktop_workflow");
        if(desktop!=null&&desktop.optBoolean("grid_complete"))return desktop.optInt("reel_count",Integer.MAX_VALUE);
        return Integer.MAX_VALUE;
    }

    private void renderReels() {
        runLoading("Loading saved reels…", () -> {
            List<Reel> reels = ReelStore.read(this);
            return () -> renderReels(reels);
        });
    }

    private void renderReels(List<Reel> reels) {
        if (reelList == null) return;
        reelList.removeAllViews();
        savedReelCount=reels.size();
        updateHeaderCount();
        if (reelCount != null) reelCount.setText(reels.size() + (reels.size() == 1 ? " REEL" : " REELS"));
        if (reels.isEmpty()) {
            reelList.addView(UiStyles.text(this, "Nothing saved yet", 24, 0xFF312E81, true), margin(0, 20, 0, 0));
            return;
        }
        for (Reel reel : reels) reelList.addView(buildReelRow(reel));
    }

    private View buildReelRow(Reel reel) {
        String identity=reel.shortcode.isEmpty()?"captured:"+reel.capturedAt+":"+reel.account:"shortcode:"+reel.shortcode;
        String account=reel.account.isEmpty()?"Reel":"@"+reel.account;
        String label=account+" · "+(reel.shortcode.isEmpty()?ProfileDetailsView.dateTime(reel.capturedAt):reel.shortcode);
        return CollapsibleEntryView.create(this,"reel:"+identity,label,"reel "+label,reel.hasErrors(),0xFF312E81,()->buildReelDetails(reel));
    }

    private View buildReelDetails(Reel reel) {
        LinearLayout row = new LinearLayout(this);
        row.setOrientation(LinearLayout.VERTICAL);
        row.setPadding(0, UiStyles.dp(this, 16), 0, UiStyles.dp(this, 16));
        String title = reel.shortcode.isEmpty() ? "Reel capture" : reel.shortcode;
        row.addView(UiStyles.text(this, title, 17, 0xFF312E81, true));
        String account = reel.account.isEmpty() ? "Account unavailable" : "@" + reel.account;
        row.addView(UiStyles.text(this, account, 12, 0xFF555555, false), margin(0, 4, 0, 0));
        if(!reel.url.isEmpty()){
            TextView link=UiStyles.text(this,reel.url,12,0xFF312E81,false);link.setTextIsSelectable(true);
            row.addView(link,margin(0,6,0,0));
            row.addView(UiStyles.button(this,"OPEN REEL",v->{
                Intent intent=new Intent(Intent.ACTION_VIEW,android.net.Uri.parse(reel.url));intent.setPackage(CaptureSession.INSTAGRAM_PACKAGE);
                try{startActivity(intent);}catch(android.content.ActivityNotFoundException unavailable){startActivity(new Intent(Intent.ACTION_VIEW,android.net.Uri.parse(reel.url)));}
            },false),margin(0,8,0,0));
        }else row.addView(UiStyles.text(this,reel.urlError==null?"Reel URL · Not captured":"Reel URL · Failed — "+reel.urlError,12,reel.urlError==null?0xFF555555:0xFF9A3412,reel.urlError!=null),margin(0,6,0,0));
        String summary = "Likes " + metric(reel, "likes", reel.likes, reel.likesError)
                + "  ·  Plays " + metric(reel, "views_or_plays", reel.viewsOrPlays, reel.viewsOrPlaysError)
                + "  ·  Comments " + metric(reel, "comments", reel.comments, reel.commentsError);
        row.addView(UiStyles.text(this, summary, 13, Color.BLACK, true), margin(0, 10, 0, 0));
        String caption = reel.caption.isEmpty() ? (reel.captionError == null ? "Caption unavailable" : reel.captionError) : reel.caption;
        TextView captionView = UiStyles.text(this, caption, 14, Color.BLACK, false);
        captionView.setLineSpacing(UiStyles.dp(this, 2), 1.0f);
        row.addView(captionView, margin(0, 8, 0, 0));
        String details = "Date " + (reel.datePosted.isEmpty() ? (reel.datePostedError == null ? "Unavailable" : "ERROR") : reel.datePosted)
                + "  ·  Shares " + metric(reel, "shares", reel.shares, reel.sharesError)
                + "  ·  Reposts " + metric(reel, "reposts", reel.reposts, reel.repostsError)
                + "  ·  Saves " + metric(reel, "saves", reel.saves, reel.savesError);
        row.addView(UiStyles.text(this, details, 11, 0xFF555555, false), margin(0, 8, 0, 0));
        row.addView(UiStyles.rule(this, 0xFFE0E0E0, 1), ruleMargin(0xFFE0E0E0, 1, 0, 14, 0, 0));
        return row;
    }

    private String metric(Reel reel, String field, Long value, String error) {
        if (value != null) return Long.toString(value);
        if (reel.metricNotExposed(field)) return "Not exposed";
        if (field.equals("likes") && "owner_only".equals(reel.likesAvailability)) return "Hidden";
        return error == null ? "Unavailable" : "ERROR";
    }

    private String normalizeSearchQuery(String query) {
        String normalized = query.trim();
        if (normalized.startsWith("@")) normalized = normalized.substring(1);
        if (normalized.startsWith("https://")) normalized = normalized.substring(8);
        else if (normalized.startsWith("http://")) normalized = normalized.substring(7);
        if (normalized.startsWith("www.")) normalized = normalized.substring(4);
        return normalized;
    }

    private View buildNoMatchesState() {
        LinearLayout empty = new LinearLayout(this);
        empty.setOrientation(LinearLayout.VERTICAL);
        empty.setPadding(0, UiStyles.dp(this, 22), 0, UiStyles.dp(this, 22));
        empty.addView(UiStyles.text(this, "No matching profile", 24, Color.BLACK, true), margin(0, 20, 0, 0));
        return empty;
    }

    private View buildEmptyState() {
        LinearLayout empty = new LinearLayout(this);
        empty.setOrientation(LinearLayout.VERTICAL);
        empty.setPadding(0, UiStyles.dp(this, 22), 0, UiStyles.dp(this, 22));
        empty.addView(UiStyles.text(this, "Nothing saved yet", 24, Color.BLACK, true), margin(0, 20, 0, 0));
        return empty;
    }

    private View buildProfileRow(Profile profile) {
        ProfileWorkflowState state=ProfileWorkflowState.of(profile,catalogQueue);
        String label="@"+profile.username;
        boolean partial=state.issue!=ProfileWorkflowState.Issue.NONE;
        return CollapsibleEntryView.create(this,"profile:"+profile.normalizedUsername,label,state.summary(),
                "profile @"+profile.username,profile.captureFailed()||partial,Color.BLACK,()->buildProfileDetails(profile));
    }

    private View buildProfileDetails(Profile profile) {
        LinearLayout row = new LinearLayout(this);
        row.setOrientation(LinearLayout.VERTICAL);
        row.setPadding(0, UiStyles.dp(this, 14), 0, UiStyles.dp(this, 14));
        boolean archived=profile.details.optBoolean("excluded_from_collection");
        LinearLayout actions=new LinearLayout(this);actions.setGravity(Gravity.CENTER_VERTICAL);
        actions.addView(profileAction(R.drawable.lucide_archive,archived?"Restore":"Archive",v->{
            runLoading(archived ? "Restoring profile…" : "Archiving profile…", () -> {
                boolean saved = ProfileStore.setExcluded(this,profile.normalizedUsername,!archived);
                return () -> {
                    if (saved) refreshScreen();
                    else android.widget.Toast.makeText(this,"Could not update profile",android.widget.Toast.LENGTH_LONG).show();
                };
            });
        }),new LinearLayout.LayoutParams(0,UiStyles.dp(this,40),1));
        if(!profile.details.has("capture_status"))actions.addView(profileAction(R.drawable.lucide_pencil,"Rename",v->showEditUsername(profile)),
                new LinearLayout.LayoutParams(0,UiStyles.dp(this,40),1));
        actions.addView(profileAction(R.drawable.lucide_plus,"Add reels",v->showAddReelUrls(profile)),
                new LinearLayout.LayoutParams(0,UiStyles.dp(this,40),1));
        row.addView(actions,margin(0,0,0,12));
        String captureStatus = profile.details.optString("capture_status", "username_only");
        row.addView(UiStyles.text(this, "failed".equals(captureStatus) ? "Profile fetch failed"
                : "complete".equals(captureStatus) ? "Profile details saved"
                : "Username only", 12,
                profile.captureFailed() ? 0xFF9A3412 : 0xFF555555, true), margin(0, 5, 0, 0));
        row.addView(UiStyles.text(this, "instagram.com/" + profile.normalizedUsername + "/", 12, 0xFF555555, false), margin(0, 5, 0, 0));
        if(profile.details.has("reels_count")&&!profile.details.isNull("reels_count"))
            row.addView(UiStyles.text(this,"Verified reel count · "+profile.details.optInt("reels_count"),12,Color.BLACK,true),margin(0,7,0,0));
        if(profile.details.has("batch_issue"))
            row.addView(UiStyles.text(this,"Last batch issue · "+profile.details.optString("batch_issue"),12,0xFF9A3412,false),margin(0,7,0,0));
        row.addView(ProfileDetailsView.create(this, profile), margin(0, 10, 0, 0));
        row.addView(UiStyles.rule(this, 0xFFDDDDDD, 1), ruleMargin(0xFFDDDDDD, 1, 0, 14, 0, 0));
        return row;
    }
    private View profileAction(int icon,String label,View.OnClickListener action){
        LinearLayout item=new LinearLayout(this);item.setGravity(Gravity.CENTER_VERTICAL);
        item.setPadding(UiStyles.dp(this,10),0,UiStyles.dp(this,10),0);
        ImageView image=new ImageView(this);image.setImageResource(icon);
        item.addView(image,new LinearLayout.LayoutParams(UiStyles.dp(this,17),UiStyles.dp(this,17)));
        TextView text=UiStyles.text(this,label,12,UiStyles.MUTED,true);
        item.addView(text,margin(8,0,0,0));
        item.setOnClickListener(action);item.setContentDescription(label+" profile");return item;
    }

    private void openAccessibilitySettings() {
        if (!isAccessibilityEnabled()) ProfileAccessibilityService.prepareCaptureSession(this);
        startActivity(new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS));
    }

    private boolean isAccessibilityEnabled() {
        String enabled = Settings.Secure.getString(getContentResolver(), Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES);
        if (TextUtils.isEmpty(enabled)) return false;
        ComponentName expected = new ComponentName(this, ProfileAccessibilityService.class);
        for (String service : enabled.split(":")) {
            if (expected.equals(ComponentName.unflattenFromString(service))) return true;
        }
        return false;
    }

    private View spacer(int height) {
        View view = new View(this);
        view.setLayoutParams(new LinearLayout.LayoutParams(1, UiStyles.dp(this, height)));
        return view;
    }

    private LinearLayout.LayoutParams margin(int left, int top, int right, int bottom) {
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(-1, -2);
        params.setMargins(UiStyles.dp(this, left), UiStyles.dp(this, top), UiStyles.dp(this, right), UiStyles.dp(this, bottom));
        return params;
    }

    private LinearLayout.LayoutParams ruleMargin(int color, int height, int left, int top, int right, int bottom) {
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(-1, UiStyles.dp(this, height));
        params.setMargins(UiStyles.dp(this, left), UiStyles.dp(this, top), UiStyles.dp(this, right), UiStyles.dp(this, bottom));
        return params;
    }
}
