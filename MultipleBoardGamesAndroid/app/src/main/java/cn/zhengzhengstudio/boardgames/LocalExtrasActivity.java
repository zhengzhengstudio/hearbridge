/*
 * Decompiled with CFR 0.152.
 */
package cn.zhengzhengstudio.boardgames;

import android.app.Activity;
import android.app.AlertDialog;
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
import cn.zhengzhengstudio.boardgames.PartyRules;
import cn.zhengzhengstudio.boardgames.RummyRules;
import cn.zhengzhengstudio.boardgames.ThreeCardRules;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.function.IntConsumer;
import org.json.JSONArray;
import org.json.JSONObject;

public final class LocalExtrasActivity
extends Activity {
    String game;
    RummyRules rummy;
    PartyRules party;
    ThreeCardRules poker;
    LinearLayout root;
    LinearLayout body;
    TextView status;
    final HashSet<Integer> selected = new HashSet();

    public void onCreate(Bundle b) {
        super.onCreate(b);
        this.game = this.getIntent().getStringExtra("game");
        this.fresh();
        this.restore();
        this.render();
    }

    void fresh() {
        this.selected.clear();
        if (this.game.equals("rummy")) {
            this.rummy = new RummyRules();
        } else if (this.game.equals("poker")) {
            this.poker = new ThreeCardRules();
        } else {
            this.party = new PartyRules(this.game.equals("werewolf"));
        }
    }

    void text(String s) {
        TextView t = new TextView((Context)this);
        t.setText((CharSequence)s);
        t.setTextColor(Color.rgb((int)28, (int)50, (int)39));
        t.setTextSize(16.0f);
        this.body.addView((View)t);
    }

    void button(LinearLayout row, String title, Runnable run) {
        Button b = new Button((Context)this);
        b.setText((CharSequence)title);
        b.setOnClickListener(v -> {
            run.run();
            this.render();
        });
        row.addView((View)b, (ViewGroup.LayoutParams)new LinearLayout.LayoutParams(0, -2, 1.0f));
    }

    LinearLayout row() {
        LinearLayout r = new LinearLayout((Context)this);
        this.body.addView((View)r);
        return r;
    }

    String tile(int t) {
        return t == 99 ? "\u767e\u642d" : (new String[]{"\u7ea2", "\u84dd", "\u9ed1", "\u6a59"})[t / 20] + t % 20;
    }

    String tiles(List<Integer> cards) {
        StringBuilder s = new StringBuilder();
        for (int t : cards) {
            s.append(this.tile(t)).append(" ");
        }
        return s.toString();
    }

    void render() {
        this.root = new LinearLayout((Context)this);
        this.root.setOrientation(1);
        this.root.setPadding(12, 12, 12, 12);
        this.root.setBackgroundColor(Color.rgb((int)234, (int)240, (int)232));
        this.status = new TextView((Context)this);
        this.status.setTextColor(Color.rgb((int)28, (int)50, (int)39));
        this.status.setTextSize(18.0f);
        this.root.addView((View)this.status);
        ScrollView scroll = new ScrollView((Context)this);
        this.body = new LinearLayout((Context)this);
        this.body.setOrientation(1);
        scroll.addView((View)this.body);
        this.root.addView((View)scroll, (ViewGroup.LayoutParams)new LinearLayout.LayoutParams(-1, 0, 1.0f));
        if (this.rummy != null) {
            this.renderRummy();
        } else if (this.poker != null) {
            this.renderPoker();
        } else {
            this.renderParty();
        }
        LinearLayout bottom = new LinearLayout((Context)this);
        this.root.addView((View)bottom);
        this.button(bottom, "\u65b0\u5c40", () -> this.fresh());
        this.button(bottom, "\u8fd4\u56de\u5927\u5385", () -> this.finish());
        this.setContentView((View)this.root);
    }

    void renderRummy() {
        this.button(this.row(), "2\u20134\u4eba\u65b0\u5c40", () -> new AlertDialog.Builder((Context)this).setItems((CharSequence[])new String[]{"2\u4eba", "3\u4eba", "4\u4eba"}, (d, n) -> {
            this.rummy.reset(n + 2);
            this.selected.clear();
            this.render();
        }).show());
        this.status.setText((CharSequence)("\u62c9\u5bc6 \u00b7 106\u5f20 \u00b7 " + this.rummy.status));
        this.text("\u724c\u6c60 " + this.rummy.deck.size() + " \u00b7 " + (this.rummy.opened[0] ? "\u5df2\u5f00\u95e8" : "\u672a\u5f00\u95e8\uff1a\u672c\u56de\u5408\u81ea\u6709\u7ec4\u5408\u9700\u226530") + " \u00b7 \u7535\u81112/3\u624b\u724c " + this.rummy.hands.get(1).size() + "/" + this.rummy.hands.get(2).size());
        for (int g = 0; g < this.rummy.sets.size(); ++g) {
            int index = g;
            Button b = new Button((Context)this);
            b.setText((CharSequence)("\u7ec4\u5408" + (g + 1) + "\uff1a" + this.tiles(this.rummy.sets.get(g)) + "\uff08\u70b9\u6b64\u63a5\u7ec4\uff09"));
            b.setOnClickListener(v -> {
                if (this.rummy.turn == 0) {
                    if (!this.rummy.extend(index, this.picked())) {
                        this.rummy.status = "\u63a5\u7ec4\u9700\u5df2\u5f00\u95e8\uff0c\u5e76\u4fdd\u6301\u6574\u7ec4\u5408\u6cd5\u3002";
                    }
                    this.selected.clear();
                    this.render();
                }
            });
            this.body.addView((View)b);
        }
        for (List<Integer> s : this.rummy.pending) {
            this.text("\u6682\u5b58\uff1a" + this.tiles(s) + " \u00b7 " + RummyRules.score(s) + "\u5206");
        }
        List<Integer> h = this.rummy.hands.get(0);
        for (int start = 0; start < h.size(); start += 7) {
            LinearLayout line = this.row();
            for (int i = start; i < Math.min(h.size(), start + 7); ++i) {
                int at = i;
                ToggleButton b = new ToggleButton((Context)this);
                b.setTextOn((CharSequence)this.tile(h.get(i)));
                b.setTextOff((CharSequence)this.tile(h.get(i)));
                b.setChecked(this.selected.contains(i));
                b.setOnCheckedChangeListener((v, on) -> {
                    if (on) {
                        this.selected.add(at);
                    } else {
                        this.selected.remove(at);
                    }
                });
                line.addView((View)b, (ViewGroup.LayoutParams)new LinearLayout.LayoutParams(0, -2, 1.0f));
            }
        }
        LinearLayout actions = this.row();
        this.button(actions, "\u6682\u5b58\u7ec4\u5408", () -> {
            if (this.rummy.turn == 0 && !this.rummy.meld(this.picked())) {
                this.rummy.status = "\u8bf7\u9009\u62e9\u81f3\u5c11\u4e09\u5f20\u5408\u6cd5\u540c\u8272\u987a\u5b50\u6216\u5f02\u8272\u540c\u6570\u5b57\u3002";
            }
            this.selected.clear();
        });
        this.button(actions, "\u53d6\u6d88\u6682\u5b58", () -> {
            this.rummy.cancel();
            this.selected.clear();
        });
        this.button(actions, "\u6478\u4e00\u5f20", () -> {
            if (this.rummy.turn == 0 && this.rummy.draw()) {
                this.selected.clear();
                this.rummy.ai();
            }
        });
        this.button(this.row(), "\u63d0\u4ea4 / \u7ed3\u675f\u56de\u5408", () -> {
            if (this.rummy.turn == 0 && this.rummy.end()) {
                this.selected.clear();
                this.rummy.ai();
            }
        });
    }

    List<Integer> picked() {
        ArrayList<Integer> s = new ArrayList<Integer>();
        for (int i : this.selected) {
            if (i >= this.rummy.hands.get(0).size()) continue;
            s.add(this.rummy.hands.get(0).get(i));
        }
        return s;
    }

    String card(int c) {
        int rank = c % 13 + 2;
        return (new String[]{"\u2660", "\u2665", "\u2663", "\u2666"})[c / 13] + (rank < 11 ? "" + rank : (new String[]{"J", "Q", "K", "A"})[rank - 11]);
    }

    void renderPoker() {
        this.status.setText((CharSequence)("\u70b8\u91d1\u82b1 \u00b7 4\u4eba\u865a\u62df\u7b79\u7801 \u00b7 " + this.poker.status));
        this.text("\u5e95\u6c60 " + this.poker.pot + " \u00b7 \u8f6e\u6b21 " + this.poker.round + " \u00b7 \u8f6e\u5230\u73a9\u5bb6" + (this.poker.turn + 1));
        for (int p = 0; p < 4; ++p) {
            String hand = "\u6697\u724c";
            if (this.poker.winner != -1 || p == 0 && this.poker.seen[0]) {
                hand = "";
                for (int c : this.poker.cards[p]) {
                    hand = hand + this.card(c) + " ";
                }
            }
            this.text("\u73a9\u5bb6" + (p + 1) + " \u00b7 \u7b79\u7801 " + this.poker.chips[p] + (this.poker.folded[p] ? " \u00b7 \u5df2\u5f03" : "") + " \u00b7 " + hand);
        }
        LinearLayout actions = this.row();
        this.button(actions, "\u770b\u724c", () -> {
            this.poker.seen[0] = true;
        });
        this.button(actions, "\u8ddf\u6ce8", () -> {
            if (this.poker.turn == 0) {
                if (!this.poker.call()) {
                    this.poker.status = "\u7b79\u7801\u4e0d\u8db3\uff0c\u8bf7\u5f03\u724c\u3002";
                }
                this.poker.ai();
            }
        });
        this.button(actions, "\u5f03\u724c", () -> {
            if (this.poker.turn == 0) {
                this.poker.fold();
                this.poker.ai();
            }
        });
        this.button(this.row(), "\u6bd4\u724c", () -> {
            if (this.poker.turn == 0 && this.poker.winner == -1) {
                ArrayList<Integer> seats = new ArrayList<Integer>();
                ArrayList<String> names = new ArrayList<String>();
                for (int p = 1; p < 4; ++p) {
                    if (this.poker.folded[p]) continue;
                    seats.add(p);
                    names.add("\u73a9\u5bb6" + (p + 1));
                }
                new AlertDialog.Builder((Context)this).setTitle((CharSequence)"\u9009\u62e9\u6bd4\u724c\u5bf9\u624b\uff08\u865a\u62df\u7b79\u7801\uff09").setItems((CharSequence[])names.toArray(new String[0]), (d, n) -> {
                    if (!this.poker.compare((Integer)seats.get(n))) {
                        this.poker.status = "\u6bd4\u724c\u7b79\u7801\u4e0d\u8db3";
                    }
                    this.poker.ai();
                    this.render();
                }).show();
            }
        });
        this.button(this.row(), "\u4e0b\u4e00\u5c40\uff08\u4fdd\u7559\u7b79\u7801\uff09", () -> {
            if (this.poker.winner != -1) {
                this.poker.deal();
                this.poker.ai();
            }
        });
    }

    String seat(int p) {
        return "\u73a9\u5bb6" + (p + 1);
    }

    void targets(String title, IntConsumer action, boolean excludeActor, boolean excludeWolves) {
        ArrayList<Integer> seats = new ArrayList<Integer>();
        ArrayList<String> names = new ArrayList<String>();
        for (int p = 0; p < 6; ++p) {
            if (!this.party.alive[p] || excludeActor && p == this.party.actor || excludeWolves && this.party.roles[p] == 1) continue;
            seats.add(p);
            names.add(this.seat(p));
        }
        new AlertDialog.Builder((Context)this).setTitle((CharSequence)title).setItems((CharSequence[])names.toArray(new String[0]), (d, n) -> {
            action.accept((Integer)seats.get(n));
            this.render();
        }).setNegativeButton((CharSequence)"\u8fd4\u56de", null).show();
    }

    void renderParty() {
        int p;
        this.status.setText((CharSequence)((this.party.wolfGame ? "\u72fc\u4eba\u6740 \u00b7 2\u72fc/\u9884\u8a00\u5bb6/\u5973\u5deb/2\u6c11" : "\u8c01\u662f\u5367\u5e95 \u00b7 6\u4eba\u79c1\u5bc6\u53d1\u8bcd") + "\n" + this.party.message));
        String living = "\u5b58\u6d3b\uff1a";
        for (p = 0; p < 6; ++p) {
            if (!this.party.alive[p]) continue;
            living = living + this.seat(p) + " ";
        }
        this.text(living);
        if (this.party.winner >= 0) {
            this.text("\u6e38\u620f\u7ed3\u675f\u3002");
            for (p = 0; p < 6; ++p) {
                this.text(this.seat(p) + "\uff1a" + this.party.secret(p));
            }
            return;
        }
        if (this.party.phase == 0) {
            this.text("\u8bf7\u5c06\u624b\u673a\u4ea4\u7ed9" + this.seat(this.party.reveal) + "\uff0c\u5176\u4ed6\u4eba\u56de\u907f\u3002\u9690\u85cf\u540e\u518d\u4f20\u7ed9\u4e0b\u4e00\u4f4d\u3002");
            this.button(this.row(), "\u79c1\u5bc6\u67e5\u770b\u8eab\u4efd / \u8bcd\u8bed", () -> {
                int who = this.party.reveal;
                new AlertDialog.Builder((Context)this).setTitle((CharSequence)(this.seat(who) + "\u4e13\u5c5e")).setMessage((CharSequence)this.party.secret(who)).setCancelable(false).setPositiveButton((CharSequence)"\u5df2\u8bb0\u4f4f\uff0c\u9690\u85cf\u5e76\u4f20\u9012", (d, n) -> {
                    this.party.revealed(who);
                    this.render();
                }).show();
            });
        } else if (this.party.phase == 1) {
            this.text("\u8bf7\u8f6e\u6d41\u53d1\u8a00\u8ba8\u8bba\u3002\u72fc\u4eba\u6740\u597d\u4eba\u80dc\uff1a\u72fc\u4eba\u5168\u51fa\u5c40\uff1b\u72fc\u4eba\u80dc\uff1a\u72fc\u6570\u8fbe\u5230\u597d\u4eba\u6570\u3002\u5367\u5e95\u5b58\u6d3b\u81f33\u4eba\u83b7\u80dc\u3002");
            this.button(this.row(), "\u8ba8\u8bba\u7ed3\u675f\uff0c\u5f00\u59cb\u79c1\u5bc6\u6295\u7968", () -> this.party.beginVote());
        } else if (this.party.phase == 2) {
            this.text("\u8bf7\u5c06\u624b\u673a\u4ea4\u7ed9" + this.seat(this.party.actor) + "\u72ec\u81ea\u6295\u7968\uff0c\u5176\u4ed6\u4eba\u56de\u907f\u3002");
            this.button(this.row(), "\u79c1\u5bc6\u9009\u62e9\u6295\u7968\u76ee\u6807", () -> this.targets("\u9009\u62e9\u6295\u7968\u76ee\u6807", pp -> this.party.vote(pp), true, false));
        } else if (this.party.phase == 3) {
            this.text("\u5929\u9ed1\u95ed\u773c\uff0c\u4ec5\u72fc\u4eba\u63a5\u624b\u673a\uff1b\u5176\u4ed6\u4eba\u56de\u907f\u3002");
            this.button(this.row(), "\u72fc\u4eba\u884c\u52a8\uff08\u79c1\u5bc6\uff09", () -> {
                String pack = "\u72fc\u4eba\u540c\u4f34\uff1a";
                for (int q = 0; q < 6; ++q) {
                    if (this.party.roles[q] != 1) continue;
                    pack = pack + this.seat(q) + " ";
                }
                String title = pack;
                new AlertDialog.Builder((Context)this).setTitle((CharSequence)"\u786e\u8ba4\u4ec5\u72fc\u4eba\u67e5\u770b").setMessage((CharSequence)title).setPositiveButton((CharSequence)"\u9009\u62e9\u88ad\u51fb\u76ee\u6807", (d, n) -> this.targets("\u72fc\u4eba\u88ad\u51fb", pp -> this.party.knife(pp), false, true)).show();
            });
        } else if (this.party.phase == 4) {
            this.text("\u4ec5\u9884\u8a00\u5bb6\u63a5\u624b\u673a\uff0c\u5176\u4ed6\u4eba\u95ed\u773c\u3002");
            this.button(this.row(), "\u9884\u8a00\u5bb6\u79c1\u5bc6\u67e5\u9a8c", () -> this.targets("\u67e5\u9a8c\u8eab\u4efd", pp -> {
                String result = this.party.seer(pp);
                new AlertDialog.Builder((Context)this).setTitle((CharSequence)"\u4ec5\u9884\u8a00\u5bb6\u53ef\u89c1").setMessage((CharSequence)result).setPositiveButton((CharSequence)"\u9690\u85cf\u7ed3\u679c", (d, n) -> this.render()).show();
            }, true, false));
        } else if (this.party.phase == 5) {
            this.text("\u4ec5\u5973\u5deb\u63a5\u624b\u673a\uff0c\u5176\u4ed6\u4eba\u95ed\u773c\uff1b\u89e3\u836f/\u6bd2\u836f\u6bcf\u5c40\u5404\u4e00\u74f6\uff0c\u6bcf\u591c\u53ea\u7528\u4e00\u79cd\u3002\u672c\u53d8\u4f53\u5141\u8bb8\u81ea\u6551\u3002");
            this.button(this.row(), "\u5973\u5deb\u79c1\u5bc6\u884c\u52a8", () -> new AlertDialog.Builder((Context)this).setTitle((CharSequence)"\u4ec5\u5973\u5deb\u53ef\u89c1").setMessage((CharSequence)("\u4eca\u665a\u88ab\u88ad\u51fb\uff1a" + this.seat(this.party.kill) + "\n\u89e3\u836f\uff1a" + (this.party.antidote ? "\u6709" : "\u5df2\u7528") + "\uff1b\u6bd2\u836f\uff1a" + (this.party.toxin ? "\u6709" : "\u5df2\u7528"))).setPositiveButton((CharSequence)"\u4f7f\u7528\u89e3\u836f", (d, n) -> {
                this.party.witch(true, -1);
                this.render();
            }).setNeutralButton((CharSequence)"\u4f7f\u7528\u6bd2\u836f", (d, n) -> this.targets("\u9009\u62e9\u6bd2\u6740\u76ee\u6807", pp -> this.party.witch(false, pp), false, false)).setNegativeButton((CharSequence)"\u4e0d\u7528\u836f\uff0c\u5929\u4eae", (d, n) -> {
                this.party.witch(false, -1);
                this.render();
            }).show());
        }
    }

    protected void onPause() {
        super.onPause();
        this.save();
    }

    void save() {
        try {
            JSONObject s = new JSONObject();
            s.put("version", 1);
            if (this.rummy != null) {
                s.put("hands", (Object)this.lists(this.rummy.hands));
                s.put("sets", (Object)this.lists(this.rummy.sets));
                s.put("pending", (Object)this.lists(this.rummy.pending));
                s.put("deck", (Object)new JSONArray(this.rummy.deck));
                s.put("opened", (Object)this.bools(this.rummy.opened));
                s.put("players", this.rummy.players);
                s.put("turn", this.rummy.turn);
                s.put("winner", this.rummy.winner);
                s.put("played", this.rummy.played);
                s.put("status", (Object)this.rummy.status);
            } else if (this.party != null) {
                s.put("roles", (Object)new JSONArray((Object)this.party.roles));
                s.put("votes", (Object)new JSONArray((Object)this.party.votes));
                s.put("alive", (Object)this.bools(this.party.alive));
                s.put("reveal", this.party.reveal);
                s.put("phase", this.party.phase);
                s.put("actor", this.party.actor);
                s.put("day", this.party.day);
                s.put("kill", this.party.kill);
                s.put("poison", this.party.poison);
                s.put("winner", this.party.winner);
                s.put("antidote", this.party.antidote);
                s.put("toxin", this.party.toxin);
                s.put("saved", this.party.saved);
                s.put("message", (Object)this.party.message);
                s.put("civilWord", (Object)this.party.civilWord);
                s.put("spyWord", (Object)this.party.spyWord);
            } else {
                JSONArray cs = new JSONArray();
                for (int[] c : this.poker.cards) {
                    cs.put((Object)new JSONArray((Object)c));
                }
                s.put("cards", (Object)cs);
                s.put("chips", (Object)new JSONArray((Object)this.poker.chips));
                s.put("folded", (Object)this.bools(this.poker.folded));
                s.put("seen", (Object)this.bools(this.poker.seen));
                s.put("turn", this.poker.turn);
                s.put("pot", this.poker.pot);
                s.put("winner", this.poker.winner);
                s.put("round", this.poker.round);
                s.put("status", (Object)this.poker.status);
            }
            this.getPreferences(0).edit().putString(this.game + "-native-v1", s.toString()).apply();
        }
        catch (Exception exception) {
            // empty catch block
        }
    }

    JSONArray lists(List<List<Integer>> list) {
        JSONArray a = new JSONArray();
        for (List<Integer> row : list) {
            a.put((Object)new JSONArray(row));
        }
        return a;
    }

    JSONArray bools(boolean[] list) {
        JSONArray a = new JSONArray();
        for (boolean b : list) {
            a.put(b);
        }
        return a;
    }

    void readList(JSONArray a, List<Integer> out) throws Exception {
        out.clear();
        for (int i = 0; i < a.length(); ++i) {
            out.add(a.getInt(i));
        }
    }

    void readLists(JSONArray a, List<List<Integer>> out) throws Exception {
        out.clear();
        for (int i = 0; i < a.length(); ++i) {
            ArrayList<Integer> row = new ArrayList<Integer>();
            this.readList(a.getJSONArray(i), row);
            out.add(row);
        }
    }

    void readInts(JSONArray a, int[] out) throws Exception {
        for (int i = 0; i < out.length; ++i) {
            out[i] = a.getInt(i);
        }
    }

    void readBools(JSONArray a, boolean[] out) throws Exception {
        for (int i = 0; i < out.length; ++i) {
            out[i] = a.getBoolean(i);
        }
    }

    void restore() {
        try {
            JSONObject s = new JSONObject(this.getPreferences(0).getString(this.game + "-native-v1", ""));
            if (s.getInt("version") != 1) {
                return;
            }
            if (this.rummy != null) {
                this.readLists(s.getJSONArray("hands"), this.rummy.hands);
                this.readLists(s.getJSONArray("sets"), this.rummy.sets);
                this.readLists(s.getJSONArray("pending"), this.rummy.pending);
                this.readList(s.getJSONArray("deck"), this.rummy.deck);
                this.readBools(s.getJSONArray("opened"), this.rummy.opened);
                this.rummy.players = s.getInt("players");
                this.rummy.turn = s.getInt("turn");
                this.rummy.winner = s.getInt("winner");
                this.rummy.played = s.getBoolean("played");
                this.rummy.status = s.getString("status");
            } else if (this.party != null) {
                this.readInts(s.getJSONArray("roles"), this.party.roles);
                this.readInts(s.getJSONArray("votes"), this.party.votes);
                this.readBools(s.getJSONArray("alive"), this.party.alive);
                this.party.reveal = s.getInt("reveal");
                this.party.phase = s.getInt("phase");
                this.party.actor = s.getInt("actor");
                this.party.day = s.getInt("day");
                this.party.kill = s.getInt("kill");
                this.party.poison = s.getInt("poison");
                this.party.winner = s.getInt("winner");
                this.party.antidote = s.getBoolean("antidote");
                this.party.toxin = s.getBoolean("toxin");
                this.party.saved = s.getBoolean("saved");
                this.party.message = s.getString("message");
                this.party.civilWord = s.getString("civilWord");
                this.party.spyWord = s.getString("spyWord");
            } else {
                JSONArray cs = s.getJSONArray("cards");
                for (int i = 0; i < 4; ++i) {
                    this.readInts(cs.getJSONArray(i), this.poker.cards[i]);
                }
                this.readInts(s.getJSONArray("chips"), this.poker.chips);
                this.readBools(s.getJSONArray("folded"), this.poker.folded);
                this.readBools(s.getJSONArray("seen"), this.poker.seen);
                this.poker.turn = s.getInt("turn");
                this.poker.pot = s.getInt("pot");
                this.poker.winner = s.getInt("winner");
                this.poker.round = s.getInt("round");
                this.poker.status = s.getString("status");
            }
        }
        catch (Exception ignored) {
            this.fresh();
        }
    }
}
