/*
 * Decompiled with CFR 0.152.
 */
package cn.zhengzhengstudio.boardgames;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.Collections;
import java.util.Iterator;
import java.util.List;
import java.util.SortedMap;
import java.util.TreeMap;
import java.util.TreeSet;

public final class CardRules {
    public static int[] guandan(List<Integer> cards, int level) {
        if (cards.size() > 8 || cards.isEmpty()) {
            return null;
        }
        ArrayList<Integer> plain = new ArrayList<Integer>(cards);
        ArrayList<Integer> wild = new ArrayList<Integer>();
        for (int i = 0; i < plain.size(); ++i) {
            if (plain.get(i) != level * 4 + 1) continue;
            wild.add(i);
        }
        return CardRules.wildSearch(plain, wild, 0, level, null);
    }

    private static int[] wildSearch(ArrayList<Integer> cards, List<Integer> wild, int index, int level, int[] best) {
        if (index == wild.size()) {
            int[] candidate = CardRules.gdPlain(cards, level);
            return candidate != null && (best == null || CardRules.gdBeats(candidate, best)) ? candidate : best;
        }
        int at = wild.get(index);
        for (int c = 8; c < 60; ++c) {
            cards.set(at, c);
            best = CardRules.wildSearch(cards, wild, index + 1, level, best);
        }
        return best;
    }

    private static int strength(int rank, int level) {
        return rank >= 15 ? rank + 5 : (rank == level ? 15 : rank);
    }

    private static int[] gdPlain(List<Integer> cards, int level) {
        int each;
        TreeMap<Integer, Integer> c = new TreeMap<Integer, Integer>();
        for (int card : cards) {
            c.put(card / 4, c.getOrDefault(card / 4, 0) + 1);
        }
        int n = cards.size();
        if (n == 4 && c.getOrDefault(15, 0) == 2 && c.getOrDefault(16, 0) == 2) {
            return new int[]{99, 100, 4, 100};
        }
        if (c.size() == 1) {
            int rank = (Integer)c.firstKey();
            if (n <= 3) {
                return new int[]{n, CardRules.strength(rank, level), n, 0};
            }
            if (rank <= 14 && n <= 8) {
                return new int[]{90, CardRules.strength(rank, level), n, n * 2};
            }
        }
        if (n == 5 && c.size() == 2 && c.containsValue(3) && c.containsValue(2)) {
            Iterator rank = c.keySet().iterator();
            while (rank.hasNext()) {
                int k = (Integer)rank.next();
                if ((Integer)c.get(k) != 3) continue;
                return new int[]{4, CardRules.strength(k, level), 5, 0};
            }
        }
        each = n == 6 && c.size() == 2 ? 3 : 0;
        int n2 = n == 5 ? 1 : (n == 6 && c.size() == 3 ? 2 : each);
        if (each > 0 && (Integer)c.lastKey() <= 14 && c.values().stream().allMatch(v -> v == each)) {
            boolean seq;
            int tail = (Integer)c.lastKey();
            boolean bl = seq = tail - (Integer)c.firstKey() + 1 == c.size();
            if (each == 1 && c.keySet().equals(new TreeSet<Integer>(Arrays.asList(2, 3, 4, 5, 14)))) {
                seq = true;
                tail = 5;
            }
            if (seq) {
                boolean flush = each == 1;
                for (int card : cards) {
                    flush &= card % 4 == cards.get(0) % 4;
                }
                if (flush) {
                    return new int[]{91, tail, n, 11};
                }
                return new int[]{each == 1 ? 10 : (each == 2 ? 11 : 12), tail, n, 0};
            }
        }
        return null;
    }

    public static boolean gdBeats(int[] move, int[] old) {
        if (move == null) {
            return false;
        }
        if (old == null) {
            return true;
        }
        if (move[3] != old[3]) {
            return move[3] > old[3];
        }
        return move[0] == old[0] && move[2] == old[2] && move[1] > old[1];
    }

    public static List<List<Integer>> guandanCandidates(List<Integer> hand) {
        ArrayList<List<Integer>> out = new ArrayList<List<Integer>>();
        TreeMap<Integer, List<Integer>> groups = new TreeMap<Integer, List<Integer>>();
        for (int card : hand) {
            out.add(Arrays.asList(card));
            groups.computeIfAbsent(card / 4, k -> new ArrayList()).add(card);
        }
        for (List<Integer> g : groups.values()) {
            for (int n = 2; n <= g.size(); ++n) {
                out.add(new ArrayList(g.subList(0, n)));
            }
        }
        for (int a : groups.keySet()) {
            Iterator<Integer> n = groups.keySet().iterator();
            while (n.hasNext()) {
                int b = (Integer)n.next();
                if (a == b || groups.get(a).size() < 3 || groups.get(b).size() < 2) continue;
                ArrayList<Integer> m = new ArrayList<Integer>(groups.get(a).subList(0, 3));
                m.addAll(groups.get(b).subList(0, 2));
                out.add(m);
            }
        }
        for (int each = 1; each <= 3; ++each) {
            int length = each == 1 ? 5 : (each == 2 ? 3 : 2);
            int start = 1;
            while (start + length - 1 <= 14) {
                ArrayList<Integer> m = new ArrayList<Integer>();
                for (int rank = start; rank < start + length; ++rank) {
                    List<Integer> g = groups.get(rank == 1 ? 14 : rank);
                    if (g == null || g.size() < each) {
                        m.clear();
                        break;
                    }
                    m.addAll(g.subList(0, each));
                }
                if (!m.isEmpty()) {
                    out.add(m);
                }
                ++start;
            }
        }
        if (groups.getOrDefault(15, Collections.emptyList()).size() == 2 && groups.getOrDefault(16, Collections.emptyList()).size() == 2) {
            ArrayList<Integer> m = new ArrayList<Integer>(groups.get(15));
            m.addAll(groups.get(16));
            out.add(m);
        }
        return out;
    }

