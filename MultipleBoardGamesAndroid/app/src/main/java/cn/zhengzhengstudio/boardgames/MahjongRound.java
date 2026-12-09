/*
 * Decompiled with CFR 0.152.
 */
package cn.zhengzhengstudio.boardgames;

import cn.zhengzhengstudio.boardgames.CardRules;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.List;

public final class MahjongRound {
    public final List<? extends List<Integer>> hands;
    public final List<Integer> wall;
    public final List<Integer> table;
    public final List<List<List<Integer>>> melds = new ArrayList<List<List<Integer>>>();
    public int turn = 0;
    public int discarder = -1;
    public int claimSeat = -1;
    public boolean ended = false;
    public boolean claiming = false;
    public String status = "\u8bf7\u9009\u62e9\u5f03\u724c\uff0c\u53ef\u6697\u6760\u6216\u81ea\u6478\u3002";

    public MahjongRound(List<? extends List<Integer>> h, List<Integer> w, List<Integer> t) {
        this.hands = h;
        this.wall = w;
        this.table = t;
        for (int i = 0; i < 4; ++i) {
            this.melds.add(new ArrayList());
        }
    }

    public boolean win(int p, Integer extra) {
        ArrayList<Integer> h = new ArrayList<Integer>((Collection)this.hands.get(p));
        if (extra != null) {
            h.add(extra);
        }
        return h.size() + this.melds.get(p).size() * 3 == 14 && CardRules.mahjongWin(h);
    }

    public List<String> options(int p) {
        ArrayList<String> o = new ArrayList<String>();
        if (!this.claiming || this.table.isEmpty() || p == this.discarder) {
            return o;
        }
        int t = this.table.get(0);
        int count = Collections.frequency((Collection)this.hands.get(p), t);
        if (this.win(p, t)) {
            o.add("\u80e1");
        }
        if (count >= 3 && !this.wall.isEmpty()) {
            o.add("\u6760");
        }
        if (count >= 2) {
            o.add("\u78b0");
        }
        if (p == (this.discarder + 1) % 4 && t < 27) {
            for (int start = Math.max(t / 9 * 9, t - 2); start <= Math.min(t, t / 9 * 9 + 6); ++start) {
                boolean ok = true;
                for (int k = start; k < start + 3; ++k) {
                    if (k == t || this.hands.get(p).contains(k)) continue;
                    ok = false;
                }
                if (!ok) continue;
                o.add("\u5403" + start);
            }
        }
        return o;
    }

    boolean draw(int p) {
        if (this.wall.isEmpty()) {
            this.ended = true;
            this.status = "\u724c\u5899\u6478\u5b8c\uff0c\u6d41\u5c40";
            return false;
        }
        this.hands.get(p).add(this.wall.remove(this.wall.size() - 1));
        Collections.sort(this.hands.get(p));
        return true;
    }

    public boolean discard(int p, int tile) {
        if (this.ended || this.claiming || this.turn != p || !this.hands.get(p).remove((Object)tile)) {
            return false;
        }
        this.table.clear();
        this.table.add(tile);
        this.discarder = p;
        this.claiming = true;
        this.claimSeat = -1;
        this.resolve(false);
        return true;
    }

    void resolve(boolean skippedHuman) {
        for (int priority = 0; priority < 3; ++priority) {
            for (int offset = 1; offset < 4; ++offset) {
                int p = (this.discarder + offset) % 4;
                if (p == 0 && skippedHuman) continue;
                List<String> opts = this.options(p);
                String action = null;
                for (String o : opts) {
                    if ((priority != 0 || !o.equals("\u80e1")) && (priority != 1 || !o.equals("\u78b0") && !o.equals("\u6760")) && (priority != 2 || !o.startsWith("\u5403"))) continue;
                    action = o;
                    break;
                }
                if (action == null) continue;
                if (p == 0) {
                    this.claimSeat = 0;
                    this.status = "\u53ef\u5403\u78b0\u6760\u80e1\uff0c\u6216\u8df3\u8fc7\uff1b\u5403\u724c\u9700\u9009\u624b\u4e2d\u4e24\u5f20\u3002";
                    return;
                }
                this.claim(p, action);
                return;
            }
        }
        this.claiming = false;
        this.claimSeat = -1;
        this.turn = (this.discarder + 1) % 4;
        this.draw(this.turn);
    }

