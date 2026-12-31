package rf.labyrinth;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.IOException;

// Обёртка: игра — это index.html из assets/www во встроенном браузере. Интернет нужен для обновления (Updater) и сетевой игры.
// Файлы отдаются с постоянного адреса https://game.invalid, чтобы сохранения (localStorage) не терялись.
public class MainActivity extends Activity {
    private static final String HOST = "game.invalid";
    private WebView web;
    private Updater updater;
    private Updater.Manifest found;
    private volatile boolean busy, online;

    // Мост для страницы: window.LabApp. Ответы приходят в window.appUpdate(статус, текст).
    private class Bridge {
        // Идёт сетевая игра: держим приложение живым в фоне (KeepAliveService).
        @JavascriptInterface public void keepAlive(boolean on) {
            runOnUiThread(() -> {
                online = on; Intent i = new Intent(MainActivity.this, KeepAliveService.class);
                if (!on) { stopService(i); return; }
                if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 11);
                try { if (Build.VERSION.SDK_INT >= 26) startForegroundService(i); else startService(i); } catch (Exception e) { /* связь держится, только пока игра на экране */ }
            });
        }
        @JavascriptInterface public void ready() { updater.started(); }
        @JavascriptInterface public void check() {
            work(() -> { found = updater.look(); if (found == null) tell("latest", ""); else tell("available", found.date + "|" + found.notes); });
        }
        @JavascriptInterface public void install() {
            work(() -> {
                if (found == null) { tell("error", ""); return; }
                updater.install(found, p -> tell("progress", String.valueOf(p))); found = null;
                runOnUiThread(() -> { web.clearCache(true); web.loadUrl("https://" + HOST + "/index.html"); });
            });
        }
    }
    private interface Job { void run() throws IOException; }
    private void work(Job job) {
        if (busy) return; busy = true;
        new Thread(() -> { try { job.run(); } catch (Exception e) { tell("error", String.valueOf(e.getMessage())); } finally { busy = false; } }).start();
    }
    private void tell(String status, String text) {
        runOnUiThread(() -> web.evaluateJavascript("window.appUpdate && window.appUpdate(" + JSONObject.quote(status) + "," + JSONObject.quote(text) + ")", null));
    }

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        try { updater = new Updater(getFilesDir(), p -> getAssets().open("www/" + p)); } catch (IOException e) { throw new IllegalStateException(e); }
        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setTextZoom(100);
        web.addJavascriptInterface(new Bridge(), "LabApp");
        web.setBackgroundColor(0xFF15110C);
        web.setOverScrollMode(WebView.OVER_SCROLL_NEVER);
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
                Uri u = req.getUrl();
                if (!HOST.equals(u.getHost())) return null;
                String path = u.getPath() == null || u.getPath().equals("/") ? "index.html" : u.getPath().substring(1);
                try {
                    return new WebResourceResponse(mime(path), path.endsWith(".webp") || path.endsWith(".png") || path.endsWith(".woff2") ? null : "utf-8", updater.open(path));
                } catch (IOException e) {
                    return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", null, new ByteArrayInputStream(new byte[0]));
                }
            }
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) { return !HOST.equals(req.getUrl().getHost()); }
        });
        setContentView(web);
        web.loadUrl("https://" + HOST + "/index.html");
    }

    private static String mime(String p) {
        if (p.endsWith(".html")) return "text/html";
        if (p.endsWith(".js")) return "text/javascript";
        if (p.endsWith(".css")) return "text/css";
        if (p.endsWith(".webp")) return "image/webp";
        if (p.endsWith(".png")) return "image/png";
        if (p.endsWith(".woff2")) return "font/woff2";
        return "application/octet-stream";
    }

    @Override protected void onPause() { super.onPause(); if (!online) web.onPause(); }
    @Override protected void onResume() { super.onResume(); web.onResume(); }

    // «Назад» закрывает открытое окно в игре, в главном меню — выходит.
    @Override
    public void onBackPressed() {
        web.evaluateJavascript("!!(window.Game && Game.back())", v -> { if (!"true".equals(v)) finish(); });
    }
}
