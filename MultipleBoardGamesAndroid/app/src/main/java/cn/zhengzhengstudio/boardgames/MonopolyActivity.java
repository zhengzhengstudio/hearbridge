/*
 * Decompiled with CFR 0.152.
 */
package cn.zhengzhengstudio.boardgames;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.os.Bundle;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import cn.zhengzhengstudio.boardgames.PropertyRules;
import java.util.Random;
import org.json.JSONArray;
import org.json.JSONObject;

public final class MonopolyActivity
extends Activity {
    PropertyRules rules = new PropertyRules();
    int selected = -1;
    final Random random = new Random();

    public void onCreate(Bundle b) {
        super.onCreate(b);
        this.restore();
        this.render();
    }

    void action(LinearLayout row, String text, Runnable run) {
        Button b = new Button((Context)this);
        b.setText((CharSequence)text);
        b.setOnClickListener(v -> {
            run.run();
            this.render();
        });
        row.addView((View)b, (ViewGroup.LayoutParams)new LinearLayout.LayoutParams(0, -2, 1.0f));
    }

    void render() {
        LinearLayout root = new LinearLayout((Context)this);
        root.setOrientation(1);
        root.setPadding(12, 12, 12, 12);
        root.setBackgroundColor(Color.rgb((int)234, (int)240, (int)232));
        TextView title = new TextView((Context)this);
        title.setTextColor(Color.rgb((int)28, (int)50, (int)39));
        title.setTextSize(16.0f);
        String info = "\u4e2d\u56fd\u5927\u5bcc\u7fc1 \u00b7 24\u57ce\u5355\u9ab0\u89c4\u5219 \u00b7 " + (this.rules.turn == 0 ? "\u4f60" : "\u7535\u8111" + (this.rules.turn + 1)) + "\n" + this.rules.status + "\n";
        for (int p = 0; p < this.rules.players; ++p) {
            info = info + "\u73a9\u5bb6" + (p + 1) + "\uff1a" + (this.rules.bankrupt[p] ? "\u7834\u4ea7" : "\u00a5" + this.rules.cash[p]) + " ";
        }
        title.setText((CharSequence)info);
        root.addView((View)title);
        root.addView((View)new PropertyBoard(), (ViewGroup.LayoutParams)new LinearLayout.LayoutParams(-1, 0, 1.0f));
        LinearLayout row = new LinearLayout((Context)this);
        root.addView((View)row);
        this.action(row, "\u63b7\u9ab0", () -> {
            if (this.rules.turn == 0) {
                this.rules.roll(1 + this.random.nextInt(6));
            }
        });
        this.action(row, "\u8d2d\u4e70", () -> {
            if (this.rules.turn == 0 && !this.rules.buy()) {
                this.rules.status = "\u65e0\u6cd5\u8d2d\u4e70\uff1a\u68c0\u67e5\u4f4d\u7f6e\u3001\u9636\u6bb5\u53ca\u73b0\u91d1\u3002";
            }
        });
        this.action(row, "\u7ed3\u675f\u56de\u5408", () -> {
            if (this.rules.turn == 0) {
                if (this.rules.phase == 1) {
                    this.rules.status = "\u8bf7\u5148\u8d2d\u4e70\u6216\u653e\u5f03\u8d2d\u5730\u3002";
                } else if (this.rules.end()) {
                    this.ai();
                }
            }
        });
        LinearLayout manage = new LinearLayout((Context)this);
        root.addView((View)manage);
        this.action(manage, "\u5efa\u623f", () -> {
            if (this.selected < 0 || this.rules.turn != 0 || !this.rules.build(this.selected)) {
                this.rules.status = "\u9009\u4e2d\u540d\u4e0b\u65e0\u62b5\u62bc\u5730\u4ea7\uff0c\u5728\u63b7\u9ab0\u540e\u7ba1\u7406\uff1b\u6700\u591a3\u623f\u3002";
            }
        });
        this.action(manage, "\u552e\u623f", () -> {
            if (this.selected >= 0 && this.rules.turn == 0) {
                this.rules.sellHouse(this.selected);
            }
        });
        this.action(manage, "\u62b5\u62bc/\u8d4e\u56de", () -> {
            if (this.selected < 0 || this.rules.turn != 0 || !this.rules.mortgage(this.selected)) {
                this.rules.status = "\u62b5\u62bc\u524d\u5148\u552e\u7a7a\u623f\u5c4b\uff1b\u8d4e\u56de\u9700\u672c\u91d1\u52a010%\u3002";
            }
        });
        LinearLayout bottom = new LinearLayout((Context)this);
        root.addView((View)bottom);
        this.action(bottom, "\u653e\u5f03\u8d2d\u5730", () -> {
            if (this.rules.turn == 0) {
                this.rules.buy(false);
            }
        });
        this.action(bottom, "\u65b0\u5c40", () -> new AlertDialog.Builder((Context)this).setItems((CharSequence[])new String[]{"2\u4eba", "3\u4eba", "4\u4eba"}, (d, n) -> {
            this.rules = new PropertyRules();
            this.rules.players = n + 2;
            this.selected = -1;
            this.render();
        }).show());
        this.action(bottom, "\u8fd4\u56de\u5927\u5385", () -> this.finish());
        this.setContentView((View)root);
    }

    void ai() {
        int limit = 8;
        while (this.rules.turn != 0 && this.rules.winner < 0 && limit-- > 0) {
            if (this.rules.phase == 0) {
                this.rules.roll(1 + this.random.nextInt(6));
            }
            if (this.rules.phase == 1 && this.rules.cash[this.rules.turn] > PropertyRules.price(this.rules.position[this.rules.turn]) + 200) {
                this.rules.buy();
            }
            if (this.rules.phase == 1) {
                this.rules.buy(false);
            }
            this.rules.end();
        }
    }

    protected void onPause() {
        super.onPause();
        try {
            JSONObject s = new JSONObject();
            s.put("version", 2);
            s.put("cash", (Object)new JSONArray((Object)this.rules.cash));
            s.put("pos", (Object)new JSONArray((Object)this.rules.position));
            s.put("owner", (Object)new JSONArray((Object)this.rules.owner));
            s.put("houses", (Object)new JSONArray((Object)this.rules.houses));
            s.put("jail", (Object)new JSONArray((Object)this.rules.jail));
            JSONArray m = new JSONArray();
            JSONArray b = new JSONArray();
            for (boolean v : this.rules.mortgaged) {
                m.put(v);
            }
            for (boolean v : this.rules.bankrupt) {
                b.put(v);
            }
            s.put("mortgaged", (Object)m);
            s.put("bankrupt", (Object)b);
            s.put("players", this.rules.players);
            s.put("turn", this.rules.turn);
            s.put("phase", this.rules.phase);
            s.put("winner", this.rules.winner);
            s.put("status", (Object)this.rules.status);
            this.getPreferences(0).edit().putString("resume_v2", s.toString()).apply();
        }
        catch (Exception exception) {
            // empty catch block
        }
    }

    void ints(JSONObject s, String key, int[] values) throws Exception {
        JSONArray a = s.getJSONArray(key);
        for (int i = 0; i < values.length; ++i) {
            values[i] = a.getInt(i);
        }
    }

    void restore() {
        try {
            int i;
            JSONObject s = new JSONObject(this.getPreferences(0).getString("resume_v2", ""));
            if (s.getInt("version") != 2) {
                return;
            }
            this.ints(s, "cash", this.rules.cash);
            this.ints(s, "pos", this.rules.position);
            this.ints(s, "owner", this.rules.owner);
            this.ints(s, "houses", this.rules.houses);
            this.ints(s, "jail", this.rules.jail);
            for (i = 0; i < 24; ++i) {
                this.rules.mortgaged[i] = s.getJSONArray("mortgaged").getBoolean(i);
            }
            for (i = 0; i < 4; ++i) {
                this.rules.bankrupt[i] = s.getJSONArray("bankrupt").getBoolean(i);
            }
            this.rules.players = s.getInt("players");
            this.rules.turn = s.getInt("turn");
            this.rules.phase = s.getInt("phase");
            this.rules.winner = s.getInt("winner");
            this.rules.status = s.getString("status");
        }
        catch (Exception exception) {
            // empty catch block
        }
    }

    final class PropertyBoard
    extends View {
        final Paint paint;
        float side;
        float left;
        float top;
        float cell;
        final int[] colors;

        PropertyBoard() {
            super((Context)MonopolyActivity.this);
            this.paint = new Paint(3);
            this.colors = new int[]{-1682091, -13009706, -12408980, -4551898};
            this.setContentDescription("24\u683c\u4e2d\u56fd\u57ce\u5e02\u68cb\u76d8\uff0c\u70b9\u51fb\u5730\u4ea7\u9009\u62e9\u7ba1\u7406");
        }

        int[] rc(int i) {
            if (i <= 6) {
                return new int[]{6, 6 - i};
            }
            if (i <= 12) {
                return new int[]{12 - i, 0};
            }
            if (i <= 18) {
                return new int[]{0, i - 12};
            }
            return new int[]{i - 18, 6};
        }

        void text(Canvas c, String value, float x, float y, float font, int color) {
            this.paint.setColor(color);
            this.paint.setTextSize(font);
            this.paint.setTextAlign(Paint.Align.CENTER);
            c.drawText(value, x, y, this.paint);
        }

        protected void onDraw(Canvas c) {
            super.onDraw(c);
            this.side = Math.min(this.getWidth(), this.getHeight());
            this.left = ((float)this.getWidth() - this.side) / 2.0f;
            this.top = ((float)this.getHeight() - this.side) / 2.0f;
            this.cell = this.side / 7.0f;
            this.paint.setColor(-2365220);
            c.drawRoundRect(this.left, this.top, this.left + this.side, this.top + this.side, 12.0f, 12.0f, this.paint);
            for (int i = 0; i < 24; ++i) {
                int[] rc = this.rc(i);
                float x = this.left + (float)rc[1] * this.cell;
                float y = this.top + (float)rc[0] * this.cell;
                this.paint.setColor(MonopolyActivity.this.selected == i ? -7284 : (MonopolyActivity.this.rules.mortgaged[i] ? -3025968 : -329490));
                c.drawRoundRect(x + 2.0f, y + 2.0f, x + this.cell - 2.0f, y + this.cell - 2.0f, 8.0f, 8.0f, this.paint);
                if (MonopolyActivity.this.rules.owner[i] >= 0) {
                    this.paint.setColor(this.colors[MonopolyActivity.this.rules.owner[i]]);
                    c.drawRect(x + 3.0f, y + 3.0f, x + this.cell - 3.0f, y + this.cell * 0.1f, this.paint);
                }
                float cx = x + this.cell / 2.0f;
                this.text(c, PropertyRules.NAMES[i], cx, y + this.cell * 0.34f, this.cell * 0.18f, -14664915);
                this.text(c, PropertyRules.property(i) ? "\u00a5" + PropertyRules.price(i) : (i == 0 ? "+2000" : ""), cx, y + this.cell * 0.55f, this.cell * 0.14f, -11377579);
                if (MonopolyActivity.this.rules.owner[i] >= 0) {
                    this.text(c, MonopolyActivity.this.rules.mortgaged[i] ? "\u5df2\u62b5\u62bc" : "\u623f " + MonopolyActivity.this.rules.houses[i], cx, y + this.cell * 0.73f, this.cell * 0.13f, this.colors[MonopolyActivity.this.rules.owner[i]]);
                }
                int token = 0;
                for (int p = 0; p < MonopolyActivity.this.rules.players; ++p) {
                    if (MonopolyActivity.this.rules.bankrupt[p] || MonopolyActivity.this.rules.position[p] != i) continue;
                    this.paint.setColor(this.colors[p]);
                    c.drawCircle(x + this.cell * (0.2f + 0.2f * (float)token++), y + this.cell * 0.88f, this.cell * 0.07f, this.paint);
                }
            }
            float cx = this.left + this.side / 2.0f;
            float y = this.top + this.cell * 1.8f;
            this.text(c, "\u4e2d\u56fd\u5927\u5bcc\u7fc1", cx, y, this.cell * 0.36f, -14664915);
            this.text(c, "\u73a9\u5bb6" + (MonopolyActivity.this.rules.turn + 1) + " \u00b7 " + (new String[]{"\u63b7\u9ab0", "\u8d2d\u5730", "\u7ba1\u7406 / \u7ed3\u675f", "\u6e38\u620f\u7ed3\u675f"})[MonopolyActivity.this.rules.phase], cx, y += this.cell * 0.45f, this.cell * 0.24f, -13214912);
            y += this.cell * 0.5f;
            for (int p = 0; p < MonopolyActivity.this.rules.players; ++p) {
                this.text(c, "\u73a9\u5bb6" + (p + 1) + "  " + (MonopolyActivity.this.rules.bankrupt[p] ? "\u5df2\u7834\u4ea7" : "\u00a5" + MonopolyActivity.this.rules.cash[p]), cx, y, this.cell * 0.24f, this.colors[p]);
                y += this.cell * 0.38f;
            }
            if (MonopolyActivity.this.selected >= 0) {
                this.text(c, "\u9009\u4e2d\uff1a" + PropertyRules.NAMES[MonopolyActivity.this.selected], cx, y += this.cell * 0.2f, this.cell * 0.23f, -14664915);
                this.text(c, MonopolyActivity.this.rules.owner[MonopolyActivity.this.selected] < 0 ? "\u65e0\u4e3b\u5730\u4ea7" : "\u5f52\u5c5e\u73a9\u5bb6" + (MonopolyActivity.this.rules.owner[MonopolyActivity.this.selected] + 1) + " \u00b7 \u79df\u91d1 \u00a5" + MonopolyActivity.this.rules.rent(MonopolyActivity.this.selected), cx, y += this.cell * 0.35f, this.cell * 0.19f, -13214912);
            }
        }

        public boolean onTouchEvent(MotionEvent e) {
            if (e.getAction() != 1) {
                return true;
            }
            for (int i = 0; i < 24; ++i) {
                int[] rc = this.rc(i);
                float x = this.left + (float)rc[1] * this.cell;
                float y = this.top + (float)rc[0] * this.cell;
                if (!(e.getX() >= x) || !(e.getX() < x + this.cell) || !(e.getY() >= y) || !(e.getY() < y + this.cell)) continue;
                MonopolyActivity.this.selected = i;
                MonopolyActivity.this.render();
                break;
            }
            return true;
        }
    }
}