    public boolean claim(int p, String action) {
        if (!this.options(p).contains(action)) {
            return false;
        }
        int t = this.table.get(0);
        if (action.equals("\u80e1")) {
            this.ended = true;
            this.claiming = false;
            this.status = "\u73a9\u5bb6" + (p + 1) + "\u80e1\u724c\uff0c\u73a9\u5bb6" + (this.discarder + 1) + "\u70b9\u70ae\uff08\u4e0d\u8ba1\u756a\uff09\u3002";
            return true;
        }
        ArrayList<Integer> meld = new ArrayList<Integer>();
        meld.add(t);
        if (action.startsWith("\u5403")) {
            int start;
            for (int k = start = Integer.parseInt(action.substring(1)); k < start + 3; ++k) {
                if (k == t) continue;
                this.hands.get(p).remove((Object)k);
                meld.add(k);
            }
        } else {
            int count = action.equals("\u6760") ? 3 : 2;
            for (int i = 0; i < count; ++i) {
                this.hands.get(p).remove((Object)t);
                meld.add(t);
            }
        }
        this.melds.get(p).add(meld);
        this.table.clear();
        this.claiming = false;
        this.claimSeat = -1;
        this.turn = p;
        if (action.equals("\u6760")) {
            this.draw(p);
        }
        this.status = "\u73a9\u5bb6" + (p + 1) + action + "\uff0c\u8bf7\u5f03\u724c\u3002";
        return true;
    }

    public void skip() {
        if (this.claiming && this.claimSeat == 0) {
            this.resolve(true);
        }
    }

    public boolean concealedKong(int p, int t) {
        if (this.ended || this.claiming || this.turn != p || this.wall.isEmpty() || Collections.frequency((Collection)this.hands.get(p), t) != 4) {
            return false;
        }
        ArrayList<Integer> m = new ArrayList<Integer>();
        for (int i = 0; i < 4; ++i) {
            this.hands.get(p).remove((Object)t);
            m.add(t);
        }
        this.melds.get(p).add(m);
        this.draw(p);
        this.status = "\u6697\u6760\u8865\u724c\uff0c\u8bf7\u5f03\u724c\u3002";
        return true;
    }

    public boolean addedKong(int p, int t) {
        if (this.ended || this.claiming || this.turn != p || this.wall.isEmpty() || !this.hands.get(p).contains(t)) {
            return false;
        }
        for (List<Integer> m : this.melds.get(p)) {
            if (m.size() != 3 || m.get(0) != t || m.get(1) != t || m.get(2) != t) continue;
            this.hands.get(p).remove((Object)t);
            m.add(t);
            this.draw(p);
            this.status = "\u52a0\u6760\u8865\u724c\uff0c\u8bf7\u5f03\u724c\uff08\u672c\u53d8\u4f53\u4e0d\u542b\u62a2\u6760\uff09\u3002";
            return true;
        }
        return false;
    }

    public void ai() {
        int limit = 200;
        while (!this.ended && !this.claiming && this.turn != 0 && limit-- > 0) {
            int p = this.turn;
            if (this.win(p, null)) {
                this.ended = true;
                this.status = "\u73a9\u5bb6" + (p + 1) + "\u81ea\u6478\u80e1\u724c\uff08\u4e0d\u8ba1\u756a\uff09\u3002";
                return;
            }
            List<Integer> h = this.hands.get(p);
            int discard = h.get(0);
            int best = 999;
            for (int t : h) {
                int linked = 0;
                for (int x : h) {
                    if (x != t && (t >= 27 || x / 9 != t / 9 || Math.abs(x - t) > 2)) continue;
                    ++linked;
                }
                if (linked >= best) continue;
                best = linked;
                discard = t;
            }
            this.discard(p, discard);
        }
        if (!this.ended && !this.claiming && this.turn == 0) {
            this.status = "\u8f6e\u5230\u4f60\uff1a\u5f03\u724c\u3001\u81ea\u6478\u3001\u6697\u6760\u6216\u52a0\u6760\u3002";
        }
    }
}
