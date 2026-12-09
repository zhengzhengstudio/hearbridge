/*
 * Decompiled with CFR 0.152.
 */
package cn.zhengzhengstudio.boardgames;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Typeface;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.GradientDrawable;
import android.media.ToneGenerator;
import android.os.Bundle;
import android.os.Handler;
import android.os.SystemClock;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.GridLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import cn.zhengzhengstudio.boardgames.AnimalRules;
import cn.zhengzhengstudio.boardgames.ChessRules;
import cn.zhengzhengstudio.boardgames.MineRules;
import cn.zhengzhengstudio.boardgames.SudokuRules;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.Iterator;
import java.util.List;
import java.util.Random;
import org.json.JSONArray;
import org.json.JSONObject;

public final class OfflineGamesActivity
extends Activity {
    String game;
    LinearLayout root;
    LinearLayout controls;
    GridLayout grid;
    TextView status;
    Game2048Board board2048;
    VictoryBurst victoryBurst;
    ChessRules chess = new ChessRules();
    int selected = -1;
    int size = 4;
    int score = 0;
    int direction = 1;
    AnimalRules animal = new AnimalRules();
    MineRules mine = new MineRules();
    boolean flagMode = false;
    final ArrayList<int[]> sudokuUndo = new ArrayList();
    int[] notes = new int[81];
    boolean noteMode = false;
    boolean beginner = false;
    final Runnable timer = new Runnable(){

        @Override
        public void run() {
            if ("minesweeper".equals(OfflineGamesActivity.this.game) && OfflineGamesActivity.this.mine.started && !OfflineGamesActivity.this.mine.ended) {
                ++OfflineGamesActivity.this.mine.seconds;
                OfflineGamesActivity.this.update();
            }
            OfflineGamesActivity.this.handler.postDelayed((Runnable)this, 1000L);
        }
    };
    int[] cells = new int[81];
    boolean[] fixed = new boolean[81];
    int first = -1;
    int second = -1;
    int matches = 0;
    boolean busy = false;
    boolean ended = false;
    boolean won2048 = false;
    int best2048 = 0;
    ToneGenerator sound;
    final String[] lastCellLabels = new String[81];
    boolean firstGridPaint = true;
    final Random random = new Random();
    final Handler handler = new Handler();
    final ArrayList<Integer> snake = new ArrayList();
    int food;

    public void onCreate(Bundle state) {
        super.onCreate(state);
        this.game = this.getIntent().getStringExtra("game");
        try {
            this.sound = new ToneGenerator(3, 34);
        }
        catch (Exception exception) {
            // empty catch block
        }
        this.best2048 = this.getPreferences(0).getInt("2048-best", 0);
        this.reset();
        this.restore();
        this.render();
    }

    void reset() {
        this.handler.removeCallbacksAndMessages(null);
        this.selected = -1;
        this.score = 0;
        this.second = -1;
        this.first = -1;
        this.matches = 0;
        this.busy = false;
        this.ended = false;
        this.won2048 = false;
        Arrays.fill(this.cells, 0);
        Arrays.fill(this.fixed, false);
        this.sudokuUndo.clear();
        Arrays.fill(this.notes, 0);
        if ("minesweeper".equals(this.game)) {
            this.size = 9;
            this.mine = new MineRules();
            this.flagMode = false;
        } else if ("animal-chess".equals(this.game)) {
            this.size = 9;
            this.animal = new AnimalRules();
        } else if ("world-chess".equals(this.game)) {
            this.size = 8;
            this.chess.reset();
        } else if ("sudoku".equals(this.game)) {
            this.size = 9;
            String puzzle = "530070000600195000098000060800060003400803001700020006060000280000419005000080079";
            ArrayList<Integer> digits = new ArrayList<Integer>();
            for (int n = 1; n <= 9; ++n) {
                digits.add(n);
            }
            Collections.shuffle(digits);
            boolean transpose = this.random.nextBoolean();
            for (int i = 0; i < 81; ++i) {
                int source = transpose ? i % 9 * 9 + i / 9 : i;
                int n = puzzle.charAt(source) - 48;
                this.cells[i] = n == 0 ? 0 : (Integer)digits.get(n - 1);
                this.fixed[i] = this.cells[i] != 0;
            }
            if (this.beginner) {
                int[] solved = (int[])this.cells.clone();
                SudokuRules.solve(solved);
                ArrayList<Integer> empty = new ArrayList<Integer>();
                for (int i = 0; i < 81; ++i) {
                    if (this.fixed[i]) continue;
                    empty.add(i);
                }
                Collections.shuffle(empty);
                for (int j = 0; j < 15; ++j) {
                    int i = (Integer)empty.get(j);
                    this.cells[i] = solved[i];
                    this.fixed[i] = true;
                }
            }
        } else if ("memory".equals(this.game)) {
            int i;
            this.size = 4;
            ArrayList<Integer> cards = new ArrayList<Integer>();
            for (i = 1; i <= 8; ++i) {
                cards.add(i);
                cards.add(i);
            }
            Collections.shuffle(cards, this.random);
            for (i = 0; i < 16; ++i) {
                this.cells[i] = (Integer)cards.get(i);
            }
        } else if ("snake".equals(this.game)) {
            this.size = 8;
            this.snake.clear();
            this.snake.add(27);
            this.snake.add(26);
            this.snake.add(25);
            this.direction = 1;
            this.newFood();
        } else {
            this.size = 4;
            this.spawn();
            this.spawn();
        }
        this.handler.postDelayed(this.timer, 1000L);
    }

    void button(LinearLayout parent, String title, Runnable action) {
        Button b = new Button((Context)this);
        b.setText((CharSequence)title);
        b.setAllCaps(false);
        b.setTextColor(Color.rgb((int)22, (int)58, (int)47));
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(Color.rgb((int)243, (int)248, (int)239));
        bg.setCornerRadius((float)this.dp(13.0f));
        bg.setStroke(this.dp(1.0f), Color.rgb((int)161, (int)190, (int)169));
        b.setBackground((Drawable)bg);
        b.setOnClickListener(v -> {
            v.performHapticFeedback(4);
            action.run();
        });
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(0, this.dp(48.0f), 1.0f);
        p.setMargins(this.dp(2.0f), this.dp(4.0f), this.dp(2.0f), this.dp(4.0f));
        parent.addView((View)b, (ViewGroup.LayoutParams)p);
    }

    int dp(float value) {
        return Math.round(value * this.getResources().getDisplayMetrics().density);
    }

    void cue(boolean win) {
        if (this.sound != null) {
            this.sound.startTone(win ? 25 : 24, win ? 190 : 70);
        }
        if (win && this.victoryBurst != null) {
            this.victoryBurst.start();
        }
        if (this.status != null) {
            this.status.animate().cancel();
            this.status.setScaleX(1.0f);
            this.status.setScaleY(1.0f);
            this.status.animate().scaleX(win ? 1.06f : 1.025f).scaleY(win ? 1.06f : 1.025f).setDuration(140L).withEndAction(() -> this.status.animate().scaleX(1.0f).scaleY(1.0f).setDuration(180L)).start();
        }
    }

    void pulseBoard() {
        if (this.board2048 == null) {
            return;
        }
        this.board2048.sparkleUntil = SystemClock.uptimeMillis() + 380L;
        this.board2048.animate().cancel();
        this.board2048.setScaleX(0.975f);
        this.board2048.setScaleY(0.975f);
        this.board2048.animate().scaleX(1.0f).scaleY(1.0f).setDuration(180L).start();
        this.board2048.invalidate();
    }

    void render() {
        Arrays.fill(this.lastCellLabels, null);
        this.firstGridPaint = true;
        this.root = new LinearLayout((Context)this);
        this.root.setOrientation(1);
        this.root.setPadding(this.dp(10.0f), this.dp(12.0f), this.dp(10.0f), this.dp(10.0f));
        this.root.setBackgroundColor(Color.rgb((int)234, (int)240, (int)232));
        this.status = new TextView((Context)this);
        this.status.setTextColor(Color.rgb((int)244, (int)247, (int)230));
        this.status.setGravity(17);
        this.status.setTextSize(16.0f);
        this.status.setPadding(this.dp(12.0f), this.dp(12.0f), this.dp(12.0f), this.dp(12.0f));
        GradientDrawable header = new GradientDrawable(GradientDrawable.Orientation.TL_BR, new int[]{Color.rgb((int)26, (int)69, (int)55), Color.rgb((int)51, (int)111, (int)77)});
        header.setCornerRadius((float)this.dp(17.0f));
        this.status.setBackground((Drawable)header);
        LinearLayout.LayoutParams headerParams = new LinearLayout.LayoutParams(-1, -2);
        headerParams.bottomMargin = this.dp(9.0f);
        this.root.addView((View)this.status, (ViewGroup.LayoutParams)headerParams);
        FrameLayout arena = new FrameLayout((Context)this);
        this.root.addView((View)arena, (ViewGroup.LayoutParams)new LinearLayout.LayoutParams(-1, 0, 1.0f));
        if ("2048".equals(this.game)) {
            this.grid = null;
            this.board2048 = new Game2048Board();
            arena.addView((View)this.board2048, (ViewGroup.LayoutParams)new FrameLayout.LayoutParams(-1, -1));
        } else {
            this.board2048 = null;
            this.grid = new GridLayout((Context)this);
            this.grid.setColumnCount(this.size);
            this.grid.setRowCount(this.size);
            this.grid.setPadding(this.dp(5.0f), this.dp(5.0f), this.dp(5.0f), this.dp(5.0f));
            GradientDrawable boardBg = new GradientDrawable();
            boardBg.setColor(Color.rgb((int)38, (int)74, (int)57));
            boardBg.setCornerRadius((float)this.dp(16.0f));
            this.grid.setBackground((Drawable)boardBg);
            arena.addView((View)this.grid, (ViewGroup.LayoutParams)new FrameLayout.LayoutParams(-1, -1));
            for (int i = 0; i < this.size * this.size; ++i) {
                int cell = i;
                Button b = new Button((Context)this);
                b.setPadding(0, 0, 0, 0);
                b.setMinWidth(0);
                b.setMinimumWidth(0);
                b.setTextSize(this.size == 9 ? 18.0f : 24.0f);
                b.setAllCaps(false);
                GradientDrawable cellBg = new GradientDrawable();
                cellBg.setColor(Color.rgb((int)237, (int)220, (int)182));
                cellBg.setCornerRadius((float)this.dp(this.size == 9 ? 5.0f : 12.0f));
                b.setBackground((Drawable)cellBg);
                GridLayout.LayoutParams p = new GridLayout.LayoutParams(GridLayout.spec((int)(i / this.size), (float)1.0f), GridLayout.spec((int)(i % this.size), (float)1.0f));
                p.width = 0;
                p.height = 0;
                p.setMargins("sudoku".equals(this.game) && i % 9 % 3 == 0 ? 4 : 1, "sudoku".equals(this.game) && i / 9 % 3 == 0 ? 4 : 1, 1, 1);
                this.grid.addView((View)b, (ViewGroup.LayoutParams)p);
                b.setOnClickListener(v -> this.tap(cell));
                if (!"minesweeper".equals(this.game)) continue;
                b.setOnLongClickListener(v -> {
                    this.mine.flag(cell);
                    this.update();
                    return true;
                });
            }
        }
        this.victoryBurst = new VictoryBurst();
        arena.addView((View)this.victoryBurst, (ViewGroup.LayoutParams)new FrameLayout.LayoutParams(-1, -1));
        this.controls = new LinearLayout((Context)this);
        this.root.addView((View)this.controls);
        if ("minesweeper".equals(this.game)) {
            this.button(this.controls, "\u5207\u6362\u7ffb\u683c / \u63d2\u65d7", () -> {
                this.flagMode = !this.flagMode;
                this.update();
            });
        }
        if ("sudoku".equals(this.game)) {
            this.button(this.controls, "\u8349\u7a3f\u5f00\u5173", () -> {
                this.noteMode = !this.noteMode;
                this.update();
            });
            this.button(this.controls, "\u521d\u7ea7/\u6807\u51c6\u65b0\u9898", () -> new AlertDialog.Builder((Context)this).setItems((CharSequence[])new String[]{"\u521d\u7ea7", "\u6807\u51c6"}, (d, n) -> {
                this.beginner = n == 0;
                this.reset();
                this.render();
            }).show());
            this.button(this.controls, "\u64a4\u9500", () -> {
                if (!this.sudokuUndo.isEmpty()) {
                    int[] move = this.sudokuUndo.remove(this.sudokuUndo.size() - 1);
                    this.cells[move[0]] = move[1];
                    if (move.length > 2) {
                        this.notes[move[0]] = move[2];
                    }
                    this.selected = move[0];
                    this.update();
                }
            });
            this.button(this.controls, "\u63d0\u793a", () -> {
                int[] solved = (int[])this.cells.clone();
                for (int i = 0; i < 81; ++i) {
                    if (this.fixed[i]) continue;
                    solved[i] = 0;
                }
                if (SudokuRules.solve(solved)) {
                    int at;
                    int n = at = this.selected >= 0 && !this.fixed[this.selected] ? this.selected : -1;
                    if (at < 0) {
                        for (int i = 0; i < 81; ++i) {
                            if (this.cells[i] != 0) continue;
                            at = i;
                            break;
                        }
                    }
                    if (at >= 0) {
                        this.sudokuUndo.add(new int[]{at, this.cells[at], this.notes[at]});
                        this.cells[at] = solved[at];
                        this.notes[at] = 0;
                        ++this.score;
                        this.selected = at;
                        this.update();
                    }
                }
            });
        }
        if ("world-chess".equals(this.game)) {
            this.button(this.controls, "\u7535\u8111\u8d70\u4e00\u6b65", () -> {
                List<int[]> m = this.chess.moves();
                if (!m.isEmpty()) {
                    int[] best = m.get(0);
                    int value = -999;
                    for (int[] move : m) {
                        int val = this.pieceValue(this.chess.board[move[1]]) * 10 + this.random.nextInt(5);
                        if (val <= value) continue;
                        value = val;
                        best = move;
                    }
                    this.chess.move(best[0], best[1], 'Q');
                    this.selected = -1;
                    this.update();
                }
            });
        }
        if ("2048".equals(this.game) || "snake".equals(this.game)) {
            this.button(this.controls, "\u2190", () -> this.step(3));
            this.button(this.controls, "\u2191", () -> this.step(0));
            this.button(this.controls, "\u2193", () -> this.step(2));
            this.button(this.controls, "\u2192", () -> this.step(1));
        }
        LinearLayout bottom = new LinearLayout((Context)this);
        this.root.addView((View)bottom);
        this.button(bottom, "\u91cd\u5f00", () -> {
            this.reset();
            this.render();
        });
        this.button(bottom, "\u8fd4\u56de\u5927\u5385", () -> this.finish());
        this.setContentView((View)this.root);
        this.update();
    }

    int pieceValue(char p) {
        int i = "pnbrqk".indexOf(Character.toLowerCase(p));
        return i < 0 ? 0 : (new int[]{1, 3, 3, 5, 9, 100})[i];
    }

    void tap(int i) {
        if (this.ended) {
            return;
        }
        if (this.grid != null && i < this.grid.getChildCount()) {
            this.grid.getChildAt(i).performHapticFeedback(4);
        }
        if ("minesweeper".equals(this.game)) {
            boolean before = this.mine.ended;
            boolean wasOpen = this.mine.revealed[i];
            if (this.flagMode) {
                this.mine.flag(i);
            } else {
                this.mine.reveal(i);
            }
            if (!before && this.mine.ended) {
                this.cue(this.mine.won);
            } else if (!wasOpen && this.mine.revealed[i]) {
                this.cue(false);
            }
        } else if ("animal-chess".equals(this.game)) {
            if (this.selected >= 0 && this.animal.move(this.selected, i)) {
                this.selected = -1;
                this.cue(this.animal.winner != 0);
            } else {
                this.selected = this.animal.board[i] * this.animal.turn > 0 ? i : -1;
            }
        } else if ("world-chess".equals(this.game)) {
            if (this.selected >= 0 && this.chess.legal(this.selected, i)) {
                int from = this.selected;
                this.selected = -1;
                if (Character.toLowerCase(this.chess.board[from]) == 'p' && (i / 8 == 0 || i / 8 == 7)) {
                    new AlertDialog.Builder((Context)this).setTitle((CharSequence)"\u5347\u53d8\u68cb\u5b50").setItems((CharSequence[])new String[]{"\u540e", "\u8f66", "\u8c61", "\u9a6c"}, (d, n) -> {
                        this.chess.move(from, i, "QRBN".charAt(n));
                        this.update();
                    }).show();
                    return;
                }
                this.chess.move(from, i, 'Q');
                this.cue(this.chess.moves().isEmpty());
            } else {
                this.selected = this.chess.board[i] != '.' && ChessRules.side(this.chess.board[i]) == this.chess.white ? i : -1;
            }
        } else {
            if ("sudoku".equals(this.game) && !this.fixed[i]) {
                this.selected = i;
                this.update();
                CharSequence[] options = new String[]{"\u6e05\u9664", "1", "2", "3", "4", "5", "6", "7", "8", "9"};
                new AlertDialog.Builder((Context)this).setTitle((CharSequence)("\u586b\u5199\u7b2c" + (i / 9 + 1) + "\u884c\u7b2c" + (i % 9 + 1) + "\u5217")).setItems(options, (d, n) -> {
                    if (this.noteMode) {
                        this.sudokuUndo.add(new int[]{i, this.cells[i], this.notes[i]});
                        if (n == 0) {
                            this.notes[i] = 0;
                        } else if (this.cells[i] == 0) {
                            int n2 = i;
                            this.notes[n2] = this.notes[n2] ^ 1 << n;
                        }
                    } else if (this.cells[i] != n) {
                        this.sudokuUndo.add(new int[]{i, this.cells[i], this.notes[i]});
                        this.cells[i] = n;
                        this.notes[i] = 0;
                    }
                    this.cue(this.sudokuValid(true));
                    this.update();
                }).show();
                return;
            }
            if ("memory".equals(this.game) && !this.busy && !this.fixed[i] && i != this.first) {
                if (this.first < 0) {
                    this.first = i;
                } else {
                    this.second = i;
                    ++this.score;
                    if (this.cells[this.first] == this.cells[this.second]) {
                        this.fixed[this.second] = true;
                        this.fixed[this.first] = true;
                        ++this.matches;
                        this.cue(this.matches == 8);
                        this.second = -1;
                        this.first = -1;
                    } else {
                        this.busy = true;
                        this.handler.postDelayed(() -> {
                            this.second = -1;
                            this.first = -1;
                            this.busy = false;
                            this.update();
                        }, 800L);
                    }
                }
            }
        }
        this.update();
    }

    void update() {
        String text = "minesweeper".equals(this.game) ? (this.mine.ended ? (this.mine.won ? "\u626b\u96f7\u6210\u529f" : "\u8e29\u96f7\u7ed3\u675f") : (this.flagMode ? "\u63d2\u65d7\u6a21\u5f0f" : "\u7ffb\u683c\u6a21\u5f0f")) + " \u00b7 \u5269\u4f59\u96f7 " + this.mine.remaining() + " \u00b7 " + this.mine.seconds + "\u79d2 \u00b7 \u957f\u6309\u63d2\u65d7" : ("animal-chess".equals(this.game) ? (this.animal.winner != 0 ? (this.animal.winner > 0 ? "\u7ea2\u65b9\u83b7\u80dc" : "\u84dd\u65b9\u83b7\u80dc") : (this.animal.turn > 0 ? "\u7ea2\u65b9" : "\u84dd\u65b9") + "\u884c\u68cb \u00b7 \u6597\u517d\u68cb\u53cc\u4eba\u540c\u5c4f") : ("world-chess".equals(this.game) ? this.chess.status() + " \u00b7 \u53cc\u4eba\u540c\u5c4f / \u7535\u8111\u8d70\u4e00\u6b65" : ("sudoku".equals(this.game) ? (this.sudokuValid(true) ? "\u6570\u72ec\u5b8c\u6210\uff01" : "\u6570\u72ec \u00b7 " + (this.beginner ? "\u521d\u7ea7" : "\u6807\u51c6") + " \u00b7 " + (this.noteMode ? "\u8349\u7a3f" : "\u586b\u6570") + " \u00b7 \u63d0\u793a " + this.score + " \u6b21 \u00b7 \u7ea2\u5b57\u51b2\u7a81") : ("memory".equals(this.game) ? (this.matches == 8 ? "\u5168\u90e8\u914d\u5bf9\uff01\u7528\u65f6 " + this.score + " \u6b21" : "\u8bb0\u5fc6\u7ffb\u724c \u00b7 \u5df2\u914d\u5bf9 " + this.matches + "/8 \u00b7 \u5c1d\u8bd5 " + this.score) : ("snake".equals(this.game) ? (this.ended ? "\u6e38\u620f\u7ed3\u675f" : "\u8d2a\u5403\u86c7 \u00b7 \u6309\u65b9\u5411\u79fb\u52a8\u4e00\u6b65") + " \u00b7 \u5f97\u5206 " + this.score : "2048  \u00b7  \u672c\u5c40 " + this.score + "  \u00b7  \u6700\u4f73 " + this.best2048 + (this.won2048 ? "  \u00b7  \u8fbe\u62102048\uff01" : (this.ended ? "  \u00b7  \u65e0\u53ef\u7528\u79fb\u52a8" : "  \u00b7  \u6ed1\u52a8\u5408\u6210\u76f8\u540c\u6570\u5b57")))))));
        this.status.setText((CharSequence)text);
        if ("2048".equals(this.game)) {
            if (this.board2048 != null) {
                this.board2048.invalidate();
            }
            return;
        }
        for (int i = 0; i < this.size * this.size; ++i) {
            Button b = (Button)this.grid.getChildAt(i);
            String label = "";
            int bg = (i / this.size + i % this.size) % 2 == 0 ? Color.rgb((int)237, (int)220, (int)182) : Color.rgb((int)152, (int)183, (int)147);
            int fg = -16777216;
            if ("minesweeper".equals(this.game)) {
                label = this.mine.flags[i] ? "\u2691" : (this.mine.revealed[i] ? (this.mine.mines[i] ? "\u25cf" : (this.mine.counts[i] == 0 ? "" : String.valueOf(this.mine.counts[i]))) : "");
                int n = bg = this.mine.revealed[i] ? Color.rgb((int)231, (int)234, (int)227) : Color.rgb((int)139, (int)164, (int)145);
                if (this.mine.flags[i]) {
                    fg = -65536;
                }
            } else if ("animal-chess".equals(this.game)) {
                int p = this.animal.board[i];
                if (p != 0) {
                    label = (new String[]{"\u9f20", "\u732b", "\u72d7", "\u72fc", "\u8c79", "\u864e", "\u72ee", "\u8c61"})[Math.abs(p) - 1];
                    fg = p > 0 ? -65536 : -16776961;
                } else {
                    String string = i == 3 || i == 75 ? "\u517d\u7a74" : (label = i == 2 || i == 4 || i == 12 || i == 74 || i == 76 || i == 66 ? "\u9677\u9631" : "");
                }
                if (AnimalRules.water(i)) {
                    bg = -16711681;
                }
                if (i == this.selected) {
                    bg = -256;
                } else if (this.selected >= 0 && this.animal.legal(this.selected, i)) {
                    bg = -16711936;
                }
                if (i % 9 > 6) {
                    label = "";
                    bg = 0;
                    b.setEnabled(false);
                }
            } else if ("world-chess".equals(this.game)) {
                char c = this.chess.board[i];
                String symbols = "\u2659\u2658\u2657\u2656\u2655\u2654\u265f\u265e\u265d\u265c\u265b\u265a";
                int k = "PNBRQKpnbrqk".indexOf(c);
                if (k >= 0) {
                    label = symbols.substring(k, k + 1);
                }
                if (i == this.selected) {
                    bg = -256;
                } else if (this.selected >= 0 && this.chess.legal(this.selected, i)) {
                    bg = Color.rgb((int)119, (int)205, (int)197);
                }
            } else if ("memory".equals(this.game)) {
                String string = label = this.fixed[i] || i == this.first || i == this.second ? String.valueOf(this.cells[i]) : "?";
                if (this.fixed[i]) {
                    bg = Color.rgb((int)123, (int)206, (int)146);
                }
            } else if ("snake".equals(this.game)) {
                label = i == this.food ? "\u25cf" : (this.snake.contains(i) ? "\u25a0" : "");
            } else {
                String string = label = this.cells[i] == 0 ? "" : String.valueOf(this.cells[i]);
                if ("sudoku".equals(this.game)) {
                    int n = this.fixed[i] ? -16777216 : (fg = this.validCell(i) ? -16776961 : -65536);
                    if (this.selected >= 0 && (i / 9 == this.selected / 9 || i % 9 == this.selected % 9 || i / 27 == this.selected / 27 && i % 9 / 3 == this.selected % 9 / 3)) {
                        bg = Color.rgb((int)191, (int)216, (int)203);
                    }
                    if (this.selected >= 0 && this.cells[this.selected] > 0 && this.cells[i] == this.cells[this.selected]) {
                        bg = Color.rgb((int)137, (int)205, (int)197);
                    }
                    if (i == this.selected) {
                        bg = -256;
                    }
                    if (this.cells[i] == 0 && this.notes[i] != 0) {
                        StringBuilder draft = new StringBuilder();
                        for (int n2 = 1; n2 <= 9; ++n2) {
                            if ((this.notes[i] & 1 << n2) == 0) continue;
                            draft.append(n2);
                        }
                        label = draft.toString();
                        b.setTextSize(10.0f);
                    } else {
                        b.setTextSize(18.0f);
                    }
                } else {
                    int n = bg = this.cells[i] == 0 ? -3355444 : Color.rgb((int)250, (int)Math.max(100, 230 - this.cells[i] % 150), (int)140);
                }
            }
            if (!this.firstGridPaint && label.length() > 0 && !label.equals(this.lastCellLabels[i])) {
                b.animate().cancel();
                b.setScaleX(0.82f);
                b.setScaleY(0.82f);
                b.animate().scaleX(1.0f).scaleY(1.0f).setDuration(180L).start();
            }
            this.lastCellLabels[i] = label;
            b.setText((CharSequence)label);
            b.setTextColor(fg);
            ((GradientDrawable)b.getBackground()).setColor(bg);
        }
        this.firstGridPaint = false;
    }

    boolean validCell(int i) {
        if (this.cells[i] == 0) {
            return true;
        }
        for (int j = 0; j < 81; ++j) {
            if (i == j || this.cells[i] != this.cells[j] || i / 9 != j / 9 && i % 9 != j % 9 && (i / 27 != j / 27 || i % 9 / 3 != j % 9 / 3)) continue;
            return false;
        }
        return true;
    }

    boolean sudokuValid(boolean full) {
        for (int i = 0; i < 81; ++i) {
            if ((!full || this.cells[i] != 0) && this.validCell(i)) continue;
            return false;
        }
        return true;
    }

    void newFood() {
        if (this.snake.size() == 64) {
            this.ended = true;
            return;
        }
        do {
            this.food = this.random.nextInt(64);
        } while (this.snake.contains(this.food));
    }

    void step(int d) {
        if (this.ended) {
            return;
        }
        if ("snake".equals(this.game)) {
            boolean eat;
            if ((d + 2) % 4 == this.direction) {
                return;
            }
            this.direction = d;
            int h = this.snake.get(0);
            int r = h / 8 + (d == 0 ? -1 : (d == 2 ? 1 : 0));
            int c = h % 8 + (d == 3 ? -1 : (d == 1 ? 1 : 0));
            int n = r * 8 + c;
            boolean bl = eat = n == this.food;
            if (r < 0 || r > 7 || c < 0 || c > 7 || this.snake.contains(n) && (eat || n != this.snake.get(this.snake.size() - 1))) {
                this.ended = true;
            } else {
                this.snake.add(0, n);
                if (eat) {
                    ++this.score;
                    this.newFood();
                    this.cue(false);
                } else {
                    this.snake.remove(this.snake.size() - 1);
                }
            }
        } else {
            int before = this.score;
            boolean changed = false;
            for (int line = 0; line < 4; ++line) {
                int j;
                int[] idx = new int[4];
                int[] values = new int[4];
                int count = 0;
                for (int j2 = 0; j2 < 4; ++j2) {
                    int n = d == 3 ? line * 4 + j2 : (d == 1 ? line * 4 + 3 - j2 : (idx[j2] = d == 0 ? j2 * 4 + line : (3 - j2) * 4 + line));
                    if (this.cells[idx[j2]] == 0) continue;
                    values[count++] = this.cells[idx[j2]];
                }
                int[] result = new int[4];
                int pos = 0;
                for (j = 0; j < count; ++j) {
                    int value = values[j];
                    if (j + 1 < count && value == values[j + 1]) {
                        this.score += (value *= 2);
                        ++j;
                    }
                    result[pos++] = value;
                }
                for (j = 0; j < 4; ++j) {
                    changed |= this.cells[idx[j]] != result[j];
                    this.cells[idx[j]] = result[j];
                }
            }
            if (changed) {
                this.spawn();
            }
            this.ended = true;
            for (int i = 0; i < 16; ++i) {
                if (this.cells[i] != 0 && (i % 4 >= 3 || this.cells[i] != this.cells[i + 1]) && (i >= 12 || this.cells[i] != this.cells[i + 4])) continue;
                this.ended = false;
            }
            if (this.score > this.best2048) {
                this.best2048 = this.score;
                this.getPreferences(0).edit().putInt("2048-best", this.score).apply();
            }
            if (this.score > before) {
                this.cue(false);
                this.pulseBoard();
            }
            if (!this.won2048) {
                for (int value : this.cells) {
                    if (value < 2048) continue;
                    this.won2048 = true;
                    this.cue(true);
                    this.pulseBoard();
                    break;
                }
            }
            if (this.ended) {
                this.cue(true);
            }
        }
        this.update();
    }

    void spawn() {
        ArrayList<Integer> empty = new ArrayList<Integer>();
        for (int i = 0; i < 16; ++i) {
            if (this.cells[i] != 0) continue;
            empty.add(i);
        }
        if (!empty.isEmpty()) {
            this.cells[((Integer)empty.get((int)this.random.nextInt((int)empty.size()))).intValue()] = this.random.nextInt(10) == 0 ? 4 : 2;
        }
    }

    protected void onPause() {
        super.onPause();
        try {
            JSONObject s = new JSONObject();
            s.put("cells", (Object)new JSONArray((Object)this.cells));
            JSONArray f = new JSONArray();
            for (boolean b : this.fixed) {
                f.put(b);
            }
            s.put("fixed", (Object)f);
            s.put("chess", (Object)new String(this.chess.board));
            s.put("white", this.chess.white);
            s.put("rights", this.chess.rights);
            s.put("ep", this.chess.enPassant);
            s.put("half", this.chess.halfMoves);
            s.put("score", this.score);
            s.put("matches", this.matches);
            s.put("snake", (Object)new JSONArray(this.snake));
            s.put("food", this.food);
            s.put("dir", this.direction);
            s.put("ended", this.ended);
            s.put("won2048", this.won2048);
            this.getPreferences(0).edit().putString(this.game, s.toString()).apply();
        }
        catch (Exception exception) {
            // empty catch block
        }
    }

    void restore() {
        try {
            JSONObject s = new JSONObject(this.getPreferences(0).getString(this.game, ""));
            JSONArray a = s.getJSONArray("cells");
            JSONArray f = s.getJSONArray("fixed");
            for (int i = 0; i < 81; ++i) {
                this.cells[i] = a.getInt(i);
                this.fixed[i] = f.getBoolean(i);
            }
            String b = s.getString("chess");
            if (b.length() == 64) {
                this.chess.board = b.toCharArray();
            }
            this.chess.white = s.getBoolean("white");
            this.chess.rights = s.getInt("rights");
            this.chess.enPassant = s.getInt("ep");
            this.chess.halfMoves = s.getInt("half");
            this.score = s.getInt("score");
            this.matches = s.getInt("matches");
            this.snake.clear();
            a = s.getJSONArray("snake");
            for (int i = 0; i < a.length(); ++i) {
                this.snake.add(a.getInt(i));
            }
            this.food = s.getInt("food");
            this.direction = s.getInt("dir");
            this.ended = s.getBoolean("ended");
            this.won2048 = s.optBoolean("won2048", false);
        }
        catch (Exception exception) {
            // empty catch block
        }
    }

    protected void onDestroy() {
        this.handler.removeCallbacksAndMessages(null);
        if (this.sound != null) {
            this.sound.release();
        }
        super.onDestroy();
    }

    JSONArray bools(boolean[] values) {
        JSONArray a = new JSONArray();
        for (boolean b : values) {
            a.put(b);
        }
        return a;
    }

    void readBools(JSONArray a, boolean[] into) throws Exception {
        for (int i = 0; i < into.length; ++i) {
            into[i] = a.getBoolean(i);
        }
    }

    protected void onStop() {
        super.onStop();
        try {
            JSONObject extra = new JSONObject();
            if ("minesweeper".equals(this.game)) {
                extra.put("mines", (Object)this.bools(this.mine.mines));
                extra.put("revealed", (Object)this.bools(this.mine.revealed));
                extra.put("flags", (Object)this.bools(this.mine.flags));
                extra.put("counts", (Object)new JSONArray((Object)this.mine.counts));
                extra.put("started", this.mine.started);
                extra.put("ended", this.mine.ended);
                extra.put("won", this.mine.won);
                extra.put("seconds", this.mine.seconds);
                extra.put("flagMode", this.flagMode);
            }
            if ("sudoku".equals(this.game)) {
                extra.put("notes", (Object)new JSONArray((Object)this.notes));
                JSONArray undo = new JSONArray();
                for (int[] move : this.sudokuUndo) {
                    undo.put((Object)new JSONArray((Object)move));
                }
                extra.put("undo", (Object)undo);
                extra.put("beginner", this.beginner);
                extra.put("selected", this.selected);
            }
            if ("world-chess".equals(this.game)) {
                extra.put("repetitions", (Object)new JSONObject(this.chess.repetitions));
            }
            this.getPreferences(0).edit().putString(this.game + "-extra", extra.toString()).apply();
        }
        catch (Exception extra) {
            // empty catch block
        }
        this.handler.removeCallbacks(this.timer);
        if ("animal-chess".equals(this.game)) {
            try {
                JSONObject s = new JSONObject();
                s.put("board", (Object)new JSONArray((Object)this.animal.board));
                s.put("turn", this.animal.turn);
                s.put("winner", this.animal.winner);
                this.getPreferences(0).edit().putString("animal-resume", s.toString()).apply();
            }
            catch (Exception exception) {
                // empty catch block
            }
        }
    }

    protected void onStart() {
        int i;
        super.onStart();
        try {
            int i2;
            JSONObject extra = new JSONObject(this.getPreferences(0).getString(this.game + "-extra", ""));
            if ("minesweeper".equals(this.game)) {
                this.readBools(extra.getJSONArray("mines"), this.mine.mines);
                this.readBools(extra.getJSONArray("revealed"), this.mine.revealed);
                this.readBools(extra.getJSONArray("flags"), this.mine.flags);
                for (i2 = 0; i2 < 81; ++i2) {
                    this.mine.counts[i2] = extra.getJSONArray("counts").getInt(i2);
                }
                this.mine.started = extra.getBoolean("started");
                this.mine.ended = extra.getBoolean("ended");
                this.mine.won = extra.getBoolean("won");
                this.mine.seconds = extra.getLong("seconds");
                this.flagMode = extra.getBoolean("flagMode");
            }
            if ("sudoku".equals(this.game)) {
                for (i2 = 0; i2 < 81; ++i2) {
                    this.notes[i2] = extra.getJSONArray("notes").getInt(i2);
                }
                this.sudokuUndo.clear();
                JSONArray undo = extra.getJSONArray("undo");
                for (i = 0; i < undo.length(); ++i) {
                    JSONArray m = undo.getJSONArray(i);
                    this.sudokuUndo.add(new int[]{m.getInt(0), m.getInt(1), m.optInt(2, 0)});
                }
                this.beginner = extra.getBoolean("beginner");
                this.selected = extra.getInt("selected");
            }
            if ("world-chess".equals(this.game) && extra.has("repetitions")) {
                JSONObject counts = extra.getJSONObject("repetitions");
                this.chess.repetitions.clear();
                Iterator keys = counts.keys();
                while (keys.hasNext()) {
                    String key = (String)keys.next();
                    this.chess.repetitions.put(key, counts.getInt(key));
                }
            }
            this.update();
        }
        catch (Exception extra) {
            // empty catch block
        }
        this.handler.removeCallbacks(this.timer);
        this.handler.postDelayed(this.timer, 1000L);
        if ("animal-chess".equals(this.game)) {
            try {
                JSONObject s = new JSONObject(this.getPreferences(0).getString("animal-resume", ""));
                JSONArray a = s.getJSONArray("board");
                for (i = 0; i < 81; ++i) {
                    this.animal.board[i] = a.getInt(i);
                }
                this.animal.turn = s.getInt("turn");
                this.animal.winner = s.getInt("winner");
                this.update();
            }
            catch (Exception exception) {
                // empty catch block
            }
        }
    }

    final class VictoryBurst
    extends View {
        final Paint paint;
        final float[] x;
        final float[] y;
        final float[] speed;
        long started;

        VictoryBurst() {
            super((Context)OfflineGamesActivity.this);
            this.paint = new Paint(1);
            this.x = new float[28];
            this.y = new float[28];
            this.speed = new float[28];
            this.setClickable(false);
            this.setImportantForAccessibility(2);
        }

        void start() {
            this.started = SystemClock.uptimeMillis();
            for (int i = 0; i < this.x.length; ++i) {
                this.x[i] = OfflineGamesActivity.this.random.nextFloat();
                this.y[i] = OfflineGamesActivity.this.random.nextFloat() * 0.55f;
                this.speed[i] = 0.45f + OfflineGamesActivity.this.random.nextFloat() * 0.5f;
            }
            this.invalidate();
        }

        protected void onDraw(Canvas canvas) {
            if (this.started == 0L) {
                return;
            }
            float progress = (float)(SystemClock.uptimeMillis() - this.started) / 900.0f;
            if (progress >= 1.0f) {
                this.started = 0L;
                return;
            }
            int[] palette = new int[]{-10628, -7741512, -877689, -4728331};
            for (int i = 0; i < this.x.length; ++i) {
                this.paint.setColor(palette[i % palette.length]);
                this.paint.setAlpha((int)(220.0f * (1.0f - progress)));
                float px = this.x[i] * (float)this.getWidth();
                float py = (this.y[i] + progress * this.speed[i]) * (float)this.getHeight();
                canvas.save();
                canvas.rotate(progress * 330.0f + (float)(i * 17), px, py);
                canvas.drawRoundRect(px - (float)OfflineGamesActivity.this.dp(3.0f), py - (float)OfflineGamesActivity.this.dp(6.0f), px + (float)OfflineGamesActivity.this.dp(3.0f), py + (float)OfflineGamesActivity.this.dp(6.0f), (float)OfflineGamesActivity.this.dp(2.0f), (float)OfflineGamesActivity.this.dp(2.0f), this.paint);
                canvas.restore();
            }
            this.postInvalidateDelayed(16L);
        }

        public boolean onTouchEvent(MotionEvent event) {
            return false;
        }
    }

    final class Game2048Board
    extends View {
        final Paint paint;
        float downX;
        float downY;
        long sparkleUntil;

        Game2048Board() {
            super((Context)OfflineGamesActivity.this);
            this.paint = new Paint(1);
            this.setFocusable(true);
            this.setContentDescription("2048\u68cb\u76d8\uff0c\u5411\u56db\u4e2a\u65b9\u5411\u6ed1\u52a8\u5408\u6210\u6570\u5b57");
        }

        int tileColor(int value) {
            if (value == 0) {
                return Color.rgb((int)54, (int)86, (int)73);
            }
            if (value == 2) {
                return Color.rgb((int)239, (int)232, (int)201);
            }
            if (value == 4) {
                return Color.rgb((int)237, (int)216, (int)165);
            }
            if (value == 8) {
                return Color.rgb((int)238, (int)176, (int)109);
            }
            if (value == 16) {
                return Color.rgb((int)234, (int)145, (int)95);
            }
            if (value == 32) {
                return Color.rgb((int)227, (int)110, (int)89);
            }
            if (value == 64) {
                return Color.rgb((int)214, (int)88, (int)84);
            }
            if (value <= 256) {
                return Color.rgb((int)227, (int)192, (int)84);
            }
            if (value <= 1024) {
                return Color.rgb((int)209, (int)170, (int)64);
            }
            return Color.rgb((int)119, (int)205, (int)164);
        }

        protected void onDraw(Canvas canvas) {
            long remain;
            super.onDraw(canvas);
            float w = this.getWidth();
            float h = this.getHeight();
            float board = Math.min(w - (float)OfflineGamesActivity.this.dp(24.0f), h - (float)OfflineGamesActivity.this.dp(55.0f));
            if (board <= 0.0f) {
                return;
            }
            float left = (w - board) / 2.0f;
            float top = (h - board) / 2.0f;
            float corner = OfflineGamesActivity.this.dp(20.0f);
            this.paint.setColor(Color.rgb((int)28, (int)61, (int)51));
            canvas.drawRoundRect(left, top, left + board, top + board, corner, corner, this.paint);
            float gap = OfflineGamesActivity.this.dp(8.0f);
            float tile = (board - gap * 5.0f) / 4.0f;
            for (int i = 0; i < 16; ++i) {
                int row = i / 4;
                int col = i % 4;
                int value = OfflineGamesActivity.this.cells[i];
                float x = left + gap + (float)col * (tile + gap);
                float y = top + gap + (float)row * (tile + gap);
                this.paint.setColor(this.tileColor(value));
                canvas.drawRoundRect(x, y, x + tile, y + tile, (float)OfflineGamesActivity.this.dp(13.0f), (float)OfflineGamesActivity.this.dp(13.0f), this.paint);
                if (value <= 0) continue;
                this.paint.setColor(value <= 4 ? Color.rgb((int)47, (int)70, (int)55) : -1);
                this.paint.setTypeface(Typeface.create((String)"sans-serif-black", (int)1));
                this.paint.setTextSize(tile * (value >= 1024 ? 0.31f : (value >= 128 ? 0.38f : 0.49f)));
                this.paint.setTextAlign(Paint.Align.CENTER);
                Paint.FontMetrics fm = this.paint.getFontMetrics();
                canvas.drawText(String.valueOf(value), x + tile / 2.0f, y + tile / 2.0f - (fm.ascent + fm.descent) / 2.0f, this.paint);
            }
            if (OfflineGamesActivity.this.ended) {
                this.paint.setColor(Color.argb((int)193, (int)18, (int)48, (int)38));
                canvas.drawRoundRect(left, top, left + board, top + board, corner, corner, this.paint);
                this.paint.setColor(Color.rgb((int)250, (int)240, (int)194));
                this.paint.setTextAlign(Paint.Align.CENTER);
                this.paint.setTypeface(Typeface.create((String)"sans-serif-black", (int)1));
                this.paint.setTextSize((float)OfflineGamesActivity.this.dp(29.0f));
                canvas.drawText("\u672c\u5c40\u7ed3\u675f", w / 2.0f, top + board / 2.0f, this.paint);
                this.paint.setTextSize((float)OfflineGamesActivity.this.dp(14.0f));
                canvas.drawText("\u91cd\u5f00\u4e00\u5c40\uff0c\u6311\u6218\u66f4\u9ad8\u5206", w / 2.0f, top + board / 2.0f + (float)OfflineGamesActivity.this.dp(26.0f), this.paint);
            }
            if ((remain = this.sparkleUntil - SystemClock.uptimeMillis()) > 0L) {
                float progress = 1.0f - (float)remain / 380.0f;
                this.paint.setColor(Color.argb((int)((int)(200.0f * (1.0f - progress))), (int)255, (int)230, (int)140));
                for (int i = 0; i < 12; ++i) {
                    double angle = (double)i * Math.PI / 6.0;
                    float radius = board * (0.14f + 0.28f * progress);
                    float cx = w / 2.0f + (float)Math.cos(angle) * radius;
                    float cy = top + board / 2.0f + (float)Math.sin(angle) * radius;
                    canvas.drawCircle(cx, cy, (float)OfflineGamesActivity.this.dp(2.5f) * (1.0f - progress * 0.6f), this.paint);
                }
                this.postInvalidateDelayed(16L);
            }
        }

        public boolean onTouchEvent(MotionEvent event) {
            if (event.getAction() == 0) {
                this.downX = event.getX();
                this.downY = event.getY();
                return true;
            }
            if (event.getAction() == 1) {
                float dx = event.getX() - this.downX;
                float dy = event.getY() - this.downY;
                if (Math.max(Math.abs(dx), Math.abs(dy)) > (float)OfflineGamesActivity.this.dp(28.0f)) {
                    OfflineGamesActivity.this.step(Math.abs(dx) > Math.abs(dy) ? (dx > 0.0f ? 1 : 3) : (dy > 0.0f ? 2 : 0));
                    this.performHapticFeedback(4);
                }
                this.performClick();
                return true;
            }
            return true;
        }

        public boolean performClick() {
            super.performClick();
            return true;
        }
    }
}
