/*
 * Decompiled with CFR 0.152.
 */
package cn.zhengzhengstudio.boardgames;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.Random;

public final class PartyRules {
    public final boolean wolfGame;
    public final int[] roles = new int[6];
    public final int[] votes = new int[6];
    public final boolean[] alive = new boolean[6];
    public int reveal = 0;
    public int phase = 0;
    public int actor = 0;
    public int day = 1;
    public int kill = -1;
    public int poison = -1;
    public int winner = -1;
    public boolean antidote = true;
    public boolean toxin = true;
    public boolean saved = false;
    public String message = "\u8bf7\u4f9d\u6b21\u79c1\u5bc6\u67e5\u770b\u8eab\u4efd\u3002";
    public String civilWord;
    public String spyWord;

    public PartyRules(boolean wolf) {
        this.wolfGame = wolf;
        Arrays.fill(this.alive, true);
        Arrays.fill(this.votes, -1);
        ArrayList<Integer> r = new ArrayList<Integer>(wolf ? Arrays.asList(1, 1, 2, 3, 0, 0) : Arrays.asList(1, 0, 0, 0, 0, 0));
        Collections.shuffle(r);
        for (int i = 0; i < 6; ++i) {
            this.roles[i] = r.get(i);
        }
        String[][] pair = new String[][]{{"\u725b\u5976", "\u8c46\u6d46"}, {"\u6708\u4eae", "\u592a\u9633"}, {"\u7bee\u7403", "\u8db3\u7403"}, {"\u706b\u9505", "\u70e7\u70e4"}};
        String[] words = pair[new Random().nextInt(pair.length)];
        this.civilWord = words[0];
        this.spyWord = words[1];
    }

    public String secret(int p) {
        return this.wolfGame ? (new String[]{"\u6751\u6c11\uff1a\u767d\u5929\u627e\u51fa\u72fc\u4eba", "\u72fc\u4eba\uff1a\u591c\u665a\u9009\u62e9\u88ad\u51fb\u76ee\u6807", "\u9884\u8a00\u5bb6\uff1a\u6bcf\u591c\u67e5\u9a8c\u4e00\u4eba", "\u5973\u5deb\uff1a\u5404\u4e00\u74f6\u89e3\u836f\u548c\u6bd2\u836f"})[this.roles[p]] : (this.roles[p] == 1 ? this.spyWord : this.civilWord);
    }

    public boolean revealed(int p) {
        if (this.phase != 0 || p != this.reveal) {
            return false;
        }
        ++this.reveal;
        if (this.reveal == 6) {
            if (this.wolfGame) {
                this.night();
            } else {
                this.phase = 1;
                this.message = "\u5f00\u59cb\u8ba8\u8bba\uff0c\u8f6e\u6d41\u63cf\u8ff0\u81ea\u5df1\u7684\u8bcd\u8bed\u3002";
            }
        }
        return true;
    }

    public boolean beginVote() {
        if (this.phase != 1 || this.winner >= 0) {
            return false;
        }
        this.phase = 2;
        Arrays.fill(this.votes, -1);
        this.actor = this.firstAlive();
        this.message = "\u8bf7\u73a9\u5bb6" + (this.actor + 1) + "\u79c1\u5bc6\u6295\u7968\u3002";
        return true;
    }

    int firstAlive() {
        for (int p = 0; p < 6; ++p) {
            if (!this.alive[p]) continue;
            return p;
        }
        return -1;
    }

    public boolean vote(int target) {
        if (this.phase != 2 || target < 0 || target > 5 || !this.alive[target] || target == this.actor || this.votes[this.actor] >= 0) {
            return false;
        }
        this.votes[this.actor] = target;
        int next = -1;
        for (int p = this.actor + 1; p < 6; ++p) {
            if (!this.alive[p]) continue;
            next = p;
            break;
        }
        if (next >= 0) {
            this.actor = next;
            this.message = "\u8bf7\u73a9\u5bb6" + (this.actor + 1) + "\u79c1\u5bc6\u6295\u7968\u3002";
            return true;
        }
        int[] counts = new int[6];
        for (int v : this.votes) {
            if (v < 0) continue;
            int n = v;
            counts[n] = counts[n] + 1;
        }
        int max = 0;
        int out = -1;
        boolean tie = false;
        for (int p = 0; p < 6; ++p) {
            if (!this.alive[p]) continue;
            if (counts[p] > max) {
                max = counts[p];
                out = p;
                tie = false;
                continue;
            }
            if (counts[p] != max) continue;
            tie = true;
        }
        if (!tie && out >= 0) {
            this.alive[out] = false;
            this.message = "\u73a9\u5bb6" + (out + 1) + "\u88ab\u6295\u51fa\u3002";
        } else {
            this.message = "\u5e73\u7968\uff0c\u65e0\u4eba\u51fa\u5c40\u3002";
        }
        this.check();
        if (this.winner < 0) {
            if (this.wolfGame) {
                this.night();
            } else {
                this.phase = 1;
                ++this.day;
                this.message = this.message + "\u7ee7\u7eed\u8ba8\u8bba\u3002";
            }
        }
        return true;
    }

