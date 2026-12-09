/*
 * Decompiled with CFR 0.152.
 */
package cn.zhengzhengstudio.boardgames;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;

public final class RummyRules {
    public final List<List<Integer>> hands = new ArrayList<List<Integer>>();
    public final List<List<Integer>> sets = new ArrayList<List<Integer>>();
    public final List<List<Integer>> pending = new ArrayList<List<Integer>>();
    public final List<Integer> deck = new ArrayList<Integer>();
    public final boolean[] opened = new boolean[4];
    public int players = 3;
    public int turn = 0;
    public int winner = -1;
    public boolean played = false;
    public String status = "\u9009\u724c\u7ec4\u6210\u987a\u5b50/\u523b\u5b50\uff0c\u9996\u6b21\u5f00\u95e8\u5408\u8ba1\u81f3\u5c1130\u3002";

    public RummyRules() {
        for (int i = 0; i < 4; ++i) {
            this.hands.add(new ArrayList());
        }
        this.reset(3);
    }

    public void reset(int n) {
        this.players = n;
        this.turn = 0;
        this.winner = -1;
        this.played = false;
        this.deck.clear();
        this.sets.clear();
        this.pending.clear();
        Arrays.fill(this.opened, false);
        for (List<Integer> h : this.hands) {
            h.clear();
        }
        for (int copy = 0; copy < 2; ++copy) {
            for (int c = 0; c < 4; ++c) {
                for (int v = 1; v <= 13; ++v) {
                    this.deck.add(c * 20 + v);
                }
            }
        }
        this.deck.add(99);
        this.deck.add(99);
        Collections.shuffle(this.deck);
        for (int p = 0; p < this.players; ++p) {
            for (int k = 0; k < 14; ++k) {
                this.hands.get(p).add(this.deck.remove(this.deck.size() - 1));
            }
        }
        this.sort();
    }

    public void sort() {
        for (List<Integer> h : this.hands) {
            Collections.sort(h);
        }
    }

    public static int score(List<Integer> tiles) {
        if (tiles.size() < 3 || tiles.size() > 13) {
            return -1;
        }
        ArrayList<Integer> plain = new ArrayList<Integer>();
        int wild = 0;
        for (int t : tiles) {
            if (t == 99) {
                ++wild;
                continue;
            }
            if (t / 20 < 0 || t / 20 > 3 || t % 20 < 1 || t % 20 > 13) {
                return -1;
            }
            plain.add(t);
        }
        if (wild > 2 || plain.isEmpty()) {
            return -1;
        }
        return RummyRules.scoreWild(plain, wild);
    }

    static int scoreWild(ArrayList<Integer> t, int wild) {
        if (wild == 0) {
            return RummyRules.normal(t);
        }
        int best = -1;
        for (int c = 0; c < 4; ++c) {
            for (int v = 1; v <= 13; ++v) {
                t.add(c * 20 + v);
                best = Math.max(best, RummyRules.scoreWild(t, wild - 1));
                t.remove(t.size() - 1);
            }
        }
        return best;
    }

    static int normal(List<Integer> t) {
        HashSet<Integer> unique = new HashSet<Integer>(t);
        if (unique.size() != t.size()) {
            return -1;
        }
        int value = t.get(0) % 20;
        int color = t.get(0) / 20;
        boolean group = t.size() <= 4;
        boolean run = true;
        ArrayList<Integer> values = new ArrayList<Integer>();
        int sum = 0;
        for (int tile : t) {
            group &= tile % 20 == value;
            run &= tile / 20 == color;
            values.add(tile % 20);
            sum += tile % 20;
        }
        Collections.sort(values);
        for (int i = 1; i < values.size(); ++i) {
            run &= (Integer)values.get(i) == (Integer)values.get(i - 1) + 1;
        }
        return group || run ? sum : -1;
    }

    boolean owns(List<Integer> tiles) {
        ArrayList copy = new ArrayList(this.hands.get(this.turn));
        for (Integer t : tiles) {
            if (copy.remove(t)) continue;
            return false;
        }
        return true;
    }

    public boolean meld(List<Integer> tiles) {
        if (this.winner != -1 || RummyRules.score(tiles) < 0 || !this.owns(tiles)) {
            return false;
        }
        for (Integer t : tiles) {
            this.hands.get(this.turn).remove(t);
        }
        this.pending.add(new ArrayList<Integer>(tiles));
        this.status = "\u7ec4\u5408\u5df2\u6682\u5b58\uff1b\u786e\u8ba4\u7ed3\u675f\u56de\u5408\u63d0\u4ea4\uff0c\u53d6\u6d88\u53ef\u8fd8\u539f\u3002";
        return true;
    }

