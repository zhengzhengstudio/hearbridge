/*
 * Decompiled with CFR 0.152.
 */
package cn.zhengzhengstudio.boardgames;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

public final class MineRules {
    public final boolean[] mines = new boolean[81];
    public final boolean[] revealed = new boolean[81];
    public final boolean[] flags = new boolean[81];
    public final int[] counts = new int[81];
    public boolean started = false;
    public boolean ended = false;
    public boolean won = false;
    public long seconds = 0L;

    public void reveal(int i) {
        if (i < 0 || i >= 81 || this.ended || this.flags[i]) {
            return;
        }
        if (!this.started) {
            int j;
            ArrayList<Integer> candidates = new ArrayList<Integer>();
            for (j = 0; j < 81; ++j) {
                if (Math.abs(i / 9 - j / 9) <= 1 && Math.abs(i % 9 - j % 9) <= 1) continue;
                candidates.add(j);
            }
            Collections.shuffle(candidates);
            for (int n = 0; n < 10; ++n) {
                this.mines[((Integer)candidates.get((int)n)).intValue()] = true;
            }
            for (j = 0; j < 81; ++j) {
                for (int k : MineRules.neighbors(j)) {
                    if (!this.mines[k]) continue;
                    int n = j;
                    this.counts[n] = this.counts[n] + 1;
                }
            }
            this.started = true;
        }
        if (this.revealed[i]) {
            int flagged = 0;
            for (int n : MineRules.neighbors(i)) {
                if (!this.flags[n]) continue;
                ++flagged;
            }
            if (flagged == this.counts[i]) {
                for (int n : MineRules.neighbors(i)) {
                    if (this.flags[n] || this.revealed[n]) continue;
                    this.open(n);
                }
            }
        } else {
            this.open(i);
        }
        int safe = 0;
        for (int j = 0; j < 81; ++j) {
            if (!this.revealed[j] || this.mines[j]) continue;
            ++safe;
        }
        if (safe == 71) {
            this.won = true;
            this.ended = true;
        }
    }

    void open(int i) {
        if (this.ended || this.revealed[i] || this.flags[i]) {
            return;
        }
        this.revealed[i] = true;
        if (this.mines[i]) {
            this.ended = true;
            for (int j = 0; j < 81; ++j) {
                if (!this.mines[j]) continue;
                this.revealed[j] = true;
            }
            return;
        }
        if (this.counts[i] == 0) {
            for (int n : MineRules.neighbors(i)) {
                this.open(n);
            }
        }
    }

    public void flag(int i) {
        if (!this.ended && i >= 0 && i < 81 && !this.revealed[i]) {
            this.flags[i] = !this.flags[i];
        }
    }

    public int remaining() {
        int n = 10;
        for (boolean f : this.flags) {
            if (!f) continue;
            --n;
        }
        return n;
    }

    static List<Integer> neighbors(int i) {
        ArrayList<Integer> n = new ArrayList<Integer>();
        for (int dr = -1; dr <= 1; ++dr) {
            for (int dc = -1; dc <= 1; ++dc) {
                int r = i / 9 + dr;
                int c = i % 9 + dc;
                if (dr == 0 && dc == 0 || r < 0 || r >= 9 || c < 0 || c >= 9) continue;
                n.add(r * 9 + c);
            }
        }
        return n;
    }
}