    public void night() {
        this.phase = 3;
        this.poison = -1;
        this.kill = -1;
        this.saved = false;
        this.actor = this.roleSeat(1);
        this.message = "\u7b2c" + this.day + "\u591c\uff1a\u72fc\u4eba\u79c1\u5bc6\u9009\u62e9\u88ad\u51fb\u76ee\u6807\u3002";
    }

    public int roleSeat(int role) {
        for (int p = 0; p < 6; ++p) {
            if (!this.alive[p] || this.roles[p] != role) continue;
            return p;
        }
        return -1;
    }

    public boolean knife(int target) {
        if (this.phase != 3 || target < 0 || target > 5 || !this.alive[target] || this.roles[target] == 1) {
            return false;
        }
        this.kill = target;
        this.phase = 4;
        this.actor = this.roleSeat(2);
        if (this.actor < 0) {
            this.seer(-1);
        }
        return true;
    }

    public String seer(int target) {
        if (this.phase != 4) {
            return "\u5f53\u524d\u4e0d\u662f\u67e5\u9a8c\u9636\u6bb5";
        }
        String result = target >= 0 && target < 6 && this.alive[target] ? "\u73a9\u5bb6" + (target + 1) + (this.roles[target] == 1 ? "\u662f\u72fc\u4eba" : "\u662f\u597d\u4eba") : "\u65e0\u67e5\u9a8c";
        this.phase = 5;
        this.actor = this.roleSeat(3);
        if (this.actor < 0) {
            this.witch(false, -1);
        }
        return result;
    }

    public boolean witch(boolean save, int poisonTarget) {
        if (this.phase != 5 || save && !this.antidote || poisonTarget >= 0 && (!this.toxin || poisonTarget > 5 || !this.alive[poisonTarget]) || save && poisonTarget >= 0) {
            return false;
        }
        if (save) {
            this.antidote = false;
            this.saved = true;
        }
        if (poisonTarget >= 0) {
            this.toxin = false;
            this.poison = poisonTarget;
        }
        String deaths = "";
        if (this.kill >= 0 && !this.saved) {
            this.alive[this.kill] = false;
            deaths = deaths + "\u73a9\u5bb6" + (this.kill + 1) + " ";
        }
        if (this.poison >= 0) {
            this.alive[this.poison] = false;
            deaths = deaths + "\u73a9\u5bb6" + (this.poison + 1) + " ";
        }
        ++this.day;
        this.phase = 1;
        this.message = deaths.isEmpty() ? "\u5929\u4eae\uff0c\u6628\u591c\u5e73\u5b89\u3002" : "\u5929\u4eae\uff0c\u51fa\u5c40\uff1a" + deaths;
        this.check();
        return true;
    }

    public void check() {
        int bad = 0;
        int good = 0;
        for (int p = 0; p < 6; ++p) {
            if (!this.alive[p]) continue;
            if (this.roles[p] == 1) {
                ++bad;
                continue;
            }
            ++good;
        }
        if (bad == 0) {
            this.winner = 0;
            this.message = "\u597d\u4eba\u9635\u8425\u83b7\u80dc\uff01";
        } else if (this.wolfGame ? bad >= good : bad + good <= 3) {
            this.winner = 1;
            this.message = this.wolfGame ? "\u72fc\u4eba\u9635\u8425\u83b7\u80dc\uff01" : "\u5367\u5e95\u9635\u8425\u83b7\u80dc\uff01";
        }
    }
}
