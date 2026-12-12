package com.wavelord.whatweeating;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Outline;
import android.graphics.PixelFormat;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.text.InputType;
import android.util.DisplayMetrics;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewOutlineProvider;
import android.view.WindowManager;
import android.view.inputmethod.EditorInfo;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;
import androidx.core.content.ContextCompat;
import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

public class FloatingBuddy {
    private static final String PREFS = "wwe_overlay_prefs";
    private static final String KEY_X = "buddy_x";
    private static final String KEY_Y = "buddy_y";
    private static final String GROQ_CHAT_URL = "https://wavelord-what-we-eating.netlify.app/.netlify/functions/groq-chat";
    private static final int DRAG_THRESHOLD_PX = 12;
    private static final long JUST_DRAGGED_COOLDOWN_MS = 250L;

    public interface ServiceHost {
        void onExitOverlay();
    }

    private final Context ctx;
    private final WindowManager wm;
    private final WindowManager.LayoutParams bubbleParams;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final ServiceHost host;
    private final int bubblePx;

    private TextView bubble;
    private LinearLayout menuView;
    private LinearLayout chatView;
    private SpeechRecognizer speechRecognizer;
    private boolean isListening = false;

    private final List<JSONObject> chatHistory = new ArrayList<>();

    private int startX, startY;
    private float touchX, touchY;
    private boolean moved = false;
    private long lastDragEndMs = 0L;

    public FloatingBuddy(Context ctx, ServiceHost host) {
        this.ctx = ctx;
        this.host = host;
        this.wm = (WindowManager) ctx.getSystemService(Context.WINDOW_SERVICE);
        this.bubblePx = dp(60);

        int type = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
                : WindowManager.LayoutParams.TYPE_PHONE;

        bubbleParams = new WindowManager.LayoutParams(
                bubblePx,
                bubblePx,
                type,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
                PixelFormat.TRANSLUCENT
        );
        bubbleParams.gravity = Gravity.TOP | Gravity.START;

        SharedPreferences sp = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        bubbleParams.x = sp.getInt(KEY_X, dp(16));
        bubbleParams.y = sp.getInt(KEY_Y, dp(220));
        clampPosition();
    }

    private int dp(int v) {
        return Math.round(TypedValue.applyDimension(
                TypedValue.COMPLEX_UNIT_DIP, v, ctx.getResources().getDisplayMetrics()
        ));
    }

    private DisplayMetrics getMetrics() {
        DisplayMetrics dm = new DisplayMetrics();
        if (wm != null && wm.getDefaultDisplay() != null) {
            wm.getDefaultDisplay().getMetrics(dm);
        }
        return dm;
    }

    private void clampPosition() {
        DisplayMetrics dm = getMetrics();
        int maxX = Math.max(0, dm.widthPixels - bubblePx);
        int maxY = Math.max(dp(24), dm.heightPixels - bubblePx - dp(24));
        bubbleParams.x = Math.max(0, Math.min(maxX, bubbleParams.x));
        bubbleParams.y = Math.max(dp(24), Math.min(maxY, bubbleParams.y));
    }

    private void savePosition() {
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                .edit()
                .putInt(KEY_X, bubbleParams.x)
                .putInt(KEY_Y, bubbleParams.y)
                .apply();
    }

    private int getOverlayType() {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
                : WindowManager.LayoutParams.TYPE_PHONE;
    }

    public void show() {
        if (bubble != null || wm == null) return;

        bubble = new TextView(ctx);
        bubble.setText("\uD83C\uDF54");
        bubble.setTextSize(TypedValue.COMPLEX_UNIT_SP, 28);
        bubble.setGravity(Gravity.CENTER);
        bubble.setPadding(18, 18, 18, 18);

        GradientDrawable bg = new GradientDrawable();
        bg.setShape(GradientDrawable.OVAL);
        bg.setColor(Color.parseColor("#FF4D2E"));
        bg.setStroke(dp(2), Color.WHITE);
        bubble.setBackground(bg);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            bubble.setElevation(dp(8));
            bubble.setClipToOutline(true);
            bubble.setOutlineProvider(new ViewOutlineProvider() {
                @Override
                public void getOutline(View view, Outline outline) {
                    outline.setOval(0, 0, view.getWidth(), view.getHeight());
                }
            });
        }

