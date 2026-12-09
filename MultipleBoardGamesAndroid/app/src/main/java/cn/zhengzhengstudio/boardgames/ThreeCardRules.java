/*
 * Decompiled with CFR 0.152.
 */
package cn.zhengzhengstudio.boardgames;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.Iterator;

public final class ThreeCardRules {
    public final int[][] cards = new int[4][3];
    public final int[] chips = new int[]{100, 100, 100, 100};
    public final boolean[] folded = new boolean[4];
    public final boolean[] seen = new boolean[4];
    public int turn = 0;
    public int pot = 0;
    public int winner = -1;
    public int round = 0;
    public String status = "\u865a\u62df\u7b79\u7801\uff0c\u65e0\u73b0\u91d1\u3002\u53ef\u770b\u724c\u3001\u8ddf\u6ce8\u3001\u5f03\u724c\u6216\u6bd4\u724c\u3002";

    public ThreeCardRules() {
        this.deal();
    }

    public void deal() {
        Arrays.fill(this.folded, false);
        Arrays.fill(this.seen, false);
        ArrayList<Integer> d = new ArrayList<Integer>();
        for (int i = 0; i < 52; ++i) {
            d.add(i);
        }
        Collections.shuffle(d);
        this.pot = 0;
        this.winner = -1;
        this.round = 0;
        this.turn = 0;
        for (int p = 0; p < 4; ++p) {
            if (this.chips[p] < 1) {
                this.folded[p] = true;
            } else {
                int n = p;
                this.chips[n] = this.chips[n] - 1;
                ++this.pot;
            }
            for (int c = 0; c < 3; ++c) {
                this.cards[p][c] = (Integer)d.remove(d.size() - 1);
            }
        }
        this.check();
        if (this.winner == -1) {
            while (this.folded[this.turn]) {
                this.turn = (this.turn + 1) % 4;
            }
        }
    }

    public static long strength(int[] hand) {
        int[] r = new int[]{hand[0] % 13 + 2, hand[1] % 13 + 2, hand[2] % 13 + 2};
        Arrays.sort(r);
        boolean flush = hand[0] / 13 == hand[1] / 13 && hand[1] / 13 == hand[2] / 13;
        boolean straight = r[2] - r[0] == 2 && r[1] != r[0] && r[1] != r[2];
        int high = r[2];
        if (Arrays.equals(r, new int[]{2, 3, 14})) {
            straight = true;
            high = 3;
        }
        int kind = r[0] == r[2] ? 5 : (straight && flush ? 4 : (flush ? 3 : (straight ? 2 : (r[0] == r[1] || r[1] == r[2] ? 1 : 0))));
        long rank = kind;
        if (kind == 5) {
            rank = rank * 15L + (long)r[1];
        } else if (kind == 2 || kind == 4) {
            rank = rank * 15L + (long)high;
        } else if (kind == 1) {
            rank = (rank * 15L + (long)r[1]) * 15L + (long)(r[0] == r[1] ? r[2] : r[0]);
        } else {
            for (int i = 2; i >= 0; --i) {
                rank = rank * 15L + (long)r[i];
            }
        }
        return ((long)kind << 32) + rank;
    }

    public boolean call() {
        int cost;
        if (this.winner != -1 || this.folded[this.turn]) {
            return false;
        }
        int n = cost = this.seen[this.turn] ? 2 : 1;
        if (this.chips[this.turn] < cost) {
            return false;
        }
        int n2 = this.turn;
        this.chips[n2] = this.chips[n2] - cost;
        this.pot += cost;
        this.next();
        return true;
    }

    public boolean fold() {
        if (this.winner != -1) {
            return false;
        }
        this.folded[this.turn] = true;
        this.check();
        if (this.winner == -1) {
            this.next();
        }
        return true;
    }

    public boolean compare(int other) {
        int cost;
        if (this.winner != -1 || other == this.turn || other < 0 || other > 3 || this.folded[other]) {
            return false;
        }
        int n = cost = this.seen[this.turn] ? 4 : 2;
        if (this.chips[this.turn] < cost) {
            return false;
        }
        int n2 = this.turn;
        this.chips[n2] = this.chips[n2] - cost;
        this.pot += cost;
        long mine = ThreeCardRules.strength((int[])this.cards[this.turn]);
        long theirs = ThreeCardRules.strength((int[])this.cards[other]);
        this.folded[mine > theirs ? other : this.turn] = true;
        this.check();
        if (this.winner == -1) {
            this.next();
        }
        return true;
    }

    void next() {
        ++this.round;
        if (this.round >= 40) {
            this.showdown();
            return;
        }
        do {
            this.turn = (this.turn + 1) % 4;
        } while (this.folded[this.turn]);
        this.check();
    }

    void check() {
        int count = 0;
        int last = -1;
        for (int p = 0; p < 4; ++p) {
            if (this.folded[p]) continue;
            ++count;
            last = p;
        }
        if (count <= 1) {
            int n = this.winner = last < 0 ? -2 : last;
            if (last >= 0) {
                int n2 = last;
                this.chips[n2] = this.chips[n2] + this.pot;
            }
            this.pot = 0;
            this.status = last < 0 ? "\u65e0\u53ef\u53c2\u4e0e\u73a9\u5bb6" : "\u73a9\u5bb6" + (last + 1) + "\u8d62\u5f97\u5e95\u6c60\u3002";
        }
    }

    public void showdown() {
        long best = -1L;
        ArrayList<Integer> winners = new ArrayList<Integer>();
        for (int p = 0; p < 4; ++p) {
            if (this.folded[p]) continue;
            long value = ThreeCardRules.strength(this.cards[p]);
            if (value > best) {
                best = value;
                winners.clear();
                winners.add(p);
                continue;
            }
            if (value != best) continue;
            winners.add(p);
        }
        if (winners.isEmpty()) {
            return;
        }
        int remainder = this.pot % winners.size();
        Iterator iterator = winners.iterator();
        while (iterator.hasNext()) {
            int p;
            int n = p = ((Integer)iterator.next()).intValue();
            this.chips[n] = this.chips[n] + (this.pot / winners.size() + (remainder-- > 0 ? 1 : 0));
        }
        this.winner = (Integer)winners.get(0);
        this.pot = 0;
        this.status = "\u644a\u724c\uff0c\u83b7\u80dc\u73a9\u5bb6\uff1a" + winners + "\uff08\u4ece0\u8ba1\u53f7\uff1b\u540c\u724c\u529b\u5e73\u5206\uff09\u3002";
    }

    public void ai() {
        while (this.turn != 0 && this.winner == -1) {
            this.seen[this.turn] = true;
            if (this.chips[this.turn] < 2) {
                this.fold();
                continue;
            }
            if (this.round > 8 && this.chips[this.turn] >= 4) {
                this.compare(this.nextOpponent());
                continue;
            }
            this.call();
        }
    }

    int nextOpponent() {
        for (int n = 1; n < 4; ++n) {
            if (this.folded[(this.turn + n) % 4]) continue;
            return (this.turn + n) % 4;
        }
        return 0;
    }
}
