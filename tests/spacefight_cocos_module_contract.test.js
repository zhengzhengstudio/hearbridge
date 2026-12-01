'use strict';

/**
 * SpaceFight Cocos 跨模块 API 契约测试。
 *
 * 背景：`npm run test:simulation` 只编译 `assets/scripts/core/`，
 * `game/` `input/` `platform/` 完全没有类型验证。历史上因此出现过
 * 「CombatBootstrap 调用 ShipPresenter 上不存在的方法」这类错误——
 * 编译能过（core 不引用 game）、单测也全绿，但运行时每帧抛 TypeError，
 * 表现为用户永远卡在「正在初始化」。
 *
 * 这里不依赖 tsc（沙箱里跑一次要4 分钟），而是用源码契约做快速拦截：
 * 凡是 `this.<helper>(` 形式的模块级函数调用、跨类方法引用，都必须真实存在。
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const scriptsRoot = path.resolve(__dirname, '..', 'SpaceFight-Cocos', 'assets', 'scripts');

function readSource(relativePath) {
  return fs.readFileSync(path.join(scriptsRoot, relativePath), 'utf8');
}

/** 收集一个类里真实声明的成员名（public/private 方法、getter、字段）。 */
function declaredMembers(source) {
  const members = new Set();
  const methodPattern = /^\s{2}(?:public|private|protected)\s+(?:static\s+)?(?:async\s+)?([A-Za-z_$][\w$]*)\s*[(:<]/gm;
  let match;
  while ((match = methodPattern.exec(source)) !== null) {
    members.add(match[1]);
  }
  const getterPattern = /^\s{2}(?:public|private|protected)?\s*get\s+([A-Za-z_$][\w$]*)\s*\(/gm;
  while ((match = getterPattern.exec(source)) !== null) {
    members.add(match[1]);
  }
  const fieldPattern = /^\s{2}(?:public|private|protected|readonly)\s+(?:readonly\s+)?[A-Za-z_$][\w$<>,.\s\[\]]*?\s([A-Za-z_$][\w$]*)\s*[=;:]/gm;
  while ((match = fieldPattern.exec(source)) !== null) {
    members.add(match[1]);
  }
  return members;
}

/** 模块级函数/常量声明（非类成员）。 */
function moduleLevelNames(source) {
  const names = new Set();
  const patterns = [
    /^function\s+([A-Za-z_$][\w$]*)/gm,
    /^async function\s+([A-Za-z_$][\w$]*)/gm,
    /^const\s+([A-Za-z_$][\w$]*)\s*=/gm,
    /^let\s+([A-Za-z_$][\w$]*)\s*=/gm,
  ];
  for (const pattern of patterns) {
    let match;
    while ((match = pattern.exec(source)) !== null) {
      names.add(match[1]);
    }
  }
  return names;
}

test('CombatBootstrap 只调用 ShipPresenter 真实存在的成员', () => {
  const bootstrap = readSource(path.join('game', 'CombatBootstrap.ts'));
  const presenter = readSource(path.join('game', 'ShipPresenter.ts'));
  const members = declaredMembers(presenter);

  const accesses = new Set();
  const pattern = /this\.shipPresenter\.([A-Za-z_$][\w$]*)/g;
  let match;
  while ((match = pattern.exec(bootstrap)) !== null) {
    accesses.add(match[1]);
  }

  const missing = [...accesses].filter((name) => !members.has(name));
  assert.deepEqual(
    missing,
    [],
    `CombatBootstrap 调用了 ShipPresenter 上不存在的成员：${missing.join(', ')}`,
  );
});

test('CombatBootstrap 不把模块级函数当实例方法调用', () => {
  const bootstrap = readSource(path.join('game', 'CombatBootstrap.ts'));
  const moduleNames = moduleLevelNames(bootstrap);

  const misused = [];
  const pattern = /this\.([A-Za-z_$][\w$]*)\s*\(/g;
  let match;
  while ((match = pattern.exec(bootstrap)) !== null) {
    const name = match[1];
    // 模块级函数被误写成 this.xxx() 时，运行时 this.xxx 是 undefined。
    if (moduleNames.has(name)) {
      misused.push(name);
    }
  }

  assert.deepEqual(
    misused,
    [],
    `这些是模块级函数，不能用 this. 调用：${misused.join(', ')}`,
  );
});

test('ShipPresenter 构造参数与调用方传参一致', () => {
  const presenter = readSource(path.join('game', 'ShipPresenter.ts'));
  const bootstrap = readSource(path.join('game', 'CombatBootstrap.ts'));

  const ctor = presenter.match(/public constructor\(([\s\S]*?)\)\s*\{\}/);
  assert.ok(ctor, 'ShipPresenter 必须有可识别的 constructor');
  const ctorParams = (ctor[1].match(/(readonly\s+)?[A-Za-z_$][\w$]*/g) || [])
    .filter((token) => !['public', 'private', 'protected', 'readonly'].includes(token));

  const call = bootstrap.match(/new ShipPresenter\(([\s\S]*?)\)/);
  assert.ok(call, 'CombatBootstrap 必须构造 ShipPresenter');
  const callArgs = call[1].trim() === '' ? [] : call[1].split(',').map((part) => part.trim());

  // 可选参数（带默认值）允许调用方少传。
  const required = (ctor[1].match(/private readonly (\w+)(?!:)/g) || []).length;
  assert.ok(
    callArgs.length <= ctorParams.length,
    `ShipPresenter 调用传了 ${callArgs.length} 个参数，构造函数只接受 ${ctorParams.length} 个`,
  );
  assert.ok(
    callArgs.length >= required,
    `ShipPresenter 调用传了 ${callArgs.length} 个参数，至少需要 ${required} 个`,
  );
});

test('WsCoopSession 字段名不与方法名冲突', () => {
  const source = readSource(path.join('platform', 'WsCoopSession.ts'));
  const body = source.match(/export class WsCoopSession \{([\s\S]*)\n\}/);
  assert.ok(body, '必须能定位 WebCoopSession 类体');

  const fieldNames = [...body[1].matchAll(/private\s+(\w+)\s*[=:]/g)].map((m) => m[1]);
  const methodNames = [...body[1].matchAll(/public\s+(?:static\s+)?(?:async\s+)?(\w+)\s*\(/g)]
    .map((m) => m[1]);

  const conflicts = fieldNames.filter((name) => methodNames.includes(name));
  assert.deepEqual(
    conflicts,
    [],
    `字段名与方法名冲突会让字段被覆盖（恒为 undefined）：${conflicts.join(', ')}`,
  );
});

test('createCoopClientId 只产出字母数字字符', () => {
  const source = readSource(path.join('core', 'CoopNetwork.ts'));
  //曾经的 bug：数组声明成 number[] 却 push 字符串，类型与运行时都不一致。
  assert.ok(
    !/const\s+\w+\s*:\s*number\[\]/.test(source),
    '不要用 number[] 承载字符数组',
  );
  const fn = source.match(/export function createCoopClientId\(\): string \{[\s\S]*?\n\}/);
  assert.ok(fn, '必须能定位 createCoopClientId');
  // 剥掉 TS 语法：export、返回类型标注、变量类型注解、as 断言。
  const body = fn[0]
    .replace(/^export\s+/, '')
    .replace(/\(\)\s*:\s*string/, '()')
    .replace(/^(\s*)(const|let)\s+(\w+)\s*:\s*[^=]+=/gm, '$1$2 $3 =')
    .replace(/\s+as\s+const\b/g, '')
    .replace(/\s+as\s+[A-Za-z_$][\w$<>,.\s[\]]*?(?=[,;)\n])/g, '');
  const sandbox = {};
  // eslint-disable-next-line no-new-func
  new Function('exports', `${body}\nexports.id = createCoopClientId();`)(sandbox);
  assert.match(sandbox.id, /^p[a-z0-9]{1,15}$/);
});
test('原生环境不直接实例化 URLSearchParams（JSB 未定义会中断战斗初始化）', () => {
  const query = readSource(path.join('platform', 'UrlQuery.ts'));
  assert.match(query, /typeof Ctor !== 'function'/, 'URLSearchParams 构造器必须先做 typeof 守卫');
  assert.match(query, /try \{[\s\S]*?readQueryParam[\s\S]*?\} catch/, '参数读取必须包 try/catch');

  const boot = readSource(path.join('game', 'CombatBootstrap.ts'));
  assert.ok(
    !/new URLSearchParams\(/.test(boot),
    'CombatBootstrap 不得裸调 URLSearchParams，应走 hasQueryParam',
  );
  assert.match(boot, /hasQueryParam\('__sfwalk'\)/, '调试钩子必须走安全读取');

  const streamer = readSource(path.join('game', 'WorldStreamer.ts'));
  assert.ok(
    !/new URLSearchParams\(/.test(streamer),
    'WorldStreamer 不得裸调 URLSearchParams，应走 readQueryParam',
  );
  assert.match(streamer, /readQueryParam\('hy'\)/, '精模开关必须走安全读取');
});

test('出战整备闭环：离港注入、HUD 展示、返航清零三处接线齐全', () => {
  const sim = readSource(path.join('core', 'CombatSimulation.ts'));
  assert.match(sim, /import \{ computeSortieReadiness[^\n]*from '\.\/SortieReadiness'/,
    '战斗仿真必须导入整备计算模块');
  assert.match(sim, /departOutpost\([\s\S]{0,400}sortieInput/,
    '离港必须接收站内成果输入');
  assert.match(sim, /this\.sortieReadiness = computeSortieReadiness\(sortieInput\)/,
    '离港必须注入整备增益');
  assert.match(sim, /let damage = this\.sortieReadiness\.damage/,
    '整备倍率必须乘进战斗效果');
  assert.match(sim, /sortieReadiness: \{ \.\.\.this\.sortieReadiness \}/,
    '快照必须输出整备供 HUD 读取');
  assert.match(sim, /this\.sortieReadiness = computeSortieReadiness\(null\)/,
    '返航进站必须清零整备');

  const boot = readSource(path.join('game', 'CombatBootstrap.ts'));
  assert.match(boot, /currentSortieReadiness\(\)/,
    '主循环必须有整备计算入口');
  assert.match(boot, /this\.simulation\.departOutpost\([\s\S]{0,200}sortieInput/,
    '主循环离港必须把站内成果传给仿真');
  assert.match(boot, /outcomesText|objectivesText: preview|readinessSummary\(readiness\)/,
    '站内 HUD 必须预览整备增益');

  const hud = readSource(path.join('game', 'NativeCombatHud.ts'));
  assert.match(hud, /readinessSummary\(snapshot\.sortieReadiness\)/,
    '战斗 HUD 必须从快照展示整备');
  assert.match(hud, /showSortieReadiness\(/, 'HUD 必须有整备展示方法');
});

test('飞行员生涯：评级/段位/战绩墙/高危悬赏全链路已接线', () => {
  const boot = readSource(path.join('game', 'CombatBootstrap.ts'));
  // 返航评级 + 生涯落盘 + HUD 展示
  assert.match(boot, /gradeSortie\(\{/, '返航必须计算远征评级');
  assert.match(boot, /recordSortie\(/, '返航必须把战绩计入生涯存档');
  assert.match(boot, /showSortieRating\(/, '返航必须展示评级面板');
  // 失败也要结算（断连胜 + 悬赏扣押金）
  assert.match(boot, /settleDefeat\(\)/, '失败路径必须结算生涯');
  assert.match(boot, /bountyLoss\(/, '悬赏失败必须按安全箱规则扣押金');
  // 高危悬赏下单入口 + 幂等清理
  assert.match(boot, /spacefight:bounty-order/, '主循环必须监听高危悬赏下单');
  assert.match(boot, /setBountyStake\(/, '下单必须写入押金存档');
  assert.match(boot, /clearBountyStake\(\)/, '结算后必须清理押金');

  const hud = readSource(path.join('game', 'NativeCombatHud.ts'));
  assert.match(hud, /public showSortieRating\(/, 'HUD 必须有评级展示方法');
  assert.match(hud, /rankForPoints\(/, 'HUD 必须渲染段位进度');
  assert.match(hud, /achievementProgress\(/, 'HUD 必须渲染成就进度');
  assert.match(hud, /newlyUnlocked|lastUnlocked/, 'HUD 必须展示新解锁成就');

  const career = readSource(path.join('core', 'PilotCareer.ts'));
  assert.match(career, /GRADE_THRESHOLDS/, '评级必须有明确阈值');
  assert.match(career, /if \(!extracted && grade !== 'C'\) grade = 'B'/, '失败远征评级必须封顶 B');
  assert.match(career, /BOUNTY_SAFEBOX_RATIO = 0\.3/, '安全箱必须保底 30%');
});

test('武器协同/蓄势闪避/联机僚机：三大玩法新系统全链路已接线', () => {
  const sim = readSource(path.join('core', 'CombatSimulation.ts'));
  // 武器协同
  assert.match(sim, /applyElementHit\(/, '命中必须结算元素反应');
  assert.match(sim, /type: 'synergy'/, '反应必须产生 synergy 事件供 HUD 反馈');
  // 蓄势 / 闪避
  assert.match(sim, /outgoingDamageScale\(this\.momentum\)/, '开火必须吃蓄势/反击倍率');
  assert.match(sim, /incomingDamageScale\(this\.momentum\)/, '闪避无敌帧必须免伤');
  assert.match(sim, /isThreatImminent\(/, '完美闪避必须基于真实威胁');
  assert.match(sim, /momentumSpeedScale/, '蓄势必须真实降低移速');
  // 快照字段
  assert.match(sim, /momentum: momentumSnapshot\(this\.momentum\)/, '快照必须暴露势能状态');
  assert.match(sim, /synergy: \{/, '快照必须暴露协同状态');

  const boot = readSource(path.join('game', 'CombatBootstrap.ts'));
  // 联机 presence 字段不再写死
  assert.match(boot, /velocity: \{ x: forward\.x \* speed/, 'presence 速度必须真实');
  assert.match(boot, /firing: Boolean\(cmd\?\.primaryFire/, 'presence 开火状态必须真实');
  assert.match(boot, /boosting: Boolean\(cmd\?\.boost\)/, 'presence 推进状态必须真实');
  // 僚机渲染 + 共享战利品接线
  assert.match(boot, /wingmanPresenter\?\.sync\(this\.coopRemote/, '远端 presence 必须驱动僚机渲染');
  assert.match(boot, /reconcileSharedLoot\(this\.coopLootLedger/, '远端分数必须结算共享补给');
  assert.match(boot, /securedCargoValue \+ this\.coopSupportValue/, '共享补给必须并入返航货值');
  // 服务端不可用时降级
  assert.match(boot, /onUnavailable:/, '必须监听中继不可用');
  assert.match(boot, /setCoopBridgeAvailable\(false\)/, '不可用时必须隐藏联机入口');

  const input = readSource(path.join('core', 'FlightCommand.ts'));
  assert.match(input, /charge: boolean/, '输入命令必须含蓄势');
  assert.match(input, /dodge: boolean/, '输入命令必须含闪避');

  const session = readSource(path.join('platform', 'WsCoopSession.ts'));
  assert.match(session, /onUnavailable\?\(reason/, '会话必须有不可用回调');
  assert.match(session, /failedConnections >= WsCoopSession\.MAX_FAILED_CONNECTIONS/, '必须按失败次数判不可用');
});

test('冲刺手感：5 条原理全链路已接线（起手/晚锁/三重反馈/尾段/擦角）', () => {
  const feel = readSource(path.join('core', 'BoostFeel.ts'));
  assert.match(feel, /windupSeconds: 0\.05/, '先停一下必须是 0.05s');
  assert.match(feel, /directionLockFrames: 5/, '方向晚锁必须是 5 帧');
  assert.match(feel, /tailSeconds: 0\.15/, '冲完维持必须是 0.15s');
  assert.match(feel, /shakeSeconds: 0\.2/, '三重反馈震屏必须是 0.2s');
  assert.match(feel, /cornerAssistPosition/, '墙角让路必须有纯函数实现');

  const sim = readSource(path.join('core', 'CombatSimulation.ts'));
  assert.match(sim, /type: 'boost-burst'/, '起手必须发 boost-burst 事件供表现层消费');
  assert.match(sim, /this\.boostStep\.frozen \? 0 : 1/, '起手必须真实冻结位移');
  assert.match(sim, /cornerAssistPosition\(/, '仿真必须调用擦角让路');
  assert.match(sim, /boost: boostFeelSnapshot\(this\.boostFeel/, '快照必须暴露冲刺状态');

  const boot = readSource(path.join('game', 'CombatBootstrap.ts'));
  assert.match(boot, /event\.type === 'boost-burst'/, '镜头必须响应冲刺三重反馈');
  assert.match(boot, /BOOST_FEEL_TUNING\.shakeSeconds/, '震屏时长必须取自统一参数');
  assert.match(boot, /haptic\('weapon-heavy'\)/, '手柄强震必须接线');

  const audio = readSource(path.join('game', 'GameAudio.ts'));
  assert.match(audio, /'boost-burst'/, '冲刺音效 cue 必须接线');

  const hud = readSource(path.join('game', 'NativeCombatHud.ts'));
  assert.match(hud, /showFirstTimeMechanicTip\(/, 'HUD 必须有机制首次触发提示');
  assert.match(hud, /shownMechanicTips/, '提示必须去重，每种只弹一次');
});

test('站内自由视角：视角与移动解耦，原地也能转头', () => {
  const walk = readSource(path.join('core', 'StationWalkSystem.ts'));
  assert.match(walk, /export function viewRelativeMove/, '必须有相对视角移动的纯函数');
  assert.match(walk, /export function walkCameraPose/, '相机位姿必须是可单测的纯函数');

  const boot = readSource(path.join('game', 'CombatBootstrap.ts'));
  assert.match(boot, /walkViewYaw \+= lookYaw \* WALK_LOOK_YAW_RATE/, '站内必须用 yaw 驱动独立视角');
  assert.match(boot, /walkViewPitch = Math\.max\(-WALK_PITCH_LIMIT/, '站内必须支持抬头低头');
  assert.match(boot, /viewRelativeMove\(this\.walkViewYaw, command\.throttle, command\.strafe\)/, '移动必须相对视角');
  assert.match(boot, /walkCameraPose\(this\.walkCameraMode, this\.walkViewYaw/, '相机必须取独立视角方向而非机头');
  assert.doesNotMatch(boot, /walkOrbitYaw/, '不得残留旧的固定机位偏航');

  const world = readSource(path.join('game', 'WorldStreamer.ts'));
  assert.match(world, /const candidates = \[base, `\$\{base\}\/outpost`\]/, '站外空间站 GLB 必须多候选加载');
  assert.doesNotMatch(world, /stations\/outpost\/outpost`, Prefab, \(error => \{[\s\S]{0,200}this\.detailedOutpost = prefab/, '不得残留旧的双层硬编码路径');
});