    public boolean extend(int index, List<Integer> tiles) {
        if (this.winner != -1 || !this.opened[this.turn] || !this.pending.isEmpty() || tiles.isEmpty() || index < 0 || index >= this.sets.size() || !this.owns(tiles)) {
            return false;
        }
        ArrayList<Integer> combined = new ArrayList<Integer>((Collection)this.sets.get(index));
        combined.addAll(tiles);
        if (RummyRules.score(combined) < 0) {
            return false;
        }
        for (Integer t : tiles) {
            this.hands.get(this.turn).remove(t);
        }
        this.sets.set(index, combined);
        this.played = true;
        this.check();
        return true;
    }

    public void cancel() {
        for (List<Integer> s : this.pending) {
            this.hands.get(this.turn).addAll(s);
        }
        this.pending.clear();
        this.sort();
    }

    public boolean end() {
        if (this.winner != -1) {
            return false;
        }
        if (!this.pending.isEmpty()) {
            int total = 0;
            for (List<Integer> s : this.pending) {
                total += RummyRules.score(s);
            }
            if (!this.opened[this.turn] && total < 30) {
                this.status = "\u5f00\u95e8\u4e0d\u8db330\uff0c\u8bf7\u7ee7\u7eed\u7ec4\u724c\u6216\u53d6\u6d88\u3002";
                return false;
            }
            this.opened[this.turn] = true;
            this.sets.addAll(this.pending);
            this.pending.clear();
            this.played = true;
        }
        if (!this.played) {
            this.status = "\u672a\u51fa\u724c\uff0c\u8bf7\u6478\u4e00\u5f20\u7ed3\u675f\u56de\u5408\u3002";
            return false;
        }
        this.check();
        if (this.winner == -1) {
            this.next();
        }
        return true;
    }

    public boolean draw() {
        if (this.winner != -1 || this.played || !this.pending.isEmpty()) {
            return false;
        }
        if (this.deck.isEmpty()) {
            this.winner = -2;
            this.status = "\u724c\u6c60\u8017\u5c3d\uff0c\u5e73\u5c40\u3002";
            return true;
        }
        this.hands.get(this.turn).add(this.deck.remove(this.deck.size() - 1));
        this.next();
        return true;
    }

    void check() {
        if (this.hands.get(this.turn).isEmpty()) {
            this.winner = this.turn;
            this.status = "\u73a9\u5bb6" + (this.turn + 1) + "\u51fa\u5b8c\u83b7\u80dc\uff01";
        }
    }

    void next() {
        this.turn = (this.turn + 1) % this.players;
        this.played = false;
        this.sort();
        this.status = "\u8f6e\u5230\u73a9\u5bb6" + (this.turn + 1);
    }

    List<Integer> candidate() {
        List<Integer> h = this.hands.get(this.turn);
        ArrayList<Integer> best = null;
        int bestScore = -1;
        for (int a = 0; a < h.size(); ++a) {
            for (int b = a + 1; b < h.size(); ++b) {
                for (int c = b + 1; c < h.size(); ++c) {
                    List<Integer> s = Arrays.asList(h.get(a), h.get(b), h.get(c));
                    int sc = RummyRules.score(s);
                    if (sc <= bestScore) continue;
                    best = new ArrayList<Integer>(s);
                    bestScore = sc;
                }
            }
        }
        for (int color = 0; color < 4; ++color) {
            block4: for (int start = 1; start <= 11; ++start) {
                ArrayList<Integer> s = new ArrayList<Integer>();
                int wild = Collections.frequency(h, 99);
                for (int v = start; v <= 13; ++v) {
                    if (h.contains(color * 20 + v)) {
                        s.add(color * 20 + v);
                    } else {
                        if (wild-- <= 0) continue block4;
                        s.add(99);
                    }
                    int sc = RummyRules.score(s);
                    if (sc <= bestScore) continue;
                    best = new ArrayList<Integer>(s);
                    bestScore = sc;
                }
            }
        }
        return best;
    }

    public void ai() {
        while (this.turn != 0 && this.winner == -1) {
            List<Integer> choice = this.candidate();
            if (choice != null) {
                this.meld(choice);
                while (!this.opened[this.turn] && this.pending.stream().mapToInt(RummyRules::score).sum() < 30 && (choice = this.candidate()) != null) {
                    this.meld(choice);
                }
                if (this.end()) continue;
                this.cancel();
            }
            if (this.played) {
                this.end();
                continue;
            }
            this.draw();
        }
    }
}
