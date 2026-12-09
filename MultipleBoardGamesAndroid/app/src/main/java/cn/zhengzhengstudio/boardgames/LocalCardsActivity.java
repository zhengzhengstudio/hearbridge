/*
 * Decompiled with CFR 0.152.
 */
package cn.zhengzhengstudio.boardgames;

import android.app.Activity;
import android.content.Context;
import android.graphics.Color;
import android.os.Bundle;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.ToggleButton;
import cn.zhengzhengstudio.boardgames.CardRules;
import cn.zhengzhengstudio.boardgames.GuandanRound;
import cn.zhengzhengstudio.boardgames.MahjongRound;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

public final class LocalCardsActivity
extends Activity {
    final GuandanRound gd = new GuandanRound();
    MahjongRound mj;
    boolean mahjong;
    boolean guandan;
    boolean ended;
    final ArrayList<ArrayList<Integer>> hands = new ArrayList();
    final ArrayList<Integer> deck = new ArrayList();
    final ArrayList<Integer> table = new ArrayList();
    final HashSet<Integer> selected = new HashSet();
    int turn = 0;
    int leader = 0;
    int passes = 0;
    int[] previous;
    String message = "";

    public void onCreate(Bundle state) {
        super.onCreate(state);
        this.mahjong = "mahjong".equals(this.getIntent().getStringExtra("game"));
        this.guandan = "guandan".equals(this.getIntent().getStringExtra("game"));
        this.deal();
        this.restore();
        this.render();
    }

    void deal() {
        this.hands.clear();
        this.deck.clear();
        this.table.clear();
        this.selected.clear();
        this.previous = null;
        this.ended = false;
        this.passes = 0;
        this.leader = 0;
        this.turn = 0;
        this.gd.begin();
        int players = this.mahjong || this.guandan ? 4 : 3;
        for (int i = 0; i < players; ++i) {
            this.hands.add(new ArrayList());
        }
        if (this.guandan) {
            for (int copy = 0; copy < 2; ++copy) {
                for (int i = 8; i < 60; ++i) {
                    this.deck.add(i);
                }
                this.deck.add(60);
                this.deck.add(64);
            }
        } else if (this.mahjong) {
            for (int t = 0; t < 34; ++t) {
                for (int i = 0; i < 4; ++i) {
                    this.deck.add(t);
                }
            }
        } else {
            for (int t = 3; t <= 15; ++t) {
                for (int i = 0; i < 4; ++i) {
                    this.deck.add(t);
                }
            }
            this.deck.add(16);
            this.deck.add(17);
        }
        Collections.shuffle(this.deck);
        for (int p = 0; p < players; ++p) {
            for (int i = 0; i < (this.guandan ? 27 : (this.mahjong ? 13 : 17)); ++i) {
                this.hands.get(p).add(this.deck.remove(this.deck.size() - 1));
            }
        }
        if (this.mahjong) {
            this.hands.get(0).add(this.deck.remove(this.deck.size() - 1));
        } else if (!this.guandan) {
            this.hands.get(0).addAll(this.deck);
            this.deck.clear();
        }
        if (this.mahjong) {
            this.mj = new MahjongRound(this.hands, this.deck, this.table);
        }
        for (List list : this.hands) {
            Collections.sort(list);
        }
        this.message = this.mahjong ? "\u652f\u6301\u5403\u78b0\u660e\u6697\u52a0\u6760\u3001\u70b9\u70ae\u3001\u81ea\u6478\uff1b\u4e0d\u8ba1\u756a\uff0c\u4e0d\u542b\u62a2\u6760\u3002" : "\u4f60\u662f\u5730\u4e3b\uff0820\u5f20\uff09\uff0c\u7535\u8111\u4e24\u519c\u6c11\uff0817\u5f20\uff09\u3002\u9009\u724c\u540e\u51fa\u724c\u3002";
    }

    String name(int t) {
        if (this.guandan) {
            return t >= 60 ? (t == 60 ? "\u5c0f\u738b" : "\u5927\u738b") : (new String[]{"\u2660", "\u2665", "\u2663", "\u2666"})[t % 4] + (t / 4 <= 10 ? "" + t / 4 : (new String[]{"J", "Q", "K", "A"})[t / 4 - 11]);
        }
        if (this.mahjong) {
            return t < 27 ? t % 9 + 1 + (new String[]{"\u4e07", "\u7b52", "\u6761"})[t / 9] : (new String[]{"\u4e1c", "\u5357", "\u897f", "\u5317", "\u4e2d", "\u53d1", "\u767d"})[t - 27];
        }
        return t < 11 ? "" + t : (new String[]{"J", "Q", "K", "A", "2", "\u5c0f\u738b", "\u5927\u738b"})[t - 11];
    }

    String describe(List<Integer> list) {
        StringBuilder s = new StringBuilder();
        for (int t : list) {
            s.append(this.name(t)).append(" ");
        }
        return s.toString();
    }

    void render() {
        if (this.mahjong) {
            this.turn = this.mj.turn;
            this.ended = this.mj.ended;
            this.message = this.mj.status;
        }
        LinearLayout root = new LinearLayout((Context)this);
        root.setOrientation(1);
        root.setPadding(16, 16, 16, 16);
        root.setBackgroundColor(Color.rgb((int)223, (int)239, (int)223));
        TextView status = new TextView((Context)this);
        status.setTextColor(Color.rgb((int)28, (int)50, (int)39));
        status.setTextSize(18.0f);
        status.setText((CharSequence)((this.guandan ? "\u63bc\u86cb \u00b7 \u6253" + this.gd.level + " \u00b7 \u5bf9\u5bb6\u73a9\u5bb63 \u00b7 \u7ea2\u6843\u7ea7\u724c\u9022\u4eba\u914d" : (this.mahjong ? "\u9ebb\u5c06 \u00b7 \u5403\u78b0\u6760\u80e1 \u00b7 \u4e0d\u8ba1\u756a" : "\u6597\u5730\u4e3b \u00b7 \u5730\u4e3b\u5bf9\u7535\u8111\u519c\u6c11")) + "\n" + this.message + "\n\u684c\u9762\uff1a" + this.describe(this.table)));
        root.addView((View)status);
        TextView others = new TextView((Context)this);
        others.setTextColor(Color.rgb((int)28, (int)50, (int)39));
        String info = "";
        for (int p = 1; p < this.hands.size(); ++p) {
            info = info + "\u73a9\u5bb6" + (p + 1) + "\uff1a" + this.hands.get(p).size() + "\u5f20  ";
        }
        others.setText((CharSequence)info);
        root.addView((View)others);
        ScrollView scroll = new ScrollView((Context)this);
        LinearLayout rack = new LinearLayout((Context)this);
        rack.setOrientation(1);
        scroll.addView((View)rack);
        root.addView((View)scroll, (ViewGroup.LayoutParams)new LinearLayout.LayoutParams(-1, 0, 1.0f));
        List hand = this.hands.get(0);
        for (int start = 0; start < hand.size(); start += 7) {
            LinearLayout row = new LinearLayout((Context)this);
            rack.addView((View)row);
            for (int i = start; i < Math.min(start + 7, hand.size()); ++i) {
                int index = i;
                ToggleButton b = new ToggleButton((Context)this);
                b.setTextOn((CharSequence)this.name((Integer)hand.get(i)));
                b.setTextOff((CharSequence)this.name((Integer)hand.get(i)));
                b.setChecked(this.selected.contains(i));
                row.addView((View)b, (ViewGroup.LayoutParams)new LinearLayout.LayoutParams(0, -2, 1.0f));
                b.setOnCheckedChangeListener((v, on) -> {
                    if (on) {
                        this.selected.add(index);
                    } else {
                        this.selected.remove(index);
                    }
                });
            }
        }
        LinearLayout actions = new LinearLayout((Context)this);
        root.addView((View)actions);
        this.add(actions, "\u51fa\u724c / \u5f03\u724c", () -> this.play());
        if (this.mahjong) {
            this.add(actions, "\u80e1\u724c", () -> {
                if (!this.ended && (this.mj.claiming ? this.mj.claim(0, "\u80e1") : this.mj.win(0, null))) {
                    this.mj.ended = true;
                    if (!this.mj.claiming) {
                        this.mj.status = "\u4f60\u80e1\u724c\u83b7\u80dc\uff08\u4e0d\u8ba1\u756a\uff09";
                    }
                }
                this.render();
            });
            LinearLayout claims = new LinearLayout((Context)this);
            root.addView((View)claims);
            this.add(claims, "\u5403", () -> this.mahjongAction("\u5403"));
            this.add(claims, "\u78b0", () -> this.mahjongAction("\u78b0"));
            this.add(claims, "\u6760", () -> this.mahjongAction("\u6760"));
            this.add(claims, "\u8df3\u8fc7", () -> {
                this.mj.skip();
                this.mj.ai();
                this.render();
            });
            TextView open = new TextView((Context)this);
            open.setTextColor(Color.rgb((int)28, (int)50, (int)39));
            String exposed = "\u526f\u9732\uff1a";
            for (int p = 0; p < 4; ++p) {
                exposed = exposed + "\u73a9\u5bb6" + (p + 1) + ":";
                for (List<Integer> m : this.mj.melds.get(p)) {
                    exposed = exposed + "[" + this.describe(m) + "]";
                }
            }
            open.setText((CharSequence)exposed);
            root.addView((View)open);
        } else {
            this.add(actions, "\u4e0d\u51fa", () -> this.pass());
        }
        LinearLayout bottom = new LinearLayout((Context)this);
        root.addView((View)bottom);
        this.add(bottom, "\u91cd\u65b0\u53d1\u724c", () -> {
            this.deal();
            this.render();
        });
        this.add(bottom, "\u8fd4\u56de\u5927\u5385", () -> this.finish());
        this.setContentView((View)root);
    }

    void add(LinearLayout l, String label, Runnable r) {
        Button b = new Button((Context)this);
        b.setText((CharSequence)label);
        b.setOnClickListener(v -> r.run());
        l.addView((View)b, (ViewGroup.LayoutParams)new LinearLayout.LayoutParams(0, -2, 1.0f));
    }

    void play() {
        if (this.ended || this.turn != 0) {
            return;
        }
        ArrayList<Integer> cards = new ArrayList<Integer>();
        for (int i : this.selected) {
            cards.add(this.hands.get(0).get(i));
        }
        if (this.mahjong) {
            if (this.mj.claiming) {
                return;
            }
            if (cards.size() != 1) {
                this.message = "\u8bf7\u9009\u62e9\u4e00\u5f20\u724c\u5f03\u51fa";
                this.render();
                return;
            }
            this.mj.discard(0, cards.get(0));
            this.selected.clear();
            this.mj.ai();
        } else {
            int[] shape;
            int[] nArray = shape = this.guandan ? CardRules.guandan(cards, this.gd.level) : CardRules.landlord(cards);
            if (!(!this.guandan ? CardRules.beats(shape, this.previous) : CardRules.gdBeats(shape, this.previous))) {
                this.message = "\u724c\u578b\u4e0d\u5408\u6cd5\u6216\u4e0d\u80fd\u538b\u8fc7\u4e0a\u5bb6";
                this.render();
                return;
            }
            this.take(0, cards, shape);
            if (!this.ended) {
                this.turn = this.guandan ? (this.previous == null ? this.gd.lead(this.leader) : this.gd.next(0)) : 1;
                this.landlordAi();
            }
        }
        this.render();
    }

    void take(int p, List<Integer> cards, int[] shape) {
        for (Integer c : cards) {
            this.hands.get(p).remove(c);
        }
        this.table.clear();
        this.table.addAll(cards);
        this.previous = shape;
        this.leader = p;
        this.passes = 0;
        this.selected.clear();
        this.message = "\u73a9\u5bb6" + (p + 1) + "\u51fa\uff1a" + this.describe(cards);
        if (this.guandan) {
            this.ended = this.gd.record(p, this.hands);
            if (this.ended) {
                this.message = this.gd.result();
            }
        } else if (this.hands.get(p).isEmpty()) {
            this.ended = true;
            this.message = p == 0 ? "\u5730\u4e3b\u83b7\u80dc\uff01" : "\u519c\u6c11\u83b7\u80dc\uff01";
        }
    }

    void pass() {
        if (this.mahjong || this.ended || this.turn != 0) {
            return;
        }
        if (this.previous == null) {
            this.message = "\u9886\u51fa\u65f6\u4e0d\u80fd\u4e0d\u51fa";
            this.render();
            return;
        }
        this.advancePass();
        this.turn = this.guandan ? (this.previous == null ? this.gd.lead(this.leader) : this.gd.next(0)) : 1;
        this.landlordAi();
        this.render();
    }

    void advancePass() {
        ++this.passes;
        if (this.passes == (this.guandan ? this.gd.passCount(this.leader) : 2)) {
            this.previous = null;
            this.passes = 0;
            this.table.clear();
        }
    }

    void landlordAi() {
        while ((this.turn != 0 || this.guandan && this.gd.out(0)) && !this.ended) {
            List h = this.hands.get(this.turn);
            ArrayList<Integer> best = null;
            int[] bestShape = null;
            if (this.guandan) {
                for (List<Integer> move : (List<List<Integer>>)CardRules.guandanCandidates(h)) {
                    int[] shape = CardRules.guandan(move, this.gd.level);
                    if (!CardRules.gdBeats(shape, this.previous) || bestShape != null && !CardRules.gdBeats(bestShape, shape)) continue;
                    best = new ArrayList<Integer>(move);
                    bestShape = shape;
                }
            }
            int limit = this.guandan ? 0 : 1 << h.size();
            for (int mask = 1; mask < limit; ++mask) {
                int count = Integer.bitCount(mask);
                if (this.previous != null && this.previous[0] < 90 && count != this.previous[2] && count != 4 && count != 2) continue;
                ArrayList<Integer> move = new ArrayList<Integer>();
                for (int i = 0; i < h.size(); ++i) {
                    if ((mask & 1 << i) == 0) continue;
                    move.add((Integer)h.get(i));
                }
                int[] shape = CardRules.landlord(move);
                if (!CardRules.beats(shape, this.previous) || bestShape != null && shape[0] >= bestShape[0] && (shape[0] != bestShape[0] || shape[1] >= bestShape[1])) continue;
                best = move;
                bestShape = shape;
            }
            if (best == null) {
                this.advancePass();
            } else {
                this.take(this.turn, best, bestShape);
            }
            this.turn = this.guandan ? (this.previous == null ? this.gd.lead(this.leader) : this.gd.next(this.turn)) : (this.turn + 1) % 3;
        }
    }

    void mahjongAction(String action) {
        int tile;
        if (this.ended) {
            return;
        }
        if (this.mj.claiming) {
            for (String o : this.mj.options(0)) {
                if (!o.startsWith(action)) continue;
                if (action.equals("\u5403")) {
                    ArrayList<Integer> picked = new ArrayList<Integer>();
                    for (int i : this.selected) {
                        picked.add(this.hands.get(0).get(i));
                    }
                    int start = Integer.parseInt(o.substring(1));
                    ArrayList<Integer> need = new ArrayList<Integer>();
                    for (int t = start; t < start + 3; ++t) {
                        if (t == this.table.get(0)) continue;
                        need.add(t);
                    }
                    Collections.sort(picked);
                    if (!picked.equals(need)) continue;
                }
                this.mj.claim(0, o);
                this.selected.clear();
                this.mj.ai();
                this.render();
                return;
            }
        } else if (action.equals("\u6760") && !this.selected.isEmpty() && (this.mj.concealedKong(0, tile = this.hands.get(0).get(this.selected.iterator().next()).intValue()) || this.mj.addedKong(0, tile))) {
            this.selected.clear();
            this.render();
            return;
        }
        this.mj.status = "\u5f53\u524d\u4e0d\u80fd\u6267\u884c\u6b64\u64cd\u4f5c\uff1b\u5403\u724c\u9700\u9009\u4e2d\u4e24\u5f20\u914d\u724c\u3002";
        this.render();
    }

    protected void onPause() {
        super.onPause();
        try {
            JSONObject s = new JSONObject();
            JSONArray hs = new JSONArray();
            for (List list : this.hands) {
                hs.put((Object)new JSONArray((Collection)list));
            }
            s.put("hands", (Object)hs);
            s.put("gdFinish", (Object)new JSONArray(this.gd.finish));
            s.put("gdLevels", (Object)new JSONArray((Object)this.gd.levels));
            s.put("gdLevel", this.gd.level);
            if (this.mahjong) {
                JSONArray ms = new JSONArray();
                for (List<List<Integer>> player : this.mj.melds) {
                    JSONArray pm = new JSONArray();
                    for (List<Integer> meld : player) {
                        pm.put((Object)new JSONArray(meld));
                    }
                    ms.put((Object)pm);
                }
                s.put("melds", (Object)ms);
                s.put("claiming", this.mj.claiming);
                s.put("discarder", this.mj.discarder);
                s.put("claimSeat", this.mj.claimSeat);
            }
            s.put("deck", (Object)new JSONArray(this.deck));
            s.put("table", (Object)new JSONArray(this.table));
            s.put("previous", this.previous == null ? JSONObject.NULL : new JSONArray((Object)this.previous));
            s.put("turn", this.turn);
            s.put("leader", this.leader);
            s.put("passes", this.passes);
            s.put("ended", this.ended);
            s.put("message", (Object)this.message);
            this.getPreferences(0).edit().putString(this.guandan ? "guandan" : (this.mahjong ? "mahjong" : "landlord"), s.toString()).apply();
        }
        catch (Exception exception) {
            // empty catch block
        }
    }

    void read(JSONArray a, List<Integer> into) throws Exception {
        into.clear();
        for (int i = 0; i < a.length(); ++i) {
            into.add(a.getInt(i));
        }
    }

    void restore() {
        try {
            JSONObject s = new JSONObject(this.getPreferences(0).getString(this.guandan ? "guandan" : (this.mahjong ? "mahjong" : "landlord"), ""));
            JSONArray hs = s.getJSONArray("hands");
            for (int i = 0; i < this.hands.size(); ++i) {
                this.read(hs.getJSONArray(i), (List<Integer>)this.hands.get(i));
            }
            this.read(s.getJSONArray("deck"), this.deck);
            this.read(s.getJSONArray("table"), this.table);
            if (!s.isNull("previous")) {
                int[] nArray;
                JSONArray a = s.getJSONArray("previous");
                if (this.guandan) {
                    int[] nArray2 = new int[4];
                    nArray2[0] = a.getInt(0);
                    nArray2[1] = a.getInt(1);
                    nArray2[2] = a.getInt(2);
                    nArray = nArray2;
                    nArray2[3] = a.getInt(3);
                } else {
                    int[] nArray3 = new int[3];
                    nArray3[0] = a.getInt(0);
                    nArray3[1] = a.getInt(1);
                    nArray = nArray3;
                    nArray3[2] = a.getInt(2);
                }
                this.previous = nArray;
            }
            this.turn = s.getInt("turn");
            this.leader = s.getInt("leader");
            this.passes = s.getInt("passes");
            this.ended = s.getBoolean("ended");
            this.message = s.getString("message");
            if (s.has("gdFinish")) {
                this.read(s.getJSONArray("gdFinish"), this.gd.finish);
            }
            this.gd.level = s.optInt("gdLevel", 2);
            if (s.has("gdLevels")) {
                this.gd.levels[0] = s.getJSONArray("gdLevels").getInt(0);
                this.gd.levels[1] = s.getJSONArray("gdLevels").getInt(1);
            }
            if (this.mahjong && s.has("melds")) {
                JSONArray ms = s.getJSONArray("melds");
                for (int p = 0; p < 4; ++p) {
                    this.mj.melds.get(p).clear();
                    JSONArray pm = ms.getJSONArray(p);
                    for (int i = 0; i < pm.length(); ++i) {
                        ArrayList<Integer> m = new ArrayList<Integer>();
                        this.read(pm.getJSONArray(i), m);
                        this.mj.melds.get(p).add(m);
                    }
                }
                this.mj.turn = this.turn;
                this.mj.ended = this.ended;
                this.mj.status = this.message;
                this.mj.claiming = s.getBoolean("claiming");
                this.mj.discarder = s.getInt("discarder");
                this.mj.claimSeat = s.getInt("claimSeat");
            }
        }
        catch (Exception exception) {
            // empty catch block
        }
    }
}
