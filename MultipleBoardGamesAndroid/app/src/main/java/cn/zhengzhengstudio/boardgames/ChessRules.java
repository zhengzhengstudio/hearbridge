/*
 * Decompiled with CFR 0.152.
 */
package cn.zhengzhengstudio.boardgames;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

public final class ChessRules {
    public char[] board = new char[64];
    public boolean white = true;
    public int rights = 15;
    public int enPassant = -1;
    public int halfMoves;
    public final Map<String, Integer> repetitions = new HashMap<String, Integer>();

    public ChessRules() {
        this.reset();
    }

    public void reset() {
        this.board = "rnbqkbnrpppppppp................................PPPPPPPPRNBQKBNR".toCharArray();
        this.white = true;
        this.rights = 15;
        this.enPassant = -1;
        this.halfMoves = 0;
        this.repetitions.clear();
        this.repetitions.put(this.positionKey(), 1);
    }

    private ChessRules copy() {
        ChessRules c = new ChessRules();
        c.board = (char[])this.board.clone();
        c.white = this.white;
        c.rights = this.rights;
        c.enPassant = this.enPassant;
        c.halfMoves = this.halfMoves;
        c.repetitions.clear();
        c.repetitions.putAll(this.repetitions);
        return c;
    }

    static boolean side(char p) {
        return Character.isUpperCase(p);
    }

    public boolean attacked(int target, boolean byWhite) {
        for (int i = 0; i < 64; ++i) {
            if (this.board[i] == '.' || ChessRules.side(this.board[i]) != byWhite || !this.pseudo(i, target, true)) continue;
            return true;
        }
        return false;
    }

    public boolean check(boolean player) {
        for (int i = 0; i < 64; ++i) {
            if (this.board[i] != (player ? (char)'K' : 'k')) continue;
            return this.attacked(i, !player);
        }
        return true;
    }

    private boolean pseudo(int a, int b, boolean attack) {
        if (a == b || a < 0 || b < 0 || a > 63 || b > 63 || this.board[a] == '.') {
            return false;
        }
        char p = this.board[a];
        boolean w = ChessRules.side(p);
        int dr = b / 8 - a / 8;
        int dc = b % 8 - a % 8;
        if (!(attack || this.board[b] == '.' || ChessRules.side(this.board[b]) != w && Character.toLowerCase(this.board[b]) != 'k')) {
            return false;
        }
        switch (Character.toLowerCase(p)) {
            case 'p': {
                int d;
                int n = d = w ? -1 : 1;
                if (attack) {
                    return dr == d && Math.abs(dc) == 1;
                }
                if (dc == 0) {
                    return this.board[b] == '.' && (dr == d || a / 8 == (w ? 6 : 1) && dr == 2 * d && this.board[a + 8 * d] == '.');
                }
                return dr == d && Math.abs(dc) == 1 && (this.board[b] != '.' || b == this.enPassant);
            }
            case 'n': {
                return Math.abs(dr) * Math.abs(dc) == 2;
            }
            case 'k': {
                int rook;
                if (Math.max(Math.abs(dr), Math.abs(dc)) == 1) {
                    return true;
                }
                if (attack || dr != 0 || Math.abs(dc) != 2 || a != (w ? 60 : 4) || this.check(w)) {
                    return false;
                }
                int bit = w ? (dc > 0 ? 1 : 2) : (dc > 0 ? 4 : 8);
                int n = rook = dc > 0 ? a + 3 : a - 4;
                if ((this.rights & bit) == 0 || this.board[rook] != (w ? (char)'R' : 'r')) {
                    return false;
                }
                for (int x = a + (dc > 0 ? 1 : -1); x != rook; x += dc > 0 ? 1 : -1) {
                    if (this.board[x] == '.') continue;
                    return false;
                }
                return !this.attacked(a + (dc > 0 ? 1 : -1), !w) && !this.attacked(b, !w);
            }
            case 'b': {
                if (Math.abs(dr) == Math.abs(dc)) break;
                return false;
            }
            case 'r': {
                if (dr == 0 || dc == 0) break;
                return false;
            }
            case 'q': {
                if (dr == 0 || dc == 0 || Math.abs(dr) == Math.abs(dc)) break;
                return false;
            }
            default: {
                return false;
            }
        }
        int step = Integer.signum(dr) * 8 + Integer.signum(dc);
        for (int i = a + step; i != b; i += step) {
            if (this.board[i] == '.') continue;
            return false;
        }
        return true;
    }

    public boolean legal(int a, int b) {
        if (a < 0 || a >= 64 || this.board[a] == '.' || ChessRules.side(this.board[a]) != this.white || !this.pseudo(a, b, false)) {
            return false;
        }
        ChessRules c = this.copy();
        c.apply(a, b, 'Q');
        return !c.check(this.white);
    }

