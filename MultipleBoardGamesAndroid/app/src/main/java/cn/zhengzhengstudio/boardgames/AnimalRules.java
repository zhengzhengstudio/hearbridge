/*
 * Decompiled with CFR 0.152.
 */
package cn.zhengzhengstudio.boardgames;

public final class AnimalRules {
    public final int[] board = new int[81];
    public int turn = 1;
    public int winner = 0;

    public AnimalRules() {
        int[][] pieces;
        for (int[] p : pieces = new int[][]{{0, 0, -7}, {0, 6, -6}, {1, 1, -3}, {1, 5, -2}, {2, 0, -1}, {2, 2, -5}, {2, 4, -4}, {2, 6, -8}, {8, 6, 7}, {8, 0, 6}, {7, 5, 3}, {7, 1, 2}, {6, 6, 1}, {6, 4, 5}, {6, 2, 4}, {6, 0, 8}}) {
            this.board[p[0] * 9 + p[1]] = p[2];
        }
    }

    public static boolean water(int i) {
        int r = i / 9;
        int c = i % 9;
        return r >= 3 && r <= 5 && (c == 1 || c == 2 || c == 4 || c == 5);
    }

    static int den(int i) {
        return i == 3 ? -1 : (i == 75 ? 1 : 0);
    }

    static int trap(int i) {
        return i == 2 || i == 4 || i == 12 ? -1 : (i == 74 || i == 76 || i == 66 ? 1 : 0);
    }

    public boolean legal(int a, int b) {
        if (this.winner != 0 || a < 0 || a >= 81 || b < 0 || b >= 81 || b % 9 > 6) {
            return false;
        }
        int p = this.board[a];
        int q = this.board[b];
        int rank = Math.abs(p);
        if (p * this.turn <= 0 || q * this.turn > 0 || AnimalRules.den(b) == this.turn) {
            return false;
        }
        int dr = b / 9 - a / 9;
        int dc = b % 9 - a % 9;
        if (dr != 0 && dc != 0) {
            return false;
        }
        if (Math.abs(dr) + Math.abs(dc) != 1) {
            if (rank != 6 && rank != 7) {
                return false;
            }
            int step = Integer.signum(dr) * 9 + Integer.signum(dc);
            int n = 0;
            for (int i = a + step; i != b; i += step) {
                if (!AnimalRules.water(i) || this.board[i] != 0) {
                    return false;
                }
                if (++n <= 4) continue;
                return false;
            }
            if (n == 0 || AnimalRules.water(b)) {
                return false;
            }
        }
        if (AnimalRules.water(b) && rank != 1) {
            return false;
        }
        if (q == 0) {
            return true;
        }
        if (AnimalRules.water(a) != AnimalRules.water(b)) {
            return false;
        }
        if (AnimalRules.trap(b) == this.turn) {
            return true;
        }
        if (AnimalRules.trap(a) == -this.turn) {
            return false;
        }
        int target = Math.abs(q);
        if (rank == 1 && target == 8) {
            return true;
        }
        if (rank == 8 && target == 1) {
            return false;
        }
        return rank >= target;
    }

    public boolean move(int a, int b) {
        if (!this.legal(a, b)) {
            return false;
        }
        this.board[b] = this.board[a];
        this.board[a] = 0;
        if (AnimalRules.den(b) == -this.turn) {
            this.winner = this.turn;
        }
        this.turn = -this.turn;
        if (this.winner == 0) {
            boolean available = false;
            for (int i = 0; i < 81; ++i) {
                for (int j = 0; j < 81; ++j) {
                    if (!this.legal(i, j)) continue;
                    available = true;
                }
            }
            if (!available) {
                this.winner = -this.turn;
            }
        }
        return true;
    }
}
