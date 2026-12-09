/*
 * Decompiled with CFR 0.152.
 */
package cn.zhengzhengstudio.boardgames;

import java.util.ArrayList;
import java.util.List;

public final class GuandanRound {
    public final List<Integer> finish = new ArrayList<Integer>();
    public final int[] levels = new int[]{2, 2};
    public int level = 2;
    public int winningTeam = -1;
    public int advance = 0;

    public void begin() {
        this.finish.clear();
        this.winningTeam = -1;
        this.advance = 0;
    }

    public boolean out(int p) {
        return this.finish.contains(p);
    }

    public boolean record(int p, List<? extends List<Integer>> hands) {
        if (hands.get(p).isEmpty() && !this.out(p)) {
            this.finish.add(p);
        }
        if (this.finish.size() < 3) {
            return false;
        }
        for (int i = 0; i < 4; ++i) {
            if (this.out(i)) continue;
            this.finish.add(i);
            break;
        }
        this.winningTeam = this.finish.get(0) % 2;
        int mate = (this.finish.get(0) + 2) % 4;
        int place = this.finish.indexOf(mate);
        this.advance = place == 1 ? 3 : (place == 2 ? 2 : 1);
        this.levels[this.winningTeam] = Math.min(14, this.levels[this.winningTeam] + this.advance);
        this.level = this.levels[this.winningTeam];
        return true;
    }

    public int next(int p) {
        for (int n = 1; n <= 4; ++n) {
            int seat = (p + n) % 4;
            if (this.out(seat)) continue;
            return seat;
        }
        return p;
    }

    public int lead(int last) {
        return this.out(last) ? (this.out((last + 2) % 4) ? this.next(last) : (last + 2) % 4) : last;
    }

    public int passCount(int last) {
        return 4 - this.finish.size() - (this.out(last) ? 0 : 1);
    }

    public String result() {
        StringBuilder s = new StringBuilder("\u540d\u6b21\uff1a");
        for (int p : this.finish) {
            s.append("\u73a9\u5bb6").append(p + 1).append(" ");
        }
        return s + "\uff1b\u9635\u8425" + (this.winningTeam == 0 ? "1/3" : "2/4") + "\u83b7\u80dc\uff0c\u5347" + this.advance + "\u7ea7\u3002\u5f53\u524d\u7ea7\u724c " + this.level + "\uff08A=14\uff09";
    }
}