        bubble.setOnTouchListener(new View.OnTouchListener() {
            @Override
            public boolean onTouch(View v, MotionEvent ev) {
                DisplayMetrics dm = getMetrics();
                int maxX = Math.max(0, dm.widthPixels - bubblePx);
                int maxY = Math.max(dp(24), dm.heightPixels - bubblePx - dp(24));

                switch (ev.getAction()) {
                    case MotionEvent.ACTION_DOWN:
                        startX = bubbleParams.x;
                        startY = bubbleParams.y;
                        touchX = ev.getRawX();
                        touchY = ev.getRawY();
                        moved = false;
                        return true;

                    case MotionEvent.ACTION_MOVE: {
                        int dx = (int) (ev.getRawX() - touchX);
                        int dy = (int) (ev.getRawY() - touchY);
                        if (Math.abs(dx) > DRAG_THRESHOLD_PX || Math.abs(dy) > DRAG_THRESHOLD_PX) {
                            moved = true;
                        }
                        bubbleParams.x = Math.max(0, Math.min(maxX, startX + dx));
                        bubbleParams.y = Math.max(dp(24), Math.min(maxY, startY + dy));
                        try {
                            wm.updateViewLayout(bubble, bubbleParams);
                        } catch (Exception ignored) {}
                        return true;
                    }

                    case MotionEvent.ACTION_UP:
                        if (!moved) {
                            if (System.currentTimeMillis() - lastDragEndMs >= JUST_DRAGGED_COOLDOWN_MS) {
                                toggleMenu();
                            }
                        } else {
                            lastDragEndMs = System.currentTimeMillis();
                            bubbleParams.x = (bubbleParams.x + bubblePx / 2 < dm.widthPixels / 2)
                                    ? dp(8)
                                    : Math.max(0, maxX - dp(8));
                            clampPosition();
                            savePosition();
                            try {
                                wm.updateViewLayout(bubble, bubbleParams);
                            } catch (Exception ignored) {}
                        }
                        return true;
                }
                return false;
            }
        });

