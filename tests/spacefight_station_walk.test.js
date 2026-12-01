'use strict';

/**
 * 站内自由行走（3D 舱内探索）纯逻辑回归测试。
 * 验证摇杆移动、边界钳制、终端接近检测、开火边沿交互与防连触发。
 * 必须通过 npm run test:simulation 提供 SPACEFIGHT_COCOS_COMPILED_CORE。
 */

const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');

const compiledCoreRoot = process.env.SPACEFIGHT_COCOS_COMPILED_CORE;
assert.ok(compiledCoreRoot, 'Run this suite through npm run test:simulation');
const {
  StationWalkSystem,
  orbitDrive, walkHeading, viewRelativeMove, walkCameraPose,
  STATION_WALK_BOUNDS,
  STATION_WALK_START,
  STATION_WALK_TERMINALS,
  STATION_WALK_CORES,
  STATION_WALK_PATROL,
} = require(path.join(compiledCoreRoot, 'StationWalkSystem.js'));

function command(overrides = {}) {
  return { throttle: 0, strafe: 0, primaryFire: false, boost: false, ...overrides };
}

test('turning right then driving forward follows the bow; reversing backs away', () => {
  const drive = orbitDrive(Math.PI / 2, .5);
  assert.ok(Math.abs(drive.throttle) < 1e-8);
  assert.equal(drive.strafe, .5);
  assert.equal(orbitDrive(Math.PI / 2, -1).strafe, -1);
  assert.deepEqual(walkHeading(.1, 0), walkHeading(1, 0));
});

test('view-relative move: forward follows the camera yaw, not world -z', () => {
  // 视角 yaw=0 面向 -z：前进朝 -z，右移朝 +x。
  const base = viewRelativeMove(0, 1, 0);
  assert.equal(base.throttle, 1);
  assert.ok(Math.abs(base.strafe) < 1e-9);
  const right = viewRelativeMove(0, 0, 1);
  assert.equal(right.strafe, 1);
  assert.ok(Math.abs(right.throttle) < 1e-9);

  // 视角右转 90°：前进应变成世界 +x（throttle≈0，strafe=+1）。
  const turned = viewRelativeMove(Math.PI / 2, 1, 0);
  assert.ok(Math.abs(turned.throttle) < 1e-9);
  assert.ok(Math.abs(turned.strafe - 1) < 1e-9);

  // 视角掉头 180°：前进应变成世界 +z（throttle=-1）。
  const behind = viewRelativeMove(Math.PI, 1, 0);
  assert.ok(Math.abs(behind.throttle + 1) < 1e-9);
  assert.ok(Math.abs(behind.strafe) < 1e-9);
});

test('view-relative move keeps diagonal direction under any yaw', () => {
  for (const yaw of [0, 0.7, Math.PI / 2, -1.3, Math.PI]) {
    const move = viewRelativeMove(yaw, 1, 1);
    const expectedX = Math.sin(yaw) + Math.cos(yaw);
    assert.ok(Math.abs(move.strafe - expectedX) < 1e-9, `yaw=${yaw} strafe`);
    assert.ok(Math.abs(move.throttle + (-Math.cos(yaw) + Math.sin(yaw))) < 1e-9, `yaw=${yaw} throttle`);
  }
});

test('station camera actually turns with yaw in all three modes (not a fixed angle)', () => {
  for (const mode of [0, 1, 2]) {
    const a = walkCameraPose(mode, 0, 0, 0, 0);
    const b = walkCameraPose(mode, Math.PI / 2, 0, 0, 0);
    const moved = Math.abs(a.camX - b.camX) + Math.abs(a.camZ - b.camZ)
      + Math.abs(a.lookX - b.lookX) + Math.abs(a.lookZ - b.lookZ);
    assert.ok(moved > 1, `mode ${mode}: yaw 90° must move the camera/look direction`);
  }
  // 第三人称：原地转头时相机绕到角色侧面，看向点同步旋转。
  const fwd = walkCameraPose(0, 0, 0, 0, 0);
  const side = walkCameraPose(0, Math.PI / 2, 0, 0, 0);
  assert.ok(Math.abs(fwd.camZ - side.camZ) > 1, 'yaw must swing the chase camera around the avatar');
  // 抬头低头：lookY 随 pitch 抬升，站着不动也能上下看。
  const level = walkCameraPose(0, 0, 0, 0, 0);
  const up = walkCameraPose(0, 0, 0.4, 0, 0);
  assert.ok(up.lookY > level.lookY, 'pitch up must raise the look target');
});