    public List<int[]> moves() {
        ArrayList<int[]> result = new ArrayList<int[]>();
        for (int a = 0; a < 64; ++a) {
            for (int b = 0; b < 64; ++b) {
                if (!this.legal(a, b)) continue;
                result.add(new int[]{a, b});
            }
        }
        return result;
    }

    public boolean move(int a, int b, char promotion) {
        if (this.drawReason() != null || !this.legal(a, b)) {
            return false;
        }
        this.apply(a, b, promotion);
        String key = this.positionKey();
        this.repetitions.put(key, this.repetitions.getOrDefault(key, 0) + 1);
        return true;
    }

    private void apply(int a, int b, char promotion) {
        char p = this.board[a];
        char captured = this.board[b];
        boolean w = ChessRules.side(p);
        int oldEp = this.enPassant;
        this.enPassant = -1;
        int n = this.halfMoves = Character.toLowerCase(p) == 'p' || captured != '.' ? 0 : this.halfMoves + 1;
        if (Character.toLowerCase(p) == 'p') {
            if (b == oldEp && captured == '.' && a % 8 != b % 8) {
                this.board[b + (w ? 8 : -8)] = 46;
            }
            if (Math.abs(a - b) == 16) {
                this.enPassant = (a + b) / 2;
            }
        }
        if (Character.toLowerCase(p) == 'k') {
            this.rights &= w ? 12 : 3;
            if (Math.abs(a - b) == 2) {
                int rook = b > a ? a + 3 : a - 4;
                this.board[(a + b) / 2] = this.board[rook];
                this.board[rook] = 46;
            }
        }
        int[] corners = new int[]{63, 56, 7, 0};
        for (int i = 0; i < 4; ++i) {
            if (a != corners[i] && b != corners[i]) continue;
            this.rights &= ~(1 << i);
        }
        this.board[a] = 46;
        this.board[b] = p;
        if (Character.toLowerCase(p) == 'p' && (b / 8 == 0 || b / 8 == 7)) {
            char q = Character.toUpperCase(promotion);
            if ("QRBN".indexOf(q) < 0) {
                q = 'Q';
            }
            this.board[b] = w ? q : Character.toLowerCase(q);
        }
        this.white = !this.white;
    }

    public String status() {
        if (this.moves().isEmpty()) {
            return this.check(this.white) ? (this.white ? "\u9ed1\u65b9\u5c06\u6b7b\u83b7\u80dc" : "\u767d\u65b9\u5c06\u6b7b\u83b7\u80dc") : "\u903c\u548c";
        }
        String draw = this.drawReason();
        if (draw != null) {
            return draw;
        }
        return (this.white ? "\u767d\u65b9" : "\u9ed1\u65b9") + "\u884c\u68cb" + (this.check(this.white) ? " \u00b7 \u5c06\u519b" : "");
    }

    public String positionKey() {
        int ep = -1;
        if (this.enPassant >= 0) {
            int row = this.enPassant / 8 + (this.white ? 1 : -1);
            for (int dc : new int[]{-1, 1}) {
                int from;
                int col = this.enPassant % 8 + dc;
                if (row < 0 || row >= 8 || col < 0 || col >= 8 || this.board[from = row * 8 + col] != (this.white ? (char)'P' : 'p') || !this.legal(from, this.enPassant)) continue;
                ep = this.enPassant;
            }
        }
        return new String(this.board) + this.white + ":" + this.rights + ":" + ep;
    }

    public String drawReason() {
        if (this.halfMoves >= 100) {
            return "\u4e94\u5341\u56de\u5408\u548c\u68cb";
        }
        if (this.repetitions.getOrDefault(this.positionKey(), 0) >= 3) {
            return "\u4e09\u6b21\u91cd\u590d\u5c40\u9762\u548c\u68cb";
        }
        int minors = 0;
        int knights = 0;
        int bishopColor = -1;
        boolean sameBishops = true;
        for (int i = 0; i < 64; ++i) {
            char p = Character.toLowerCase(this.board[i]);
            if (p == '.' || p == 'k') continue;
            if (p != 'b' && p != 'n') {
                return null;
            }
            ++minors;
            if (p == 'n') {
                ++knights;
                continue;
            }
            int color = (i / 8 + i % 8) % 2;
            if (bishopColor >= 0 && bishopColor != color) {
                sameBishops = false;
            }
            bishopColor = color;
        }
        return minors <= 1 || knights == 0 && sameBishops ? "\u5b50\u529b\u4e0d\u8db3\u548c\u68cb" : null;
    }
}