    public static int[] landlord(List<Integer> cards) {
        boolean consecutive;
        if (cards.isEmpty()) {
            return null;
        }
        TreeMap<Integer, Integer> counts = new TreeMap<Integer, Integer>();
        for (int c : cards) {
            counts.put(c, counts.getOrDefault(c, 0) + 1);
        }
        int n = cards.size();
        int max = 0;
        int rank = 0;
        Iterator iterator = counts.keySet().iterator();
        while (iterator.hasNext()) {
            int k = (Integer)iterator.next();
            if ((Integer)counts.get(k) <= max) continue;
            max = (Integer)counts.get(k);
            rank = k;
        }
        if (n == 2 && counts.containsKey(16) && counts.containsKey(17)) {
            return new int[]{99, 17, 2};
        }
        if (counts.size() == 1 && n <= 4) {
            return new int[]{n == 4 ? 90 : n, rank, n};
        }
        if (max == 3 && (n == 4 || n == 5 && counts.containsValue(2))) {
            return new int[]{n == 4 ? 4 : 5, rank, n};
        }
        if (max == 4 && (n == 6 || n == 8 && counts.values().stream().filter(v -> v == 2).count() == 2L)) {
            return new int[]{n == 6 ? 6 : 8, rank, n};
        }
        boolean bl = consecutive = (Integer)counts.lastKey() < 15 && (Integer)counts.lastKey() - (Integer)counts.firstKey() + 1 == counts.size();
        if (consecutive && counts.values().stream().allMatch(v -> v == 1) && n >= 5) {
            return new int[]{10, (Integer)counts.lastKey(), n};
        }
        if (consecutive && counts.values().stream().allMatch(v -> v == 2) && n >= 6) {
            return new int[]{11, (Integer)counts.lastKey(), n};
        }
        block2: for (int start = 3; start <= 13; ++start) {
            int len = 2;
            while (start + len - 1 <= 14) {
                TreeMap<Integer, Integer> rest = new TreeMap<Integer, Integer>((SortedMap<Integer, Integer>)counts);
                boolean ok = true;
                for (int k = start; k < start + len; ++k) {
                    int v2 = rest.getOrDefault(k, 0);
                    if (v2 < 3) {
                        ok = false;
                        break;
                    }
                    if (v2 == 3) {
                        rest.remove(k);
                        continue;
                    }
                    rest.put(k, v2 - 3);
                }
                if (!ok) continue block2;
                if (n == len * 3 && rest.isEmpty()) {
                    return new int[]{12, start + len - 1, n};
                }
                if (n == len * 4 && rest.values().stream().mapToInt(v -> v).sum() == len) {
                    return new int[]{13, start + len - 1, n};
                }
                if (n == len * 5 && rest.size() == len && rest.values().stream().allMatch(v -> v == 2)) {
                    return new int[]{14, start + len - 1, n};
                }
                ++len;
            }
        }
        return null;
    }

    public static boolean beats(int[] move, int[] previous) {
        if (move == null) {
            return false;
        }
        if (previous == null) {
            return true;
        }
        if (move[0] == 99) {
            return previous[0] != 99;
        }
        if (move[0] == 90 && previous[0] < 90) {
            return true;
        }
        return move[0] == previous[0] && move[2] == previous[2] && move[1] > previous[1];
    }

    public static boolean mahjongWin(List<Integer> hand) {
        if (hand.size() < 2 || hand.size() > 14 || hand.size() % 3 != 2) {
            return false;
        }
        int[] c = new int[34];
        for (int t : hand) {
            if (t < 0 || t >= 34) {
                return false;
            }
            int n = t;
            c[n] = c[n] + 1;
            if (c[t] <= 4) continue;
            return false;
        }
        int pairs = 0;
        for (int v : c) {
            if (v != 2) continue;
            ++pairs;
        }
        if (pairs == 7) {
            return true;
        }
        for (int i = 0; i < 34; ++i) {
            if (c[i] < 2) continue;
            int n = i;
            c[n] = c[n] - 2;
            boolean win = CardRules.melds(c);
            int n2 = i;
            c[n2] = c[n2] + 2;
            if (!win) continue;
            return true;
        }
        return false;
    }

    private static boolean melds(int[] c) {
        boolean ok;
        int i;
        for (i = 0; i < 34 && c[i] == 0; ++i) {
        }
        if (i == 34) {
            return true;
        }
        if (c[i] >= 3) {
            int n = i;
            c[n] = c[n] - 3;
            ok = CardRules.melds(c);
            int n2 = i;
            c[n2] = c[n2] + 3;
            if (ok) {
                return true;
            }
        }
        if (i < 27 && i % 9 <= 6 && c[i + 1] > 0 && c[i + 2] > 0) {
            int n = i;
            c[n] = c[n] - 1;
            int n3 = i + 1;
            c[n3] = c[n3] - 1;
            int n4 = i + 2;
            c[n4] = c[n4] - 1;
            ok = CardRules.melds(c);
            int n5 = i;
            c[n5] = c[n5] + 1;
            int n6 = i + 1;
            c[n6] = c[n6] + 1;
            int n7 = i + 2;
            c[n7] = c[n7] + 1;
            if (ok) {
                return true;
            }
        }
        return false;
    }
}