test('15 and 60 fps cover the same distance, without teleporting after a stall', () => {
  const walk = fps => {
    const w = new StationWalkSystem();
    for(let i = 0; i < fps; i++) w.step(command({throttle:.25}), 1/fps);
    return w.position().z;
  };
  assert.ok(Math.abs(walk(15)-walk(60)) < 1e-8);
  const w = new StationWalkSystem(), start = w.position();
  w.step(command({throttle:1}), 8);
  assert.ok(start.z - w.position().z < .55);
});

test('起点在机库入口，落在可行走范围内', () => {
  const walk = new StationWalkSystem();
  const pos = walk.position();
  assert.deepEqual(pos, STATION_WALK_START);
  assert.ok(pos.x >= STATION_WALK_BOUNDS.minX && pos.x <= STATION_WALK_BOUNDS.maxX);
  assert.ok(pos.z >= STATION_WALK_BOUNDS.minZ && pos.z <= STATION_WALK_BOUNDS.maxZ);
});

test('throttle 向前推进使 z 减小，strafe 向右使 x 增大', () => {
  const walk = new StationWalkSystem();
  const start = walk.position();
  for (let i = 0; i < 10; i += 1) walk.step(command({ throttle: 1 }), 0.016);
  const forward = walk.position();
  assert.ok(forward.z < start.z - 0.5, `forward z should shrink: ${forward.z}`);

  walk.reset();
  for (let i = 0; i < 10; i += 1) walk.step(command({ strafe: 1 }), 0.016);
  const right = walk.position();
  assert.ok(right.x > start.x + 0.5, `strafe x should grow: ${right.x}`);
});

test('boost 明显加快移动', () => {
  const normal = new StationWalkSystem();
  const boosted = new StationWalkSystem();
  for (let i = 0; i < 10; i += 1) {
    normal.step(command({ throttle: 1 }), 0.016);
    boosted.step(command({ throttle: 1, boost: true }), 0.016);
  }
  assert.ok(boosted.position().z < normal.position().z - 0.3);
});

test('边界钳制：长时间朝一个方向不会穿墙', () => {
  const walk = new StationWalkSystem();
  for (let i = 0; i < 400; i += 1) walk.step(command({ throttle: 1, strafe: -1 }), 0.05);
  const pos = walk.position();
  assert.ok(pos.x >= STATION_WALK_BOUNDS.minX - 1e-6, `x ${pos.x}`);
  assert.ok(pos.z >= STATION_WALK_BOUNDS.minZ - 1e-6, `z ${pos.z}`);

  walk.reset();
  for (let i = 0; i < 400; i += 1) walk.step(command({ throttle: -1, strafe: 1 }), 0.05);
  const pos2 = walk.position();
  assert.ok(pos2.x <= STATION_WALK_BOUNDS.maxX + 1e-6, `x ${pos2.x}`);
  assert.ok(pos2.z <= STATION_WALK_BOUNDS.maxZ + 1e-6, `z ${pos2.z}`);
});

test('斜向移动不比直线快（归一化）', () => {
  const straight = new StationWalkSystem();
  const diagonal = new StationWalkSystem();
  for (let i = 0; i < 12; i += 1) {
    straight.step(command({ throttle: 1 }), 0.016);
    diagonal.step(command({ throttle: 1, strafe: 1 }), 0.016);
  }
  const straightDist = STATION_WALK_START.z - straight.position().z;
  const diagPos = diagonal.position();
  const diagDist = Math.hypot(diagPos.x - STATION_WALK_START.x, diagPos.z - STATION_WALK_START.z);
  assert.ok(Math.abs(diagDist - straightDist) < 0.05, `${diagDist} vs ${straightDist}`);
});

test('nearest 检测终端半径，出口起点即靠近 undock', () => {
  const walk = new StationWalkSystem();
  const near = walk.nearest();
  assert.ok(near, 'start should be near a terminal');
  assert.equal(near.id, 'undock');

  const terminal = STATION_WALK_TERMINALS.find((t) => t.id === 'contracts');
  const atTerminal = walk.nearest(terminal.x, terminal.z);
  assert.equal(atTerminal.id, 'contracts');

  assert.equal(walk.nearest(0, 0)?.id, 'mechanic');
  assert.equal(walk.nearest(0, 0.9), null, 'the approach still has a neutral zone');
});

