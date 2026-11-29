'use strict';

/**
 * SpaceFight 0.13.13 收尾回归契约。
 *
 * `test:all` 的 tsc 只编译 core/ 与 input/，game/ ui/ platform/ 与 Web 壳
 * 全靠源码契约兜住。本轮修的 12 条确定性 bug（联机换连接、任务预设同步、
 * 面板 dataset/aria、引擎未就绪点教学、GPU 资源释放、glb mimeType 等）
 * 在这里逐条留一条断言，避免下次改动悄悄回退。
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const cocosRoot = path.resolve(__dirname, '..', 'SpaceFight-Cocos');
const scriptsRoot = path.join(cocosRoot, 'assets', 'scripts');
const templatesRoot = path.join(cocosRoot, 'build-templates');

function read(relative) {
  return fs.readFileSync(path.join(cocosRoot, relative), 'utf8');
}
function script(relative) {
  return fs.readFileSync(path.join(scriptsRoot, relative), 'utf8');
}
function template(name, file) {
  return fs.readFileSync(path.join(templatesRoot, name, file), 'utf8');
}

const SHELLS = ['web-desktop', 'web-mobile'];

test('Android 启动插画已下载到安装包使用的资源目录', () => {
  const art = fs.readFileSync(path.join(cocosRoot,
    'native/engine/android/app/res/drawable-nodpi/spacefight_launcher_keyart.png'));
  assert.equal(art.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
});

test('前哨停靠清理货箱不依赖 Cocos 编译器展开 Map', () => {
  const loot = script('game/LootPresenter.ts');
  assert.match(loot, /this\.nodes\.forEach\(\(node, id\) => \{/);
  assert.doesNotMatch(loot, /\.\.\.this\.nodes\b/);
  for (const shell of SHELLS) {
    assert.match(template(shell, 'spacefight-shell.js'), /if \(open && document\.pointerLockElement === canvas\) document\.exitPointerLock/);
  }
});

test('站内侧倾和太空碎片使用 Cocos 3.8 支持的旋转方法', () => {
  for (const source of ['game/CombatBootstrap.ts', 'game/CombatVisuals.ts']) {
    const code = script(source);
    assert.match(code, /\.rotate\(Quat\.fromEuler\(/);
    assert.doesNotMatch(code, /\.rotateFromEuler\(/);
  }
});

test('六艘舰 low/high 两档 glb 齐备，贴图 mimeType 与实际编码一致，且已压到手游体量', () => {
  const dirs = [
    'assets/resources/models-low/ships',
    'assets/spacefight-high/models/ships',
  ];
  const ships = ['interceptor', 'scout', 'fighter', 'bomber', 'gunship', 'boss'];
  for (const dir of dirs) {
    for (const ship of ships) {
      const file = path.join(cocosRoot, dir, `${ship}.glb`);
      assert.ok(fs.existsSync(file), `${dir}/${ship}.glb 缺失`);
      const size = fs.statSync(file).size;
      assert.ok(size < 8 * 1024 * 1024, `${dir}/${ship}.glb 有 ${size} B，疑似未压缩原始件`);
      assert.ok(fs.existsSync(`${file}.meta`), `${dir}/${ship}.glb.meta 缺失（Cocos uuid 会漂）`);

      // 解析 GLB chunk：旧压缩脚本把 PNG 转 JPEG 却没改 mimeType，原生端会解码失败。
      const buf = fs.readFileSync(file);
      assert.equal(buf.readUInt32LE(0), 0x46546c67, '非法 GLB magic');
      let off = 12;
      let json = null;
      let bin = null;
      while (off + 8 <= buf.length) {
        const len = buf.readUInt32LE(off);
        const type = buf.readUInt32LE(off + 4);
        const data = buf.subarray(off + 8, off + 8 + len);
        if (type === 0x4e4f534a) json = JSON.parse(data.toString('utf8'));
        if (type === 0x004e4942) bin = data;
        off += 8 + len + ((4 - (len % 4)) % 4);
      }
      assert.ok(json && bin, `${dir}/${ship}.glb chunk 不完整`);
      for (const image of json.images || []) {
        if (!image.bufferView) continue;
        const view = json.bufferViews[image.bufferView];
        const magic = bin.subarray(view.byteOffset || 0, (view.byteOffset || 0) + 4);
        const actual = magic[0] === 0x89 && magic[1] === 0x50 ? 'image/png' : 'image/jpeg';
        assert.equal(image.mimeType, actual, `${dir}/${ship}.glb 贴图声明与编码不符`);
      }
    }
  }
});

test('NativeCombatHud 的 MissionPreset 联合类型含 tutorial', () => {
  const hud = script('game/NativeCombatHud.ts');
  const match = hud.match(/type MissionPreset = ([^;]+);/);
  assert.ok(match, '找不到 MissionPreset 声明');
  assert.match(match[1], /'tutorial'/, 'missions 数组已用 tutorial，类型必须同步');
});

test('CombatBootstrap：任务预设同步、重新出击不回落、联机换连接重绑、GPU 资源释放', () => {
  const boot = script('game/CombatBootstrap.ts');
  assert.match(boot, /private lastCoopTransport[^\n]+=\s*null/,
    '缺少 lastCoopTransport，第二局联机会把 handler 留在旧 transport 上');
  assert.match(boot, /transport !== this\.lastCoopTransport \|\| !this\.coopSignalHandler/,
    'syncCoopNetwork 必须按 transport 实例重新绑定 onMessage');
  assert.match(boot, /this\.lastCoopTransport = transport;/, '换连接后未记录新 transport');
  assert.match(boot, /this\.worldStreamer\?\.dispose\(\);/,
    'onDestroy 未释放 WorldStreamer 的运行时材质/网格');

  const missionChange = boot.slice(
    boot.indexOf('private readonly handleMissionChange'),
    boot.indexOf('private readonly applyNativeLoadout'),
  );
  assert.match(missionChange, /this\.currentMissionPreset = preset;/,
    'handleMissionChange 未回写当前任务，重新出击会回落到 salvage');

  const restart = boot.slice(
    boot.indexOf('private readonly handleRestart'),
    boot.indexOf('private readonly handleGraphicsTier'),
  );
  assert.match(restart, /this\.currentMissionPreset === 'tutorial'/,
    '教学结束后重新出击应回到常规任务');

  const loadoutChange = boot.slice(
    boot.indexOf('private readonly handleLoadoutChange'),
    boot.indexOf('private readonly handleMissionChange'),
  );
  assert.match(loadoutChange, /resetSimulation\(loadout, this\.currentMissionPreset\)/,
    '换装配必须走 resetSimulation，否则沿用旧预设且 presenter 不重绘');

  assert.match(boot, /clearTicketSettlement\(\)/,
    '离港/重新出击未清空「本趟 +N」，站内面板会一直显示上一趟收益');
});

test('WsCoopSession：主动断开回落 idle、意外断线复位、重连双向配对、房间空了停重连', () => {
  const session = script('platform/WsCoopSession.ts');
  const closeBody = session.slice(
    session.indexOf('public close(): void'),
    session.indexOf('private connect('),
  );
  assert.match(closeBody, /this\.callbacks\.onState\('idle'\)/,
    '点「断开连接」后 HUD 仍显示已连接');
  assert.match(session, /transport\.onClose\(/, 'transport 意外断线没有回调复位状态');
  assert.match(session, /const opposite = this\.role === 'host' \? 'guest' : 'host'/,
    'coop:joined 重连后 host 侧无法恢复 connected');
  assert.match(session, /this\.callbacks\.onState\('error', '联机中断，正在重连…'\)/,
    '断线期间应给出可见状态而不是静止僚机');
  assert.match(session, /onState\('peer-left'\);[\s\S]{0,160}this\.teardown\(\);/,
    '对方离开后仍在后台无限自动重连');
});

test('WsCoopTransport：onOpen 单 handler、意外断线有回调', () => {
  const transport = script('platform/WsCoopTransport.ts');
  assert.doesNotMatch(transport, /openHandlers/, 'openHandlers 数组会在重连时重复执行');
  assert.match(transport, /private openHandler: \(\(\) => void\) \| null = null/);
  assert.match(transport, /this\.openHandler\?\.\(\)/);
  assert.match(transport, /this\.closeHandler\?\.\(true\)/,
    'onclose 未通知上层，断线状态永远不复位');
});

test('ShipPresenter：战机 GLB 已内建 +90° 旋转，配置层不再叠加 X 旋转（否则机型竖成横条）', () => {
  const presenter = script('game/ShipPresenter.ts');
  const block = presenter.slice(
    presenter.indexOf('  bomber: {'),
    presenter.indexOf('};', presenter.indexOf('  boss: {')),
  );
  for (const ship of ['bomber', 'gunship', 'boss']) {
    const body = block.slice(block.indexOf(`  ${ship}: {`));
    const segment = body.slice(0, body.indexOf('  },') + 4);
    // 2026-11-21 修正：这批 Hunyuan3D GLB 节点自带 rotation=[0.707,0,0,0.707]
    // （绕 X +90°），机身长轴已在 Z。旧契约错误地要求 orientationX:-90 再放平，
    // 实际把机身重新竖成扁平横条（真机截图实锤）。正确值必须是 0。
    assert.match(segment, /orientationX: 0\b/, `${ship} 不应再叠加 X 旋转`);
    const scale = Number((segment.match(/scale: ([\d.]+)/) || [])[1]);
    assert.ok(scale >= 3 && scale <= 8, `${ship} scale=${scale} 不在新模型量级`);
  }
});

test('物品种类：五类货舱在任务补给里都有产出，视觉映射同步', () => {
  const tuning = script('core/FlightTuning.ts');
  const block = tuning.slice(tuning.indexOf('export const PICKUP_KINDS'), tuning.indexOf('/**', tuning.indexOf('export const PICKUP_KINDS')));
  for (const category of ['equipment', 'material', 'currency', 'intel', 'cosmetic']) {
    assert.match(block, new RegExp(`cargoCategory: '${category}'`), `${category} 类没有任务补给来源`);
  }
  for (const kind of ['credit', 'alloy', 'core', 'relic']) {
    assert.match(block, new RegExp(`${kind}: \\{ id: '${kind}'`), `缺少新补给 ${kind}`);
  }
  const loot = script('game/LootPresenter.ts');
  for (const kind of ['credit', 'alloy', 'core', 'relic']) {
    assert.match(loot, new RegExp(`  ${kind}: new Color\\(`), `${kind} 缺颜色`);
    assert.match(loot, new RegExp(`  ${kind}: \\{ sphere:`), `${kind} 缺轮廓`);
  }
  const boot = script('game/CombatBootstrap.ts');
  assert.match(boot, /kind: 'relic'/);
  assert.match(boot, /kind: 'core'/);
});

test('前哨站舱内：Web 素材齐备、面板与交互接线、8 语言文案', () => {
  const localization = script('ui/Localization.ts');
  for (const key of ['outpost.interior', 'outpost.interiorBack', 'outpost.interiorEmpty']) {
    const count = (localization.match(new RegExp(`'${key.replace('.', '\\.')}'`, 'g')) || []).length;
    assert.ok(count >= 8, `${key} 只出现在 ${count} 个语言块`);
  }
  const hud = script('game/NativeCombatHud.ts');
  assert.match(hud, /NativeOutpostInterior/, '原生前哨面板没有「舱内物资」按钮');
  assert.match(hud, /cargoManifestText\(snapshot: CombatSnapshot\)/, '缺少五类物资台账');
  assert.match(hud, /this\.toggleInterior\(\)/, '舱内按钮未接线');
});

for (const name of SHELLS) {
  test(`${name}：前哨站室内素材、面板与离港交互`, () => {
    const dir = path.join(templatesRoot, name);
    const assets = ['outpost-interior.jpg', ...['energy', 'repair', 'shield', 'loot', 'scrap', 'data'].map((n) => `supply-${n}.jpg`)];
    for (const file of assets) {
      assert.ok(fs.existsSync(path.join(dir, file)), `${name} 缺少 ${file}`);
    }
    const ejs = template(name, 'index.ejs');
    assert.match(ejs, /id="OutpostPanel"[^>]*aria-hidden="true"/);
    assert.match(ejs, /id="OutpostUndock"/, '没有离港入口，进站后会卡住');
    assert.match(ejs, /由 AI 生成/, 'ImageGen 素材必须标注 AI 生成');
    const js = template(name, 'spacefight-shell.js');
    for (const fn of ['function setOutpostOpen', 'function fillOutpost']) {
      assert.ok(js.includes(fn), `${name} 缺少 ${fn}`);
    }
    assert.match(js, /spacefight:outpost-entered/, '未监听进站事件');
    assert.match(js, /spacefight:outpost-exit/, '离港按钮未派发离港事件');
    assert.match(js, /closePanels\(\) \{[\s\S]{0,200}setOutpostOpen\(false\)/,
      '进入/退出战斗未关闭舱内面板');
  });

  test(`${name}：面板开合统一、aria-hidden 同步、进战斗清场`, () => {
    const js = template(name, 'spacefight-shell.js');
    for (const fn of ['function setLoadoutOpen', 'function setSettingsOpen', 'function closePanels']) {
      assert.ok(js.includes(fn), `${name} 缺少 ${fn}`);
    }
    assert.match(js, /getElementById\('LoadoutPanel'\)\?\.setAttribute\('aria-hidden'/,
      `${name} 装配面板可见时仍标记 aria-hidden=true`);
    assert.match(js, /getElementById\('SettingsPanel'\)\?\.setAttribute\('aria-hidden'/);
    const closeCalls = js.match(/closePanels\(\);/g) || [];
    assert.ok(closeCalls.length >= 5,
      `${name} closePanels 调用仅 ${closeCalls.length} 处，进入/退出战斗仍有面板残留`);
  });

  test(`${name}：引擎未就绪点教学不吃点击、按钮默认禁用`, () => {
    const js = template(name, 'spacefight-shell.js');
    const handler = js.slice(js.indexOf("tutorialStartButton?.addEventListener('click'"));
    const segment = handler.slice(0, handler.indexOf("document.body.dataset.missionPreset = 'tutorial'"));
    assert.match(segment, /if \(!engineReady\)/, '未就绪时会先切任务再 return');
    assert.match(segment, /closePanels\(\)/, '进入教学未关闭两个面板');
    const ejs = template(name, 'index.ejs');
    assert.match(ejs, /<button id="TutorialStart"[^>]*\bdisabled\b/,
      '教学按钮应像 LaunchButton 一样初始禁用');
  });

  test(`${name}：启动页版本号与 BuildInfo 单一真源一致`, () => {
    const info = script('core/BuildInfo.ts');
    const version = (info.match(/version:\s*'([\d.]+)'/) || [])[1];
    const build = (info.match(/build:\s*(\d+)/) || [])[1];
    assert.ok(version && build);
    const ejs = template(name, 'index.ejs');
    assert.ok(ejs.includes(`<b>${version}</b>`), `${name} 启动页版本仍写死旧值`);
    assert.ok(ejs.includes(`<span>BUILD ${build}</span>`), `${name} 启动页 BUILD 仍写死旧值`);
  });
}

test('Web 构建脚本修复 CSS 里未哈希的静态资源引用（前哨站舱内背景不再 404）', () => {
  const js = read('tools/build-web-release.js');
  assert.match(js, /function repairHashedAssetReferences/,
    '缺少 CSS 静态资源引用修复');
  assert.match(js, /repairHashedAssetReferences\(outputDirectory\)/,
    '构建完成后未调用修复');
  assert.ok(js.includes('(css|html)$'), '修复未同时覆盖 css 与 html');
  assert.match(js, /for \(const outputName of readdirSync\(releaseRoot\)\)/,
    '修复未遍历所有 release 输出，web-mobile 也会踩同一个 404');
  assert.ok(!/cd4fa|9aae1|078d9|60574|a7b39|ce860/.test(js),
    '不能把某次构建的 MD5 哈希写死在脚本里，重建即失效');
  for (const name of SHELLS) {
    const css = template(name, 'spacefight-shell.css');
    assert.match(css, /url\("outpost-interior\.jpg"\)/,
      `${name} 模板应继续引用源文件名，由构建脚本在产物里改写`);
  }
});

test('Android 导出脚本隔离预编译 libcocos.so，避免 mergeReleaseNativeLibs 重复', () => {
  const js = read('tools/build-native-target.js');
  assert.match(js, /function quarantinePrebuiltNativeLibraries/,
    '缺少预编译 native 库隔离');
  assert.match(js, /quarantinePrebuiltNativeLibraries\(\)/,
    '导出成功后未执行隔离');
  assert.match(js, /\$\{entry\}\.prebuilt/, '应改名保留而非删除');
  assert.match(js, /quarantinePrebuiltNativeLibraries,/, '未导出供测试复用');
  const gradle = read('native/engine/android/app/build.gradle');
  assert.match(gradle, /jniLibs\.srcDirs "\.\.\/libs"/,
    '若模板不再把 ../libs 当 jniLibs，此隔离逻辑可评估移除');
});

test('0.13.49：精细空间站 GLB 在所有站点显示，不再只限出生点 chunk', () => {
  const world = script('game/WorldStreamer.ts');
  // GLB 加载完成必须遍历所有已激活 chunk 补挂，旧版只刷 (0,0) 导致站外全是青色占位几何。
  assert.match(world, /for \(const chunk of this\.activeChunks\.values\(\)\)/,
    'GLB 加载完成未遍历所有激活 chunk');
  assert.match(world, /if \(chunk\.station\.active\) \{\s*this\.updateOutpostExterior/,
    'GLB 加载完成未对已激活站点补挂外观');
  // 显隐不再用 isApproach 限制 GLB；只有舱内态的主前哨才隐藏外壳。
  assert.match(world, /const shellHiddenForInterior = isApproach && this\.interiorMode/,
    '缺少舱内态隐藏外壳的判定');
  assert.match(world, /visual\.active = true/,
    'GLB 未在所有站点点亮');
  // 0.13.50：程序化骨架保留为兜底——GLB 在远景被裁剪/加载失败时不能让站外空白。
  assert.match(world, /if \(!this\.detailedOutpost\) \{\s*\/\/ GLB 不可用[\s\S]*?setFallback\(true\)/,
    'GLB 不可用未恢复程序化外壳');
  assert.match(world, /setFallback\(true\)/,
    '程序化骨架未作为 GLB 增强层保留');
  // 舱内态必须关掉外壳，否则 GLB 背面会包住舱室成纯色挡墙。
  assert.match(world, /if \(shellHiddenForInterior\) \{\s*setFallback\(false\)/,
    '舱内态未关闭程序化外壳');
  // 只给真正的 stationChunk 挂 GLB，不在 25 个 chunk 上白建模型。
  assert.match(world, /if \(stationChunk\) this\.updateOutpostExterior/,
    '非站点 chunk 也在实例化 GLB');
});

test('0.13.50：改键位可复位/可缩放/可拖动（热区与输入重建时序）', () => {
  const hud = script('game/NativeCombatHud.ts');
  // 复位按钮曾因同步 detach 输入系统而吞掉点击，必须走微任务延后提交。
  assert.match(hud, /private deferCommitInputSettings\(\): void \{[\s\S]*?Promise\.resolve\(\)\.then/,
    '缺少延后提交，复位按钮会因事件重建失效');
  assert.match(hud, /resetTouchLayout\(\): void \{[\s\S]*?this\.deferCommitInputSettings\(\)/,
    '重置按键位置未走延后提交');
  assert.match(hud, /resetKeybindings\(\): void \{[\s\S]*?this\.deferCommitInputSettings\(\)/,
    '恢复默认键位未走延后提交');
  // 拖动监听必须在拖拽区上，不能挂在会被移走的小圆点上。
  assert.match(hud, /this\.keybindDragArea\.on\(Node\.EventType\.TOUCH_MOVE/,
    '拖动监听未挂在拖拽区');
  assert.match(hud, /this\.keybindDragArea\.on\(Node\.EventType\.TOUCH_END/,
    '松手监听未挂在拖拽区');
  assert.ok(!/node\.on\(Node\.EventType\.TOUCH_MOVE/.test(hud),
    '圆点仍监听 TOUCH_MOVE，移出圆点后会丢失拖动');
  // 热区放大到 52，真机手指点得中。
  assert.match(hud, /setContentSize\(52, 52\)/, '圆点热区仍太小');
  // 键位页有缩放按钮。
  assert.match(hud, /KeybindScale/, '键位页缺少按键大小缩放按钮');
  assert.match(hud, /cycleKeybindScale\(\)/, '缩放按钮未接线');
});

test('0.13.49：混元精模接线必须在 WorldStreamer 里（防 0.13.42 漏提交回归）', () => {
  const world = script('game/WorldStreamer.ts');
  assert.match(world, /import \{ HunyuanStationProps \} from '\.\/HunyuanStationProps'/,
    '精模类未导入');
  assert.match(world, /this\.hunyuanProps\.load\(/, '精模未加载');
  assert.match(world, /this\.hunyuanProps\.apply\(interiorDetail\)/,
    '精模未应用到内景');
  assert.match(world, /this\.hunyuanProps\.apply\(detail\)/,
    '进站时未兜底应用精模');
});
