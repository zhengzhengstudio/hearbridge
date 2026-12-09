/*
 * Decompiled with CFR 0.152.
 */
package cn.zhengzhengstudio.boardgames;

import java.util.Arrays;
import java.util.Random;

public final class PropertyRules {
    public static final String[] NAMES = new String[]{"\u8d77\u70b9", "\u5317\u4eac", "\u673a\u4f1a", "\u4e0a\u6d77", "\u6240\u5f97\u7a0e", "\u5e7f\u5dde", "\u76d1\u72f1", "\u6df1\u5733", "\u547d\u8fd0", "\u676d\u5dde", "\u706b\u8f66\u7ad9", "\u5357\u4eac", "\u514d\u8d39\u505c\u8f66", "\u6210\u90fd", "\u673a\u4f1a", "\u91cd\u5e86", "\u5962\u4f88\u7a0e", "\u6b66\u6c49", "\u53bb\u76d1\u72f1", "\u897f\u5b89", "\u547d\u8fd0", "\u5929\u6d25", "\u706b\u8f66\u7ad9", "\u9752\u5c9b"};
    public static final int[] PRICE = new int[]{0, 1200, 0, 1400, 0, 1600, 0, 1800, 0, 2000, 0, 2200, 0, 2400, 0, 2600, 0, 2800, 0, 3000, 0, 3200, 0, 3600};
    public final int[] cash = new int[]{15000, 15000, 15000, 15000};
    public final int[] position = new int[4];
    public final int[] owner = new int[24];
    public final int[] houses = new int[24];
    public final int[] jail = new int[4];
    public final boolean[] mortgaged = new boolean[24];
    public final boolean[] bankrupt = new boolean[4];
    public int players = 4;
    public int turn = 0;
    public int phase = 0;
    public int winner = -1;
    public int dice;
    public String status = "\u6bcf\u4eba15000\uff1b\u7ecf\u8fc7\u8d77\u70b9\u9886\u53d62000\u3002";

    public PropertyRules() {
        Arrays.fill(this.owner, -1);
    }

    public static boolean property(int i) {
        return i >= 0 && i < 24 && PRICE[i] > 0;
    }

    public static int price(int i) {
        return PRICE[i];
    }

    public int rent(int i) {
        if (this.owner[i] < 0 || this.mortgaged[i]) {
            return 0;
        }
        int count = 0;
        for (int k = 0; k < 24; ++k) {
            if (this.owner[k] != this.owner[i] || !PropertyRules.property(k)) continue;
            ++count;
        }
        return (int)Math.round((double)PRICE[i] * 0.18 * (1.0 + (double)(count - 1) * 0.4) * (1.0 + (double)this.houses[i] * 0.8));
    }

    public boolean roll(int value) {
        return this.roll(value, new Random().nextInt(6));
    }

    public boolean roll(int value, int event) {
        if (this.phase != 0 || this.winner >= 0 || value < 1 || value > 6) {
            return false;
        }
        this.dice = value;
        this.phase = 2;
        if (this.jail[this.turn] > 0) {
            this.jail[this.turn] = 0;
            this.status = "\u76d1\u72f1\u505c\u7559\u4e00\u56de\u5408\uff0c\u4e0b\u4e00\u56de\u5408\u51fa\u72f1\u3002";
            return true;
        }
        int next = this.position[this.turn] + value;
        if (next >= 24) {
            int n = this.turn;
            this.cash[n] = this.cash[n] + 2000;
        }
        this.position[this.turn] = next % 24;
        int at = this.position[this.turn];
        this.status = "\u73a9\u5bb6" + (this.turn + 1) + "\u63b7\u51fa" + value + "\uff0c\u62b5\u8fbe" + NAMES[at] + "\u3002";
        if (PropertyRules.property(at)) {
            if (this.owner[at] < 0) {
                this.phase = 1;
                this.status = this.status + "\u53ef\u8d2d\u5730\uff0c\u4ef7\u683c" + PropertyRules.price(at) + "\u3002";
            } else if (this.owner[at] != this.turn) {
                int rent = this.rent(at);
                this.pay(this.turn, this.owner[at], rent);
                this.status = this.status + "\u79df\u91d1" + rent + "\u3002";
            }
        } else if (at == 4 || at == 16) {
            int tax = at == 4 ? 1200 : 800;
            this.pay(this.turn, -1, tax);
            this.status = this.status + "\u7f34\u7a0e" + tax + "\u3002";
        } else if (at == 18) {
            this.position[this.turn] = 6;
            this.jail[this.turn] = 1;
            this.status = this.status + "\u79fb\u81f3\u76d1\u72f1\uff0c\u4e0b\u56de\u5408\u505c\u7559\u3002";
        } else if (at == 2 || at == 8 || at == 14 || at == 20) {
            int delta = (new int[]{1500, 1000, 500, -500, -800, 2000})[Math.max(0, Math.min(5, event))];
            if (delta >= 0) {
                int n = this.turn;
                this.cash[n] = this.cash[n] + delta;
            } else {
                this.pay(this.turn, -1, -delta);
            }
            this.status = this.status + "\u4e8b\u4ef6" + (delta >= 0 ? "\u5956\u52b1" : "\u652f\u51fa") + Math.abs(delta) + "\u3002";
        }
        this.checkWinner();
        return true;
    }

