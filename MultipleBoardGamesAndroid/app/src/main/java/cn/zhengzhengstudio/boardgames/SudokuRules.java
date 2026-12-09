/*
 * Decompiled with CFR 0.152.
 */
package cn.zhengzhengstudio.boardgames;

public final class SudokuRules {
    public static boolean valid(int[] cells, int index) {
        int n = cells[index];
        if (n == 0) {
            return true;
        }
        for (int i = 0; i < 81; ++i) {
            if (i == index || cells[i] != n || i / 9 != index / 9 && i % 9 != index % 9 && (i / 27 != index / 27 || i % 9 / 3 != index % 9 / 3)) continue;
            return false;
        }
        return true;
    }

    public static boolean solve(int[] cells) {
        int at = -1;
        int best = 10;
        for (int i = 0; i < 81; ++i) {
            if (cells[i] != 0) {
                if (SudokuRules.valid(cells, i)) continue;
                return false;
            }
            int count = 0;
            for (int n = 1; n <= 9; ++n) {
                cells[i] = n;
                if (!SudokuRules.valid(cells, i)) continue;
                ++count;
            }
            cells[i] = 0;
            if (count == 0) {
                return false;
            }
            if (count >= best) continue;
            best = count;
            at = i;
        }
        if (at < 0) {
            return true;
        }
        for (int n = 1; n <= 9; ++n) {
            cells[at] = n;
            if (!SudokuRules.valid(cells, at) || !SudokuRules.solve(cells)) continue;
            return true;
        }
        cells[at] = 0;
        return false;
    }
}
