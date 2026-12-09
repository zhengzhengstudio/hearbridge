package cn.zhengzhengstudio.boardgames;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

/**
 * 在 App 内打开已上线的网页版象棋（Pikafish WASM 引擎）。
 * 加载失败时回退系统浏览器，原生对局逻辑完全不受影响。
 */
public final class PikafishWebViewActivity extends Activity {
    public static final String EXTRA_URL = "pikafish_url";
    private static final String FALLBACK_URL = "https://zhengzhengstudio.cn/boardgames/chess.html";

    private WebView web;
    private boolean openedExternally;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        String target = getIntent() == null ? null : getIntent().getStringExtra(EXTRA_URL);
        if (target == null || !target.startsWith("https://zhengzhengstudio.cn/")) {
            target = FALLBACK_URL;
        }
        final String url = target;

        web = new WebView(this);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String requested) {
                if (requested != null && requested.startsWith("https://zhengzhengstudio.cn/")) return false;
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(requested)));
                } catch (Exception ignored) {
                    // 外链打不开就留在当前页
                }
                return true;
            }

            @Override
            public void onReceivedError(WebView view, int errorCode, String description, String failingUrl) {
                if (failingUrl != null && failingUrl.equals(url)) openExternally(url);
            }
        });
        setContentView(web);
        try {
            web.loadUrl(url);
        } catch (Exception e) {
            openExternally(url);
        }
    }

    @Override
    public void onBackPressed() {
        if (web != null && web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }

    @Override
    protected void onDestroy() {
        if (web != null) {
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }

    private void openExternally(String url) {
        if (openedExternally) return;
        openedExternally = true;
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
            Toast.makeText(this, "已在浏览器打开 Pikafish 象棋", Toast.LENGTH_SHORT).show();
            finish();
        } catch (Exception ignored) {
            Toast.makeText(this, "无法打开网页版象棋，请检查网络", Toast.LENGTH_LONG).show();
        }
    }
}