    public boolean buy() {
        return this.buy(true);
    }

    public boolean buy(boolean yes) {
        int at = this.position[this.turn];
        if (this.phase != 1 || this.owner[at] >= 0 || !PropertyRules.property(at) || this.winner >= 0 || this.bankrupt[this.turn] || yes && this.cash[this.turn] < PropertyRules.price(at)) {
            return false;
        }
        if (yes) {
            int n = this.turn;
            this.cash[n] = this.cash[n] - PropertyRules.price(at);
            this.owner[at] = this.turn;
        }
        this.phase = 2;
        this.status = yes ? "\u5df2\u8d2d\u4e70" + NAMES[at] + "\uff0c\u53ef\u7ba1\u7406\u5730\u4ea7\u6216\u7ed3\u675f\u56de\u5408\u3002" : "\u5df2\u653e\u5f03\u8d2d\u4e70\uff0c\u53ef\u7ba1\u7406\u5730\u4ea7\u6216\u7ed3\u675f\u56de\u5408\u3002";
        return true;
    }

    public boolean build(int at) {
        int cost = PropertyRules.price(at) / 2;
        if (this.winner >= 0 || this.phase != 2 || this.bankrupt[this.turn] || this.owner[at] != this.turn || this.mortgaged[at] || this.houses[at] >= 3 || this.cash[this.turn] < cost) {
            return false;
        }
        int n = this.turn;
        this.cash[n] = this.cash[n] - cost;
        int n2 = at;
        this.houses[n2] = this.houses[n2] + 1;
        return true;
    }

    public boolean sellHouse(int at) {
        if (this.owner[at] != this.turn || this.houses[at] == 0 || this.phase != 2 || this.winner >= 0) {
            return false;
        }
        int n = at;
        this.houses[n] = this.houses[n] - 1;
        int n2 = this.turn;
        this.cash[n2] = this.cash[n2] + Math.round((float)PropertyRules.price(at) * 0.25f);
        return true;
    }

    public boolean mortgage(int at) {
        if (this.owner[at] != this.turn || this.houses[at] > 0 || this.phase == 1 || this.winner >= 0 || this.bankrupt[this.turn]) {
            return false;
        }
        int value = (int)Math.round((double)PropertyRules.price(at) * (this.mortgaged[at] ? 0.55 : 0.5));
        if (this.mortgaged[at]) {
            if (this.cash[this.turn] < value) {
                return false;
            }
            int n = this.turn;
            this.cash[n] = this.cash[n] - value;
        } else {
            int n = this.turn;
            this.cash[n] = this.cash[n] + value;
        }
        this.mortgaged[at] = !this.mortgaged[at];
        return true;
    }

    void pay(int from, int to, int amount) {
        int i;
        if (amount < 0) {
            return;
        }
        for (i = 0; i < 24 && this.cash[from] < amount; ++i) {
            while (this.owner[i] == from && this.houses[i] > 0 && this.cash[from] < amount) {
                int n = i;
                this.houses[n] = this.houses[n] - 1;
                int n2 = from;
                this.cash[n2] = this.cash[n2] + Math.round((float)PRICE[i] * 0.25f);
            }
        }
        for (i = 0; i < 24 && this.cash[from] < amount; ++i) {
            if (this.owner[i] != from || this.mortgaged[i]) continue;
            this.mortgaged[i] = true;
            int n = from;
            this.cash[n] = this.cash[n] + PRICE[i] / 2;
        }
        int paid = Math.min(this.cash[from], amount);
        int n = from;
        this.cash[n] = this.cash[n] - paid;
        if (to >= 0) {
            int n3 = to;
            this.cash[n3] = this.cash[n3] + paid;
        }
        if (paid < amount) {
            this.bankrupt[from] = true;
            for (int i2 = 0; i2 < 24; ++i2) {
                if (this.owner[i2] != from) continue;
                this.owner[i2] = to;
                this.houses[i2] = 0;
                if (to >= 0) continue;
                this.mortgaged[i2] = false;
            }
            this.status = this.status + "\u73a9\u5bb6" + (from + 1) + "\u7834\u4ea7\u9000\u51fa\u3002";
            this.checkWinner();
        }
    }

    public boolean end() {
        if (this.phase != 2 || this.winner >= 0) {
            return false;
        }
        do {
            this.turn = (this.turn + 1) % this.players;
        } while (this.bankrupt[this.turn]);
        this.phase = 0;
        this.status = "\u8f6e\u5230\u73a9\u5bb6" + (this.turn + 1) + "\u63b7\u9ab0\u3002";
        return true;
    }

    public void checkWinner() {
        int count = 0;
        int last = -1;
        for (int p = 0; p < this.players; ++p) {
            if (this.bankrupt[p]) continue;
            ++count;
            last = p;
        }
        if (count == 1) {
            this.winner = last;
            this.phase = 3;
            this.status = "\u73a9\u5bb6" + (last + 1) + "\u6210\u4e3a\u6700\u540e\u5e78\u5b58\u8005\uff0c\u83b7\u80dc\uff01";
        }
    }
}
