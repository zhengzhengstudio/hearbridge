// Generated from native Guandan.ets by scripts/sync_boardgame_clients.cjs
(function(root){const exports={};
"use strict";
/*
 * 掼蛋（Guandan）规则引擎
 *
 * 独立成文件而不是塞进 Index.ets：Index.ets 已经 8000+ 行，
 * 而掼蛋的规则逻辑（级牌 / 逢人配 / 板 / 炸弹分级）自成一体，可单测。
 *
 * 牌张用字符串表示，沿用斗地主已有的风格（'♠A' / '♥10' / '小王' / '大王'），
 * 两副牌即同名字符各出现两次。
 *
 * 规则依据（多方资料交叉核对）：
 *  - 牌数：两副牌 108 张，四人每人 27 张，2v2 对家配合
 *  - 牌点序：2 < 3 < 4 … < A < **级牌** < 小王 < 大王
 *    （级牌随局升级，不是固定最大；这是新手最容易错的一点）
 *  - 顺子：固定 5 张连续，A 可当最大(10JQKA)或最小(A2345)，不能跨头(JQKA2)
 *  - 木板（拖拉机）：固定 3 对连续，如 334455
 *  - 钢板：固定 2 组三张连续，如 333444
 *  - 三带二：只比三张的点数，不比带的对子
 *  - 炸弹：4 张及以上同点，**张数多的大于张数少的**
 *  - 牌力：四王 > 8炸 > 7炸 > 6炸 > 同花顺 > 5炸 > 4炸 > 其他牌型
 *  - 逢人配：**红桃级牌**（当级牌是几，红桃几就是逢人配），除大小王外可当任意牌
 *  - 同类牌型比较需类型相同且张数相同
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.guandanCandidatePlays = exports.guandanCanPlay = exports.guandanWithWilds = exports.guandanBeats = exports.guandanComboName = exports.analyzeGuandan = exports.guandanSortHand = exports.guandanShuffle = exports.guandanDeck = exports.guandanIsJoker = exports.guandanIsWild = exports.guandanSuit = exports.guandanRank = void 0;
// ===== 基础定义 =====
/** 自然点数序：2 最小 … A 最大。级牌会在运行时被临时抬高，不在此处体现。 */
const GD_ORDER = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
/** 各点数对应的比较权重（级牌会在此基础上动态插到 A 与小王之间） */
const GD_BASE = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13];
const GD_JOKER_LOW = 20; // 小王
const GD_JOKER_HIGH = 21; // 大王
/**
 * 单张牌的比较权重。
 * @param card 牌字符串
 * @param level 当前级牌点数（2=2 … A=14，即 GD_ORDER 下标+2）
 */
function guandanRank(card, level) {
    if (card === '大王')
        return GD_JOKER_HIGH;
    if (card === '小王')
        return GD_JOKER_LOW;
    const idx = GD_ORDER.indexOf(card.substring(1));
    if (idx < 0)
        return 0;
    // 级牌插到 A(13) 之上、小王(20) 之下
    const levelIdx = level - 2;
    if (idx === levelIdx)
        return 15;
    return GD_BASE[idx];
}
exports.guandanRank = guandanRank;
/** 牌的花色字符（'♠' '♥' '♣' '♦'），王返回空串 */
function guandanSuit(card) {
    return card.length > 1 ? card.charAt(0) : '';
}
exports.guandanSuit = guandanSuit;
/**
 * 是否「逢人配」：**红桃级牌**。
 * 例：打 2 时红桃 2；打 5 时红桃 5。
 */
function guandanIsWild(card, level) {
    const idx = GD_ORDER.indexOf(card.substring(1));
    return guandanSuit(card) === '♥' && idx === level - 2;
}
exports.guandanIsWild = guandanIsWild;
/** 是否王（大小王都不能当逢人配） */
function guandanIsJoker(card) {
    return card === '大王' || card === '小王';
}
exports.guandanIsJoker = guandanIsJoker;
/** 造两副牌共 108 张 */
function guandanDeck() {
    const suits = ['♠', '♥', '♣', '♦'];
    const deck = [];
    for (let copy = 0; copy < 2; copy++) {
        suits.forEach((suit) => {
            GD_ORDER.forEach((face) => deck.push(suit + face));
        });
        deck.push('小王');
        deck.push('大王');
    }
    return deck;
}
exports.guandanDeck = guandanDeck;
/** 洗牌（Fisher-Yates），返回新数组 */
function guandanShuffle(deck) {
    const result = deck.slice();
    for (let i = result.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const temp = result[i];
        result[i] = result[j];
        result[j] = temp;
    }
    return result;
}
exports.guandanShuffle = guandanShuffle;
function suitOrder(card) {
    const suits = ['♠', '♥', '♣', '♦'];
    const idx = suits.indexOf(guandanSuit(card));
    return idx < 0 ? 9 : idx;
}
/**
 * 手牌排序：按当前级牌下的实际大小降序，同大小按花色稳定排序。
 *
 * ⚠️ tie-break 必须用**数值权重**（花色序号），不能用 `localeCompare`：
 * 牌面字符串含 '10'，字典序会把 '10' 排到 '3' 前面，导致大张牌反而排在后面。
 */
function guandanSortHand(hand, level) {
    const weight = (card) => guandanRank(card, level) * 10 + suitOrder(card);
    return hand.slice().sort((a, b) => weight(b) - weight(a));
}
exports.guandanSortHand = guandanSortHand;
// ===== 牌型识别 =====
/**
 * 牌的自然点数（不含级牌抬升）：2=1 … A=13，小王=20、大王=21。
 *
 * ⚠️ 顺子/木板/钢板的**连续性判定必须用自然点数，不能用 guandanRank()**：
 * 级牌会被临时抬到 A 之上，用抬升后的值判连续会全部错乱
 *（例：打 5 时红桃 5 的 rank=15，于是 A2345 判不出连续，而 JQKA2 反倒被判成 A2345）。
 */
function naturalRank(card) {
    if (card === '大王')
        return GD_JOKER_HIGH;
    if (card === '小王')
        return GD_JOKER_LOW;
    const idx = GD_ORDER.indexOf(card.substring(1));
    return idx < 0 ? 0 : idx + 1;
}
/**
 * 牌型识别。level = 当前级牌点数（2..14，对应 2..A）。
 * 返回 null 表示不是合法牌型。
 *
 * 支持：
 *  single       单张
 *  pair         对子
 *  trio         三同张（三不带）
 *  full_house   三带二（只比三张点数）
 *  straight     顺子（固定 5 张，A 可当最大或最小）
 *  tractor      木板 / 拖拉机（固定 3 对连续）
 *  steel        钢板（固定 2 组三张连续）
 *  wood         同花顺（固定 5 张同花连续）
 *  bomb         炸弹（4~8 张同点，bombLevel = 张数）
 *  joker_storm  四王（2 大王 + 2 小王，最大牌型）
 */
function analyzeGuandan(cards, level) {
    const size = cards.length;
    if (size === 0)
        return null;
    // 比较用计数（级牌抬升后的权重，决定大小）
    const counter = new Map();
    // 连续性用计数（自然点数，决定牌型是否成立）
    const natural = new Map();
    cards.forEach((card) => {
        const rk = guandanRank(card, level);
        counter.set(rk, (counter.get(rk) || 0) + 1);
        const nr = naturalRank(card);
        natural.set(nr, (natural.get(nr) || 0) + 1);
    });
    // ---- 四王（最大）：2 大王 + 2 小王 ----
    if (size === 4 && cards.filter((c) => c === '大王').length === 2 &&
        cards.filter((c) => c === '小王').length === 2) {
        return { type: 'joker_storm', rank: 100, size: 4, bombLevel: 10 };
    }
    // ---- 炸弹：4~8 张同点 ----
    // ⚠️ 上限必须是 8：两副牌里同一个点数最多只有 8 张，
    // 超过 8 张的输入（脏数据/测试构造）要判为非法牌型，否则会被当成超大炸弹。
    if (size >= 4 && size <= 8 && counter.size === 1) {
        let bombRank = 0;
        counter.forEach((c, r) => {
            if (c === size)
                bombRank = r;
        });
        if (bombRank !== 0) {
            return { type: 'bomb', rank: bombRank, size: size, bombLevel: size };
        }
    }
    // ---- 同花顺（固定 5 张同花连续）----
    const suits = new Set(cards.map((card) => guandanSuit(card)));
    if (size === 5 && suits.size === 1 && maxCount(natural) === 1) {
        const seq = sortedKeys(natural);
        if (isConsecutive(seq) || isAceLow(seq)) {
            const tail = isAceLow(seq) ? 4 : seq[seq.length - 1];
            return { type: 'wood', rank: tail, size: 5, bombLevel: 0 };
        }
    }
    // ---- 钢板（固定 2 组三张连续，共 6 张）----
    if (size === 6 && maxCount(natural) === 3 && natural.size === 2) {
        const seq = sortedKeys(natural);
        if (isConsecutive(seq) || (seq[0] === 1 && seq[1] === 13)) {
            return { type: 'steel', rank: seq[1] === 13 ? 1 : seq[seq.length - 1], size: 6, bombLevel: 0 };
        }
    }
    // ---- 木板 / 拖拉机（固定 3 对连续，共 6 张）----
    if (size === 6 && maxCount(natural) === 2 && natural.size === 3) {
        const seq = sortedKeys(natural);
        if (isConsecutive(seq) || (seq[0] === 1 && seq[1] === 2 && seq[2] === 13)) {
            return { type: 'tractor', rank: seq[2] === 13 ? 2 : seq[seq.length - 1], size: 6, bombLevel: 0 };
        }
    }
    // ---- 顺子（固定 5 张连续，A 可当最大或最小）----
    if (size === 5 && maxCount(natural) === 1) {
        const seq = sortedKeys(natural);
        if (isConsecutive(seq)) {
            return { type: 'straight', rank: seq[seq.length - 1], size: 5, bombLevel: 0 };
        }
        // A2345：A 接到 2 的下面（自然点数 13 接 1），算最小顺子
        if (isAceLow(seq)) {
            return { type: 'straight', rank: 4, size: 5, bombLevel: 0 };
        }
    }
    // ---- 三带二（只比三张点数）----
    // 三带二必须为三张相同点数加一对。
    if (size === 5 && counter.size === 2 && Array.from(counter.values()).includes(2)) {
        let trioRank = 0;
        counter.forEach((c, r) => {
            if (c === 3)
                trioRank = r;
        });
        if (trioRank !== 0) {
            return { type: 'full_house', rank: trioRank, size: 5, bombLevel: 0 };
        }
    }
    // ---- 基础牌型 ----
    if (size === 1) {
        return { type: 'single', rank: guandanRank(cards[0], level), size: 1, bombLevel: 0 };
    }
    if (size === 2 && maxCount(counter) === 2) {
        const sorted = sortedKeys(counter);
        return { type: 'pair', rank: sorted[0], size: 2, bombLevel: 0 };
    }
    if (size === 3 && maxCount(counter) === 3) {
        const sorted = sortedKeys(counter);
        return { type: 'trio', rank: sorted[0], size: 3, bombLevel: 0 };
    }
    return null;
}
exports.analyzeGuandan = analyzeGuandan;
/** 把「自然点数」换成该局面下的实际比较权重 */
function guandanRankOf(naturalRankValue, level) {
    if (naturalRankValue >= GD_JOKER_LOW)
        return naturalRankValue;
    const face = GD_ORDER[naturalRankValue - 1];
    if (face === undefined)
        return naturalRankValue;
    return guandanRank('♠' + face, level);
}
function sortedKeys(counter) {
    const keys = [];
    counter.forEach((c, r) => {
        if (c > 0)
            keys.push(r);
    });
    return keys.sort((a, b) => a - b);
}
function maxCount(counter) {
    let m = 0;
    counter.forEach((c) => {
        if (c > m)
            m = c;
    });
    return m;
}
/**
 * 是否等差为 1 的连续序列（按**自然点数**判定）。
 * 王(20/21)不能出现在顺子/木板/钢板里。
 */
function isConsecutive(sorted) {
    if (sorted.length < 2)
        return false;
    if (sorted[sorted.length - 1] >= GD_JOKER_LOW)
        return false;
    for (let i = 1; i < sorted.length; i++) {
        if (sorted[i] !== sorted[i - 1] + 1)
            return false;
    }
    return true;
}
/**
 * 是否 A2345（自然点数 13,1,2,3,4 恰好连续，A 当 1 用）。
 * ⚠️ 必须严格限定为「恰好这 5 个点数且首尾是 13 和 1」，
 * 否则 JQKA2（11,12,13,13? 不含 2…）这类会被误判。
 */
function isAceLow(sorted) {
    return sorted.length === 5 &&
        sorted[0] === 1 &&
        sorted[1] === 2 &&
        sorted[2] === 3 &&
        sorted[3] === 4 &&
        sorted[4] === 13;
}
/** 牌型的中文名，供 UI 提示用 */
function guandanComboName(type) {
    if (type === 'single')
        return '单张';
    if (type === 'pair')
        return '对子';
    if (type === 'trio')
        return '三同张';
    if (type === 'full_house')
        return '三带二';
    if (type === 'straight')
        return '顺子';
    if (type === 'tractor')
        return '木板';
    if (type === 'steel')
        return '钢板';
    if (type === 'wood')
        return '同花顺';
    if (type === 'bomb')
        return '炸弹';
    if (type === 'joker_storm')
        return '四大天王';
    return type;
}
exports.guandanComboName = guandanComboName;
/**
 * combo 能否压过 last。
 *
 * 掼蛋牌力（一张总表，跨类型统一比较）：
 *   四大天王 > 8炸 > 7炸 > 6炸 > 同花顺 > 5炸 > 4炸 > 普通牌型
 *
 * ⚠️ 同花顺是个特殊档：它**只压 5 炸**（比 5 炸大、比 6 炸小），
 * 但**不能拿去压普通牌型** —— 想出同花顺只能主动出，或者用它压 5 炸。
 * 所以普通牌型「压不过同花顺」必须返回 false，不能只靠档位大小比较。
 */
function guandanBeats(combo, last) {
    // ⚠️ 必须用 == null 而非 === null：ArkTS 里 last 可能来自 @State 初始化的
    // undefined（自由出牌态），`undefined === null` 为 false 会一路穿到 isWood(last) 崩掉。
    if (last === undefined || last === null)
        return true;
    const isWood = (c) => c.type === 'wood';
    const isJokerStorm = (c) => c.type === 'joker_storm';
    const isBomb = (c) => c.bombLevel >= 4;
    // 普通牌型：非炸弹、非同花顺、非四王
    const isPlain = (c) => c.bombLevel === 0 && !isWood(c) && !isJokerStorm(c);
    // 同花顺按炸弹档位比较，可以压普通牌型。
    if (isPlain(combo) && isWood(last))
        return false;
    // 档位：越大越强。四王最高，同花顺夹在 6 炸(60) 与 5 炸(50) 之间。
    const tier = (c) => {
        if (isJokerStorm(c))
            return 100;
        if (c.bombLevel >= 6)
            return 60 + (c.bombLevel - 6); // 6炸=60 7炸=61 8炸=62
        if (isWood(c))
            return 55; // 同花顺
        if (c.bombLevel >= 4)
            return 40 + (c.bombLevel - 4); // 4炸=40 5炸=41
        return 10; // 普通牌型
    };
    const tc = tier(combo);
    const tl = tier(last);
    if (tc !== tl)
        return tc > tl;
    // 同档比较
    if (isPlain(combo) || isPlain(last)) {
        // 普通牌型之间：类型与张数都一致才能比点数
        if (combo.type !== last.type || combo.size !== last.size)
            return false;
    }
    return combo.rank > last.rank;
}
exports.guandanBeats = guandanBeats;
// ===== 逢人配 =====
/**
 * 尝试用「逢人配」（红桃级牌）把这手牌补成合法牌型。
 *
 * 做法：把逢人配从手牌里取出，枚举它顶替的点数（2..A），
 * 逐个尝试能否构成合法牌型；能则返回该牌型。
 *
 * @param cards 待检出的牌
 * @param level 当前级牌点数（2..14）
 * @returns 能凑出的牌型；不能则 null
 */
function guandanWithWilds(cards, level, last = null) {
    const wildIndices = [];
    cards.forEach((card, i) => { if (guandanIsWild(card, level))
        wildIndices.push(i); });
    if (wildIndices.length === 0)
        return analyzeGuandan(cards, level);
    if (wildIndices.length > 2)
        return null;
    const trial = cards.slice();
    const plain = cards.filter((card) => !guandanIsWild(card, level));
    const flushSuit = plain.length > 0 && plain.every((card) => guandanSuit(card) === guandanSuit(plain[0])) ? guandanSuit(plain[0]) : '♠';
    let best = null;
    const visit = (depth) => {
        if (depth === wildIndices.length) {
            const combo = analyzeGuandan(trial, level);
            if (combo !== null && (last === null || guandanBeats(combo, last)) &&
                (best === null || guandanBeats(combo, best)))
                best = combo;
            return;
        }
        // 非同花牌型只比较点数；同花顺必须沿用所有非百搭牌的花色。
        const suits = [flushSuit];
        suits.forEach((suit) => {
            GD_ORDER.forEach((face) => {
                trial[wildIndices[depth]] = suit + face;
                visit(depth + 1);
            });
        });
    };
    visit(0);
    return best;
}
exports.guandanWithWilds = guandanWithWilds;
/**
 * 判断这手牌是否可以打出（合法且能压过上家）。
 * @param cards 选中的牌
 * @param level 当前级牌
 * @param last 上家的牌型（自由出牌时传 null）
 * @param wildMode 是否允许逢人配（一般只在出牌时允许）
 */
function guandanCanPlay(cards, level, last, wildMode) {
    if (cards.length === 0)
        return false;
    const combo = wildMode ? guandanWithWilds(cards, level, last) : analyzeGuandan(cards, level);
    if (combo === null)
        return false;
    return guandanBeats(combo, last);
}
exports.guandanCanPlay = guandanCanPlay;
// ===== AI 选牌：枚举候选=====
/**
 * 从手牌里枚举所有「能压过 last」的出牌候选，供 AI 挑选。
 *
 * 枚举策略（按牌型分类构造，而不是全量子集搜索——2 副牌 27 张手牌做子集搜索会爆）：
 *   单张/对子/三张/三带二/炸弹：按 rank 分组直接取
 *   顺子/同花顺/木板/钢板：按自然点数找连续段
 *   四大天王：4张王
 *最后用 guandanBeats 过滤 + analyzeGuandan 兜底校验，保证每个候选都是真牌型。
 *
 * @param hand 手牌
 * @param level 当前级牌
 * @param last 上家牌型；null = 自由出牌
 * @return 候选牌数组数组，按「张数少 → 点数低」排序（AI 取第一个即最小合法应牌）
 */
function guandanCandidatePlays(hand, level, last) {
    const out = [];
    const seen = new Set();
    const push = (cards) => {
        if (cards.length === 0)
            return;
        const key = guandanSortHand(cards, level).join(',');
        if (seen.has(key))
            return;
        const combo = guandanWithWilds(cards, level, last);
        if (combo === null)
            return;
        if (!guandanBeats(combo, last))
            return;
        seen.add(key);
        out.push(cards);
    };
    // 按比较权重分组（级牌抬升后的 rank，同 rank 即同点数）
    const groups = new Map();
    hand.forEach((card) => {
        const r = guandanRank(card, level);
        const bucket = groups.get(r);
        if (bucket === undefined)
            groups.set(r, [card]);
        else
            bucket.push(card);
    });
    const ranks = [];
    groups.forEach((_cards, r) => ranks.push(r));
    ranks.sort((a, b) => a - b);
    // ---- 单张 / 对子 / 三张 / 炸弹（4~8 张） ----
    ranks.forEach((r) => {
        const g = groups.get(r);
        const upper = Math.min(8, g.length);
        for (let size = 1; size <= upper; size++) {
            push(g.slice(0, size));
        }
    });
    // ---- 三带二：三张 + 任意两张（点数可不同） ----
    ranks.forEach((r) => {
        const trio = groups.get(r).slice(0, 3);
        if (trio.length < 3)
            return;
        const kickers = [];
        hand.forEach((card) => {
            if (kickers.length < 2 && guandanRank(card, level) !== r)
                kickers.push(card);
        });
        if (kickers.length === 2)
            push(trio.concat(kickers));
    });
    // ---- 顺子 / 同花顺：自然点数连续 5 段，A 可当 1 或 14 ----
    // 26个起点太多，改为枚举所有「同点数组」长度 5 的窗口
    const windows = [];
    for (let start = 1; start + 4 <= 13; start++) {
        windows.push([start, start + 1, start + 2, start + 3, start + 4]);
    }
    windows.push([1, 2, 3, 4, 13]); // A2345（A 当 1）
    windows.forEach((win) => {
        const suits = ['♠', '♥', '♣', '♦'];
        // 杂花顺子
        const mixed = [];
        let ok = true;
        win.forEach((n) => {
            const c = pickByNatural(hand, n, level, '');
            if (c.length === 0)
                ok = false;
            else
                mixed.push(c[0]);
        });
        if (ok)
            push(mixed);
        // 同花顺（同花色各取一张）
        suits.forEach((suit) => {
            const flush = [];
            win.forEach((n) => {
                const c = pickByNatural(hand, n, level, suit);
                if (c.length > 0)
                    flush.push(c[0]);
            });
            if (flush.length === win.length)
                push(flush);
        });
    });
    // ---- 木板（3 对连续）/ 钢板（2 组三张连续）：点数窗口 × 每点取 2/3 张 ----
    const runEnumerate = (runLen, per) => {
        for (let start = 1; start + runLen - 1 <= 13; start++) {
            const seq = [];
            let ok = true;
            for (let k = 0; k < runLen; k++) {
                const c = pickByNatural(hand, start + k, level, '', per);
                if (c.length < per) {
                    ok = false;
                    break;
                }
                // ⚠️ 不能用 seq.push.apply(seq, ...)：ArkTS 禁止 Function.apply（arkts-no-func-apply-call）
                for (let j = 0; j < per; j++)
                    seq.push(c[j]);
            }
            if (ok)
                push(seq);
        }
        // A 当 1 的木板/钢板窗口（A 参与连续段）
        if (runLen === 2) {
            const c = pickByNatural(hand, 13, level, '', per).slice(0, per)
                .concat(pickByNatural(hand, 1, level, '', per).slice(0, per));
            if (c.length === per * 2)
                push(c);
        }
        else if (runLen === 3) {
            const c = pickByNatural(hand, 13, level, '', per).slice(0, per)
                .concat(pickByNatural(hand, 1, level, '', per).slice(0, per))
                .concat(pickByNatural(hand, 2, level, '', per).slice(0, per));
            if (c.length === per * 3)
                push(c);
        }
    };
    runEnumerate(3, 2); // 木板
    runEnumerate(2, 3); // 钢板
    // ---- 四大天王 ----
    const jokers = hand.filter((c) => guandanIsJoker(c));
    if (jokers.length === 4)
        push(jokers.slice(0, 4));
    // 排序：先按张数少（好走），同张数按比较权重低（浪费最小）
    out.sort((a, b) => {
        if (a.length !== b.length)
            return a.length - b.length;
        const ca = guandanWithWilds(a, level);
        const cb = guandanWithWilds(b, level);
        if (ca.rank !== cb.rank)
            return ca.rank - cb.rank;
        return 0;
    });
    return out;
}
exports.guandanCandidatePlays = guandanCandidatePlays;
/** 从手牌里取自然点数为 n 的牌，可指定花色；limit 缺省取 1 */
function pickByNatural(hand, n, level, suit, limit = 1) {
    const found = [];
    for (let i = 0; i < hand.length && found.length < (limit > 0 ? limit : 1); i++) {
        if (naturalRank(hand[i]) !== n)
            continue;
        if (suit.length > 0 && guandanSuit(hand[i]) !== suit)
            continue;
        found.push(hand[i]);
    }
    return found;
}

if(typeof module==="object"&&module.exports)module.exports=exports;root.ZZGuandan=exports;})(globalThis);
