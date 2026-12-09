/*
 * Decompiled with CFR 0.152.
 */
package cn.zhengzhengstudio.boardgames;

final class LudoRules {
    LudoRules() {
    }

    static int cell(int player, int progress) {
        return progress >= 1 && progress <= 50 ? (player * 13 + progress - 1) % 52 : -1;
    }

    static boolean legal(int[][] pieces, int player, int piece, int dice) {
        return dice >= 1 && dice <= 6 && pieces[player][piece] < 56 && (pieces[player][piece] >= 0 || dice == 6);
    }

    private static int capture(int[][] pieces, int player, int absolute) {
        int count = 0;
        for (int opponent = 0; opponent < 4; ++opponent) {
            if (opponent == player) continue;
            for (int piece = 0; piece < 4; ++piece) {
                if (LudoRules.cell(opponent, pieces[opponent][piece]) != absolute) continue;
                pieces[opponent][piece] = -1;
                ++count;
            }
        }
        return count;
    }

    private static void fly(int[][] pieces, int player, Result result) {
        result.to += 12;
        result.flew = true;
        int opponent = (player + 2) % 4;
        for (int piece = 0; piece < 4; ++piece) {
            if (pieces[opponent][piece] != 53) continue;
            pieces[opponent][piece] = -1;
            ++result.captured;
        }
        result.captured += LudoRules.capture(pieces, player, LudoRules.cell(player, result.to));
    }

    static Result move(int[][] pieces, int player, int piece, int dice) {
        if (!LudoRules.legal(pieces, player, piece, dice)) {
            return null;
        }
        Result result = new Result();
        int n = result.to = pieces[player][piece] < 0 ? 0 : pieces[player][piece] + dice;
        if (result.to > 56) {
            result.to = 112 - result.to;
            result.bounced = true;
        }
        if (result.to >= 1 && result.to <= 50) {
            boolean direct;
            result.captured += LudoRules.capture(pieces, player, LudoRules.cell(player, result.to));
            boolean bl = direct = result.to == 18;
            if (direct) {
                LudoRules.fly(pieces, player, result);
            }
            if ((LudoRules.cell(player, result.to) + 3) % 4 == player && result.to + 4 <= 50) {
                result.to += 4;
                result.jumped = true;
                result.captured += LudoRules.capture(pieces, player, LudoRules.cell(player, result.to));
                if (!direct && result.to == 18) {
                    LudoRules.fly(pieces, player, result);
                }
            }
        }
        pieces[player][piece] = result.to;
        result.won = true;
        for (int progress : pieces[player]) {
            if (progress == 56) continue;
            result.won = false;
        }
        return result;
    }

    static final class Result {
        int to;
        int captured;
        boolean jumped;
        boolean flew;
        boolean bounced;
        boolean won;

        Result() {
        }
    }
}