        clampPosition();
        try {
            wm.addView(bubble, bubbleParams);
        } catch (Exception ignored) {}
    }

    public void toggleMenu() {
        if (chatView != null) {
            hideChat();
            return;
        }
        if (menuView != null) {
            hideMenu();
        } else {
            showMenu();
        }
    }

    public void showMenu() {
        if (menuView != null || wm == null) return;
        hideChat();

        DisplayMetrics dm = getMetrics();
        int width = Math.min(Math.max(dp(260), dm.widthPixels - dp(24)), dp(560));

        WindowManager.LayoutParams menuParams = new WindowManager.LayoutParams(
                width,
                WindowManager.LayoutParams.WRAP_CONTENT,
                getOverlayType(),
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_WATCH_OUTSIDE_TOUCH,
                PixelFormat.TRANSLUCENT
        );
        menuParams.gravity = Gravity.BOTTOM | Gravity.CENTER_HORIZONTAL;
        menuParams.y = dp(84);

        menuView = new LinearLayout(ctx);
        menuView.setOrientation(LinearLayout.VERTICAL);
        menuView.setPadding(28, 28, 28, 28);

        GradientDrawable cardBg = new GradientDrawable();
        cardBg.setColor(Color.parseColor("#1C1C22"));
        cardBg.setCornerRadius(dp(18));
        cardBg.setStroke(dp(1), Color.parseColor("#33333C"));
        menuView.setBackground(cardBg);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            menuView.setElevation(dp(14));
            menuView.setClipToOutline(true);
        }

        LinearLayout header = new LinearLayout(ctx);
        header.setOrientation(LinearLayout.HORIZONTAL);
        header.setGravity(Gravity.CENTER_VERTICAL);
        header.setPadding(0, 0, 0, dp(10));

        TextView title = new TextView(ctx);
        title.setText("\uD83C\uDF54 Wave Buddy");
        title.setTextColor(Color.WHITE);
        title.setTextSize(TypedValue.COMPLEX_UNIT_SP, 20);
        title.setTypeface(null, Typeface.BOLD);
        LinearLayout.LayoutParams titleLp = new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f);
        header.addView(title, titleLp);

        TextView closeX = new TextView(ctx);
        closeX.setText("\u2715");
        closeX.setTextColor(Color.WHITE);
        closeX.setTextSize(TypedValue.COMPLEX_UNIT_SP, 20);
        closeX.setPadding(dp(12), dp(4), dp(4), dp(4));
        closeX.setOnClickListener(v -> hideMenu());
        header.addView(closeX);

        menuView.addView(header);

        menuView.addView(makeMenuButton("\uD83D\uDCF1 Return to App", this::returnToApp));
        menuView.addView(makeMenuButton("\uD83D\uDCAC Talk to AI", this::showChat));
        menuView.addView(makeMenuButton("\uD83D\uDEAA Exit App", this::exitApp));

        menuView.setOnTouchListener((v, event) -> {
            if (event.getAction() == MotionEvent.ACTION_OUTSIDE) {
                hideMenu();
                return true;
            }
            return false;
        });

        try {
            wm.addView(menuView, menuParams);
        } catch (Exception ignored) {}
    }

    private TextView makeMenuButton(String label, Runnable onClick) {
        TextView btn = new TextView(ctx);
        btn.setText(label);
        btn.setTextColor(Color.WHITE);
        btn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 18);
        btn.setTypeface(null, Typeface.BOLD);
        btn.setGravity(Gravity.START | Gravity.CENTER_VERTICAL);
        btn.setBackgroundColor(Color.TRANSPARENT);
        btn.setPadding(dp(8), 28, dp(8), 28);

        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
        );
        lp.topMargin = dp(8);
        btn.setLayoutParams(lp);
        btn.setOnClickListener(v -> onClick.run());
        return btn;
    }

    public void showChat() {
        if (chatView != null || wm == null) return;
        hideMenu();

        DisplayMetrics dm = getMetrics();
        int width = Math.min(Math.max(dp(280), dm.widthPixels - dp(24)), dp(560));
        int maxMsgsPx = Math.max(dp(180), Math.round(dm.heightPixels * 0.48f));

        WindowManager.LayoutParams chatParams = new WindowManager.LayoutParams(
                width,
                WindowManager.LayoutParams.WRAP_CONTENT,
                getOverlayType(),
                WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL | WindowManager.LayoutParams.FLAG_WATCH_OUTSIDE_TOUCH,
                PixelFormat.TRANSLUCENT
        );
        chatParams.gravity = Gravity.BOTTOM | Gravity.CENTER_HORIZONTAL;
        chatParams.y = dp(84);
        chatParams.softInputMode = WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE
                | WindowManager.LayoutParams.SOFT_INPUT_STATE_VISIBLE;

        chatView = new LinearLayout(ctx);
        chatView.setOrientation(LinearLayout.VERTICAL);
        chatView.setPadding(24, 24, 24, 24);

        GradientDrawable cardBg = new GradientDrawable();
        cardBg.setColor(Color.parseColor("#1C1C22"));
        cardBg.setCornerRadius(dp(18));
        cardBg.setStroke(dp(1), Color.parseColor("#33333C"));
        chatView.setBackground(cardBg);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            chatView.setElevation(dp(14));
            chatView.setClipToOutline(true);
        }

        LinearLayout header = new LinearLayout(ctx);
        header.setOrientation(LinearLayout.HORIZONTAL);
        header.setGravity(Gravity.CENTER_VERTICAL);
        header.setPadding(0, 0, 0, dp(10));

        TextView backBtn = new TextView(ctx);
        backBtn.setText("\u2190");
        backBtn.setTextColor(Color.WHITE);
        backBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 20);
        backBtn.setPadding(dp(4), dp(4), dp(12), dp(4));
        backBtn.setOnClickListener(v -> {
            hideChat();
            showMenu();
        });
        header.addView(backBtn);

        TextView title = new TextView(ctx);
        title.setText("\uD83C\uDF54 Wave Buddy - Talk to AI");
        title.setTextColor(Color.WHITE);
        title.setTextSize(TypedValue.COMPLEX_UNIT_SP, 18);
        title.setTypeface(null, Typeface.BOLD);
        LinearLayout.LayoutParams titleLp = new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f);
        header.addView(title, titleLp);

        TextView closeX = new TextView(ctx);
        closeX.setText("\u2715");
        closeX.setTextColor(Color.WHITE);
        closeX.setTextSize(TypedValue.COMPLEX_UNIT_SP, 20);
        closeX.setPadding(dp(12), dp(4), dp(4), dp(4));
        closeX.setOnClickListener(v -> hideChat());
        header.addView(closeX);

        chatView.addView(header);

        ScrollView scrollView = new ScrollView(ctx);
        scrollView.setVerticalScrollBarEnabled(true);
        LinearLayout.LayoutParams scrollLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                maxMsgsPx
        );
        scrollView.setLayoutParams(scrollLp);

        LinearLayout msgContainer = new LinearLayout(ctx);
        msgContainer.setOrientation(LinearLayout.VERTICAL);
        msgContainer.setPadding(0, dp(4), 0, dp(8));
        scrollView.addView(msgContainer);
        chatView.addView(scrollView);

        if (chatHistory.isEmpty()) {
            addChatBubble(msgContainer, scrollView, "Yo! I'm Wave Buddy \uD83C\uDF54 Ask me anything right here while your app stays collapsed!", false);
        } else {
            for (JSONObject item : chatHistory) {
                boolean isMe = "user".equals(item.optString("role"));
                addChatBubble(msgContainer, scrollView, item.optString("content"), isMe);
            }
        }

        LinearLayout inputRow = new LinearLayout(ctx);
        inputRow.setOrientation(LinearLayout.HORIZONTAL);
        inputRow.setGravity(Gravity.CENTER_VERTICAL);
        LinearLayout.LayoutParams rowLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
        );
        rowLp.topMargin = dp(10);
        inputRow.setLayoutParams(rowLp);

        EditText input = new EditText(ctx);
        input.setHint("Ask Wave Buddy anything...");
        input.setHintTextColor(Color.parseColor("#B5B5C2"));
        input.setTextColor(Color.WHITE);
        input.setTextSize(TypedValue.COMPLEX_UNIT_SP, 16);
        input.setSingleLine(true);
        input.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_SENTENCES);
        input.setImeOptions(EditorInfo.IME_ACTION_SEND);
        input.setPadding(dp(12), dp(10), dp(12), dp(10));

        GradientDrawable inputBg = new GradientDrawable();
        inputBg.setColor(Color.parseColor("#2A2A33"));
        inputBg.setCornerRadius(dp(12));
        input.setBackground(inputBg);

        LinearLayout.LayoutParams inputLp = new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f);
        input.setLayoutParams(inputLp);

        TextView micBtn = new TextView(ctx);
        micBtn.setText("\uD83C\uDFA4");
        micBtn.setTextColor(Color.WHITE);
        micBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 18);
        micBtn.setGravity(Gravity.CENTER);
        micBtn.setPadding(dp(12), dp(10), dp(12), dp(10));
        GradientDrawable micBg = new GradientDrawable();
        micBg.setColor(Color.parseColor("#2A2A33"));
        micBg.setCornerRadius(dp(12));
        micBtn.setBackground(micBg);
        LinearLayout.LayoutParams micLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
        );
        micLp.leftMargin = dp(8);
        micBtn.setLayoutParams(micLp);

        TextView sendBtn = new TextView(ctx);
        sendBtn.setText("Send");
        sendBtn.setTextColor(Color.WHITE);
        sendBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 16);
        sendBtn.setTypeface(null, Typeface.BOLD);
        sendBtn.setGravity(Gravity.CENTER);
        sendBtn.setPadding(dp(16), dp(10), dp(16), dp(10));
        GradientDrawable sendBg = new GradientDrawable();
        sendBg.setColor(Color.parseColor("#FF4D2E"));
        sendBg.setCornerRadius(dp(12));
        sendBtn.setBackground(sendBg);
        LinearLayout.LayoutParams sendLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
        );
        sendLp.leftMargin = dp(8);
        sendBtn.setLayoutParams(sendLp);

        Runnable doSend = () -> {
            String text = input.getText().toString().trim();
            if (text.isEmpty()) return;
            input.setText("");
            sendChatQuery(text, msgContainer, scrollView);
        };

        sendBtn.setOnClickListener(v -> doSend.run());
        input.setOnEditorActionListener((v, actionId, event) -> {
            if (actionId == EditorInfo.IME_ACTION_SEND
                    || (event != null && event.getKeyCode() == KeyEvent.KEYCODE_ENTER && event.getAction() == KeyEvent.ACTION_DOWN)) {
                doSend.run();
                return true;
            }
            return false;
        });

        micBtn.setOnClickListener(v -> startOverlayVoice(input, micBtn, msgContainer, scrollView));

        inputRow.addView(input);
        inputRow.addView(micBtn);
        inputRow.addView(sendBtn);
        chatView.addView(inputRow);

        chatView.setOnTouchListener((v, event) -> {
            if (event.getAction() == MotionEvent.ACTION_OUTSIDE) {
                hideChat();
                return true;
            }
            return false;
        });

        try {
            wm.addView(chatView, chatParams);
            input.requestFocus();
        } catch (Exception ignored) {}
    }

    private TextView addChatBubble(LinearLayout container, ScrollView scrollView, String text, boolean isMe) {
        TextView msg = new TextView(ctx);
        msg.setText(text);
        msg.setTextColor(Color.WHITE);
        msg.setTextSize(TypedValue.COMPLEX_UNIT_SP, 16);
        msg.setPadding(dp(12), dp(10), dp(12), dp(10));

        GradientDrawable bg = new GradientDrawable();
        bg.setColor(Color.parseColor(isMe ? "#FF4D2E" : "#2A2A33"));
        bg.setCornerRadius(dp(14));
        msg.setBackground(bg);

        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
        );
        lp.topMargin = dp(8);
        lp.gravity = isMe ? Gravity.END : Gravity.START;
        msg.setLayoutParams(lp);

        container.addView(msg);
        scrollView.post(() -> scrollView.fullScroll(View.FOCUS_DOWN));
        return msg;
    }

    private void sendChatQuery(String query, LinearLayout msgContainer, ScrollView scrollView) {
        addChatBubble(msgContainer, scrollView, query, true);
        try {
            JSONObject userMsg = new JSONObject();
            userMsg.put("role", "user");
            userMsg.put("content", query);
            chatHistory.add(userMsg);
            while (chatHistory.size() > 12) chatHistory.remove(0);
        } catch (Exception ignored) {}

        TextView thinkingView = addChatBubble(msgContainer, scrollView, "Thinking...", false);

        new Thread(() -> {
            String replyText;
            HttpURLConnection conn = null;
            try {
                URL url = new URL(GROQ_CHAT_URL);
                conn = (HttpURLConnection) url.openConnection();
                conn.setRequestMethod("POST");
                conn.setConnectTimeout(15000);
                conn.setReadTimeout(15000);
                conn.setDoOutput(true);
                conn.setRequestProperty("Content-Type", "application/json");

                JSONObject payload = new JSONObject();
                payload.put("message", query);
                payload.put("mode", "general");
                JSONArray msgs = new JSONArray();
                for (JSONObject m : chatHistory) msgs.put(m);
                payload.put("messages", msgs);

                byte[] bytes = payload.toString().getBytes(StandardCharsets.UTF_8);
                try (OutputStream os = conn.getOutputStream()) {
                    os.write(bytes);
                }

                int code = conn.getResponseCode();
                InputStream is = (code >= 200 && code < 300) ? conn.getInputStream() : conn.getErrorStream();
                StringBuilder sb = new StringBuilder();
                if (is != null) {
                    try (BufferedReader br = new BufferedReader(new InputStreamReader(is, StandardCharsets.UTF_8))) {
                        String line;
                        while ((line = br.readLine()) != null) sb.append(line);
                    }
                }

                JSONObject resJson = new JSONObject(sb.toString());
                if (code >= 200 && code < 300) {
                    replyText = resJson.optString("reply", resJson.optString("answer", resJson.optString("text", "")));
                    if (replyText.isEmpty()) replyText = "No reply right now — try again!";
                } else {
                    replyText = "AI error: " + resJson.optString("error", "Status " + code);
                }
            } catch (Exception e) {
                replyText = "Could not reach AI right now — check internet and try again.";
            } finally {
                if (conn != null) conn.disconnect();
            }

            final String finalReply = replyText;
            mainHandler.post(() -> {
                thinkingView.setText(finalReply);
                try {
                    JSONObject aiMsg = new JSONObject();
                    aiMsg.put("role", "assistant");
                    aiMsg.put("content", finalReply);
                    chatHistory.add(aiMsg);
                    while (chatHistory.size() > 12) chatHistory.remove(0);
                } catch (Exception ignored) {}
                scrollView.post(() -> scrollView.fullScroll(View.FOCUS_DOWN));
            });
        }).start();
    }

    private void startOverlayVoice(EditText input, TextView micBtn, LinearLayout msgContainer, ScrollView scrollView) {
        if (ContextCompat.checkSelfPermission(ctx, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            Toast.makeText(ctx, "Voice permission off — type instead or open App to allow mic", Toast.LENGTH_SHORT).show();
            return;
        }
        if (!SpeechRecognizer.isRecognitionAvailable(ctx)) {
            Toast.makeText(ctx, "Voice not supported - type instead", Toast.LENGTH_SHORT).show();
            return;
        }
        stopVoice();
        try {
            speechRecognizer = SpeechRecognizer.createSpeechRecognizer(ctx);
            speechRecognizer.setRecognitionListener(new RecognitionListener() {
                @Override
                public void onReadyForSpeech(Bundle params) {
                    isListening = true;
                    micBtn.setText("\u23F9");
                }

                @Override
                public void onBeginningOfSpeech() {}

                @Override
                public void onRmsChanged(float rmsdB) {}

                @Override
                public void onBufferReceived(byte[] buffer) {}

                @Override
                public void onEndOfSpeech() {
                    isListening = false;
                    micBtn.setText("\uD83C\uDFA4");
                }

                @Override
                public void onError(int error) {
                    isListening = false;
                    micBtn.setText("\uD83C\uDFA4");
                    Toast.makeText(ctx, "Voice not supported - type instead", Toast.LENGTH_SHORT).show();
                }

                @Override
                public void onResults(Bundle results) {
                    isListening = false;
                    micBtn.setText("\uD83C\uDFA4");
                    ArrayList<String> matches = results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                    if (matches != null && !matches.isEmpty()) {
                        String spoken = matches.get(0).trim();
                        if (!spoken.isEmpty()) {
                            input.setText("");
                            sendChatQuery(spoken, msgContainer, scrollView);
                        }
                    }
                }

                @Override
                public void onPartialResults(Bundle partialResults) {}

                @Override
                public void onEvent(int eventType, Bundle params) {}
            });

            if (isListening) {
                speechRecognizer.stopListening();
                return;
            }
            Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
            intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
            intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, "en-US");
            intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
            speechRecognizer.startListening(intent);
        } catch (Exception e) {
            micBtn.setText("\uD83C\uDFA4");
            Toast.makeText(ctx, "Voice not supported - type instead", Toast.LENGTH_SHORT).show();
        }
    }

    private void stopVoice() {
        isListening = false;
        if (speechRecognizer != null) {
            try {
                speechRecognizer.destroy();
            } catch (Exception ignored) {}
            speechRecognizer = null;
        }
    }

    public void returnToApp() {
        hide();
        if (host != null) host.onExitOverlay();
        Intent i = new Intent(ctx, MainActivity.class);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK
                | Intent.FLAG_ACTIVITY_SINGLE_TOP
                | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        ctx.startActivity(i);
    }

    public void exitApp() {
        hide();
        if (host != null) host.onExitOverlay();
        MainActivity.finishIfRunning();
        android.os.Process.killProcess(android.os.Process.myPid());
    }

    public void hideMenu() {
        if (menuView != null && wm != null) {
            try {
                wm.removeView(menuView);
            } catch (Exception ignored) {}
            menuView = null;
        }
    }

    public void hideChat() {
        stopVoice();
        if (chatView != null && wm != null) {
            try {
                wm.removeView(chatView);
            } catch (Exception ignored) {}
            chatView = null;
        }
    }

    public void hide() {
        hideMenu();
        hideChat();
        if (bubble != null && wm != null) {
            try {
                wm.removeView(bubble);
            } catch (Exception ignored) {}
            bubble = null;
        }
    }
}