test('开火上升沿在终端内触发一次交互，长按不重复', () => {
  const walk = new StationWalkSystem();
  // 起点就在 undock 半径内，按开火应触发离港交互。
  const first = walk.step(command({ primaryFire: true }), 0.016);
  assert.equal(first.interact, 'undock');
  const held = walk.step(command({ primaryFire: true }), 0.016);
  assert.equal(held.interact, null, 'holding fire must not re-trigger');
  // 松开再按：仍在闩锁内也不触发。
  walk.step(command({ primaryFire: false }), 0.016);
  const rePress = walk.step(command({ primaryFire: true }), 0.016);
  assert.equal(rePress.interact, null, 'interact lock should block quick re-press');
});

test('不在终端内按开火不触发交互', () => {
  const walk = new StationWalkSystem();
  // 走到机务与机库出口之间的过渡区。
  for (let i = 0; i < 30; i += 1) walk.step(command({ throttle: 1 }), 0.016);
  const mid = walk.step(command({ primaryFire: true }), 0.016);
  assert.equal(mid.near, null);
  assert.equal(mid.interact, null);
});

test('飞近 R-7 后可用交互键接取委托', () => {
  const walk = new StationWalkSystem();
  for (let i = 0; i < 43; i += 1) walk.step(command({ throttle: 1 }), 0.016);
  assert.equal(walk.step(command({ primaryFire: true }), 0.016).interact, 'mechanic');
  assert.equal(walk.step(command({ primaryFire: true }), 0.016).interact, null);
});

test('suspendInteraction 吃掉当前按键，面板关闭瞬间不误触', () => {
  const walk = new StationWalkSystem();
  walk.step(command({ primaryFire: true }), 0.016);
  walk.suspendInteraction();
  // 面板关闭时玩家仍按着开火：不应再触发。
  const after = walk.step(command({ primaryFire: true }), 0.016);
  assert.equal(after.interact, null);
});

test('reset 清除位置与按键闩锁，可立即再次交互', () => {
  const walk = new StationWalkSystem();
  walk.step(command({ throttle: 1 }), 0.016);
  walk.step(command({ primaryFire: true }), 0.05);
  walk.reset();
  assert.deepEqual(walk.position(), STATION_WALK_START);
  const fresh = walk.step(command({ primaryFire: true }), 0.016);
  assert.equal(fresh.interact, 'undock');
});

test('异常 deltaTime 不会造成 NaN 或瞬移', () => {
  const walk = new StationWalkSystem();
  const result = walk.step(command({ throttle: 1 }), Number.NaN);
  assert.ok(Number.isFinite(result.x) && Number.isFinite(result.z));
  assert.deepEqual(walk.position(), STATION_WALK_START);
});

test('飞进核心半径自动收集，同一核心不重复计入', () => {
  const walk = new StationWalkSystem();
  const core = STATION_WALK_CORES[0];
  // 直接把化身开到核心位置附近：用足够小的推力逐步逼近。
  // 起点 (0,3.5)，核心0 在 (0,1.9)，向前飞即可经过。
  let picked = [];
  for (let i = 0; i < 60; i += 1) {
    const result = walk.step(command({ throttle: 1 }), 0.016);
    picked.push(...result.collected);
  }
  assert.ok(picked.includes(core.id), `core ${core.id} should be collected`);
  assert.equal(new Set(picked).size, picked.length, 'no duplicate pickup');
  assert.ok(walk.collectedCores().has(core.id));
});

test('集齐全部核心触发一次奖励，之后不再触发', () => {
  const walk = new StationWalkSystem();
  let bonusCount = 0;
  // 依次把化身挪到每个核心：通过直接 step 的公开移动无法瞬移，
  // 用 reset 后分段导航的方式验证拾取判定。
  for (const core of STATION_WALK_CORES) {
    // 用足够多的帧朝目标推进（x 用 strafe，z 用 throttle）。
    for (let guard = 0; guard < 400; guard += 1) {
      const pos = walk.position();
      const dx = core.x - pos.x;
      const dz = core.z - pos.z;
      if (Math.hypot(dx, dz) <= 0.35) break;
      const result = walk.step(command({
        strafe: Math.max(-1, Math.min(1, dx)),
        throttle: Math.max(-1, Math.min(1, -dz)),
      }), 0.02);
      if (result.bonus) bonusCount += 1;
    }
  }
  assert.equal(walk.coresRemaining(), 0, 'all cores collected');
  assert.equal(bonusCount, 1, 'bonus fires exactly once');
});

test('reset 重置核心收集，可重新玩', () => {
  const walk = new StationWalkSystem();
  for (const core of STATION_WALK_CORES) {
    for (let guard = 0; guard < 400; guard += 1) {
      const pos = walk.position();
      const dx = core.x - pos.x;
      const dz = core.z - pos.z;
      if (Math.hypot(dx, dz) <= 0.35) break;
      walk.step(command({ strafe: dx, throttle: -dz }), 0.02);
    }
  }
  assert.equal(walk.coresRemaining(), 0);
  walk.reset();
  assert.equal(walk.coresRemaining(), STATION_WALK_CORES.length);
  assert.equal(walk.collectedCores().size, 0);
});

/** 直接沿 x/z 分轴飞向目标；只用于纯逻辑测试，不做路径规划。 */
function flyTo(walk, target, resultSink) {
  for (let guard = 0; guard < 500; guard += 1) {
    const pos = walk.position();
    const dx = target.x - pos.x;
    const dz = target.z - pos.z;
    if (Math.hypot(dx, dz) <= 0.3) return true;
    const result = walk.step(command({
      strafe: Math.max(-1, Math.min(1, dx)),
      throttle: Math.max(-1, Math.min(1, -dz)),
    }), 0.02);
    if (resultSink) resultSink(result);
  }
  return false;
}

test('易碎件停稳装卸，加速脱钩可重试，交货后不重复结算', () => {
  const walk = new StationWalkSystem();
  const stop = () => Array.from({length: 12}, () => walk.step(command(), .1).freight).filter(Boolean);
  assert.deepEqual(stop(), []);
  assert.ok(flyTo(walk, {x:-2.7,z:-2.95}));
  assert.deepEqual(stop(), ['loaded']);
  assert.equal(walk.step(command({boost:true}), .1).freight, 'lost');
  assert.deepEqual(stop(), ['loaded']);
  assert.ok(flyTo(walk, {x:2.25,z:1.3}));
  assert.deepEqual(stop(), ['delivered']);
  assert.deepEqual(stop(), []);
});

test('巡检信标必须按 1→2→3 顺序激活', () => {
  const walk = new StationWalkSystem();
  const events = [];
  const [first, second] = STATION_WALK_PATROL;
  // 先跑到 2 号点：顺序未到，不能跳过 1 号直接激活。
  flyTo(walk, second, (result) => {
    if (result.patrolNode !== null) events.push(result.patrolNode);
  });
  assert.equal(events.length, 0, 'node 2 must not activate before node 1');
  assert.equal(walk.patrolProgress().step, 0);
  flyTo(walk, first, (result) => {
    if (result.patrolNode !== null) events.push(result.patrolNode);
  });
  assert.equal(events[0], first.id, 'first activation must be node 1');
  assert.equal(walk.patrolProgress().step, 1);
});

test('按序激活三个信标只奖励一次，并累计完成轮数', () => {
  const walk = new StationWalkSystem();
  let completions = 0;
  for (const node of STATION_WALK_PATROL) {
    flyTo(walk, node, (result) => {
      if (result.patrolComplete) completions += 1;
    });
  }
  assert.equal(completions, 1);
  const progress = walk.patrolProgress();
  assert.equal(progress.completedRuns, 1);
  assert.equal(progress.step, 0);
  assert.equal(progress.running, false);
  // 再绕一圈仍可完成，但没有重复本帧奖励。
  for (const node of STATION_WALK_PATROL) flyTo(walk, node);
  assert.equal(walk.patrolProgress().completedRuns, 2);
});

test('巡检超时会重置序列，但不影响核心收集', () => {
  const walk = new StationWalkSystem();
  flyTo(walk, STATION_WALK_PATROL[0]);
  assert.equal(walk.patrolProgress().step, 1);
  const core = STATION_WALK_CORES[0];
  flyTo(walk, core);
  assert.ok(walk.collectedCores().has(core.id), 'core pickup survives patrol timeout path');
  // 用 dt 上限反复推进计时（42s / 0.05 = 840 帧）。
  let timedOut = false;
  for (let i = 0; i < 900 && !timedOut; i += 1) {
    const result = walk.step(command(), 0.05);
    timedOut = result.patrolTimeout;
  }
  assert.ok(timedOut, 'patrol should time out');
  assert.equal(walk.patrolProgress().step, 0);
  assert.equal(walk.patrolProgress().running, false);
  assert.ok(walk.collectedCores().has(core.id), 'core stays collected after timeout');
});

test('reset 同时重置巡检进度', () => {
  const walk = new StationWalkSystem();
  flyTo(walk, STATION_WALK_PATROL[0]);
  assert.equal(walk.patrolProgress().step, 1);
  walk.reset();
  const progress = walk.patrolProgress();
  assert.equal(progress.step, 0);
  assert.equal(progress.running, false);
  assert.equal(progress.completedRuns, 0);
});
