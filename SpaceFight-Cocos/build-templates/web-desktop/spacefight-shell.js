(() => {
  'use strict';

  const root = document.documentElement;
  const canvas = document.getElementById('GameCanvas');
  const launch = document.getElementById('LaunchButton');
  const launchStatus = document.getElementById('LaunchStatus');
  const missionPreset = document.getElementById('MissionPreset');
  const missionBrief = document.getElementById('MissionBrief');
  function syncMissionChoice() {
    if (!missionPreset) return;
    document.body.dataset.missionPreset = missionPreset.value;
    if (missionBrief) missionBrief.textContent = missionPreset.selectedOptions[0]?.dataset.brief || '';
  }
  missionPreset?.addEventListener('change', syncMissionChoice);
  syncMissionChoice();
  const launchLabel = document.getElementById('LaunchLabel');
  const resume = document.getElementById('ResumeButton');
  const restart = document.getElementById('RestartButton');
  const moveStick = document.getElementById('MoveStick');
  const loadoutOpen = document.getElementById('LoadoutOpen');
  const loadoutClose = document.getElementById('LoadoutClose');
  const loadoutApply = document.getElementById('LoadoutApply');
  const LOADOUT_KEY = 'spacefight-loadout-v2';
  const GRAPHICS_KEY = 'spacefight.graphics.v1';
  const INPUT_MODE_KEY = 'spacefight.input-mode.v1';
  const validInputMode = (mode) => mode === 'desktop' || mode === 'touch' ? mode : null;
  const hostInputMode = validInputMode(
    document.body.dataset.inputModeOverride || document.body.dataset.inputMode,
  );
  let storedInputMode = null;
  try { storedInputMode = validInputMode(localStorage.getItem(INPUT_MODE_KEY)); } catch (_) {}
  const explicitInputMode = hostInputMode;
  if (explicitInputMode) document.body.dataset.inputModeOverride = explicitInputMode;
  const primaryPointerIsTouch = matchMedia('(pointer: coarse)').matches
    && !matchMedia('(pointer: fine)').matches;
  let inputMode = explicitInputMode || (
    primaryPointerIsTouch ? (storedInputMode || 'touch') : 'desktop'
  );
  const setInputMode = (mode) => {
    inputMode = explicitInputMode || mode;
    document.body.dataset.inputMode = inputMode;
  };
  let engineReady = false;
  let loadTimedOut = false;
  setInputMode(inputMode);
  let stickPointerId = null;
  const validGraphicsTier = (tier) => tier === 'low' || tier === 'high' ? tier : null;
  const queryGraphicsTier = validGraphicsTier(
    new URLSearchParams(window.location.search).get('graphics'),
  );
  let storedGraphicsTier = null;
  try { storedGraphicsTier = validGraphicsTier(localStorage.getItem(GRAPHICS_KEY)); } catch (_) {}
  let graphicsTier = queryGraphicsTier || storedGraphicsTier || 'high';
  const weaponArtSources = Object.fromEntries(
    [...document.querySelectorAll('[data-weapon-art]')].map((image) => [image.dataset.weaponArt, image.src]),
  );
  const loadoutNames = {
    pulse: '脉冲炮', scatter: '散射炮', missile: '追踪导弹', rail: '磁轨炮', plasma: '等离子炮',
    targeter: '猎手阵列', repair: '纳米修复', fabricator: '弹药织机', collector: '牵引收集器', aegis: '神盾投射器',
    balanced: '均衡核心', vector: '矢量核心', bastion: '堡垒核心', reactor: '反应堆核心', phantom: '幻影核心', dreadnought: '无畏核心',
  };
  // 主炮行为标签：与 WeaponCatalog.PRIMARY_WEAPON_BEHAVIORS 一一对应。
  // 选枪时先讲「怎么打」，避免装配台只堆伤害数字。
  const weaponBehaviors = {
    pulse: '常规直射', scatter: '扇形散射', missile: '追踪制导', rail: '贯穿',
    plasma: '范围爆破', ion: '干扰减速', beam: '贯穿', rotary: '常规直射',
  };
  // 战术设备主动技能名：与 WeaponCatalog.DEVICE_ABILITIES 一一对应。
  const deviceAbilities = {
    targeter: '火控锁定', repair: '应急抢修', fabricator: '能量灌注', collector: '牵引脉冲',
    aegis: '护盾过载', jammer: '全域干扰', overclock: '极限超频', decoy: '幻影诱饵',
  };
  const shipCatalog = {
    interceptor: { code: 'SF-09', name: '截击机', shield: 80, armor: 100, energy: 100 },
    scout: { code: 'SF-12', name: '侦察机', shield: 68, armor: 85, energy: 100 },
    fighter: { code: 'SF-21', name: '战斗机', shield: 80, armor: 105, energy: 100 },
    bomber: { code: 'SF-33', name: '轰炸机', shield: 96, armor: 135, energy: 115 },
    gunship: { code: 'SF-47', name: '炮艇', shield: 108, armor: 120, energy: 120 },
  };

  const defaults = { ship: 'interceptor', weapon: 'pulse', device: 'targeter', core: 'balanced' };
  let loadout = { ...defaults };
  try { loadout = { ...defaults, ...JSON.parse(localStorage.getItem(LOADOUT_KEY) || '{}') }; } catch (_) {}

  function setGraphicsTier(tier, persist = true) {
    graphicsTier = validGraphicsTier(tier) || 'high';
    document.body.dataset.graphicsTier = graphicsTier;
    document.querySelectorAll('[data-graphics-choice]').forEach((button) => {
      button.dataset.selected = button.dataset.graphicsChoice === graphicsTier ? 'true' : 'false';
      button.setAttribute('aria-pressed', button.dataset.selected);
    });
    if (persist) {
      try { localStorage.setItem(GRAPHICS_KEY, graphicsTier); } catch (_) {}
      window.dispatchEvent(new CustomEvent('spacefight:graphics-tier', {
        detail: { tier: graphicsTier },
      }));
    }
  }

  setGraphicsTier(graphicsTier, false);
  document.querySelectorAll('[data-graphics-choice]').forEach((button) => {
    button.addEventListener('click', () => setGraphicsTier(button.dataset.graphicsChoice));
  });

  function updateOrientationState() {
    const blocked = inputMode === 'touch' && window.innerHeight > window.innerWidth;
    document.body.dataset.orientationBlocked = blocked ? 'true' : 'false';
    if (blocked) resetStick();
  }

  function updateShipUi() {
    const validShip = shipCatalog[loadout.ship] ? loadout.ship : 'interceptor';
    const ship = shipCatalog[validShip];
    setText('CraftCode', ship.code);
    setText('CraftRole', ship.name);
    setText('CraftShield', ship.shield);
    setText('CraftArmor', ship.armor);
    setText('CraftEnergy', ship.energy);
    document.querySelectorAll('[data-stat]').forEach((track) => {
      const value = Number(ship[track.dataset.stat]) || 0;
      track.style.setProperty('--fill', `${Math.max(6, Math.min(100, value / 1.35))}%`);
    });
    document.querySelectorAll('[data-ship-choice]').forEach((button) => {
      const selected = button.dataset.shipChoice === validShip;
      button.dataset.selected = selected ? 'true' : 'false';
      button.setAttribute('aria-pressed', String(selected));
    });
    document.body.dataset.loadoutShip = validShip;
    if (launchStatus && engineReady) launchStatus.textContent = `${ship.code} 已就绪`;
  }

  function updateLoadoutUi() {
    document.querySelectorAll('[data-loadout-slot]').forEach((button) => {
      button.dataset.selected = loadout[button.dataset.loadoutSlot] === button.dataset.loadoutValue ? 'true' : 'false';
    });
    const summary = `${loadoutNames[loadout.weapon]} / ${loadoutNames[loadout.device]} / ${loadoutNames[loadout.core]}`;
    const behaviorLabel = weaponBehaviors[loadout.weapon] || weaponBehaviors.pulse;
    setText('LoadoutSummary', summary);
    setText('LoadoutDetail', `${summary}　·　主炮打法 ${behaviorLabel}`);
    setText('AbilityName', deviceAbilities[loadout.device] || deviceAbilities.targeter);
    setText('WeaponName', loadoutNames[loadout.weapon]);
    const weaponArt = document.getElementById('WeaponArt');
    if (weaponArt && weaponArtSources[loadout.weapon]) {
      weaponArt.src = weaponArtSources[loadout.weapon];
    }
    updateShipUi();
    document.body.dataset.loadoutWeapon = loadout.weapon;
    document.body.dataset.loadoutDevice = loadout.device;
    document.body.dataset.loadoutCore = loadout.core;
  }

  function publishLoadout() {
    localStorage.setItem(LOADOUT_KEY, JSON.stringify(loadout));
    updateLoadoutUi();
    window.dispatchEvent(new CustomEvent('spacefight:loadout-change', { detail: { ...loadout } }));
  }

  updateLoadoutUi();
  updateOrientationState();
  window.addEventListener('resize', updateOrientationState);
  window.addEventListener('orientationchange', updateOrientationState);
  window.addEventListener('resize', scheduleViewportLayout);
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', scheduleViewportLayout);
    window.visualViewport.addEventListener('scroll', scheduleViewportLayout);
  }
  document.querySelectorAll('[data-ship-choice]').forEach((button) => {
    button.addEventListener('click', () => {
      loadout = { ...loadout, ship: button.dataset.shipChoice };
      updateLoadoutUi();
      if (document.body.dataset.playing !== 'true') {
        window.dispatchEvent(new CustomEvent('spacefight:loadout-change', { detail: { ...loadout } }));
      }
    });
  });
  applyViewportLayout();
  document.querySelectorAll('[data-loadout-slot]').forEach((button) => {
    button.addEventListener('click', () => {
      loadout = { ...loadout, [button.dataset.loadoutSlot]: button.dataset.loadoutValue };
      updateLoadoutUi();
    });
  });
  // 面板开合统一走这两个函数：dataset 控制显示，aria-hidden 同步给辅助技术；
  // 打开一个必须关掉另一个，进战斗/退出全屏一律 closePanels()，否则两个
  // position:fixed inset:0 的不透明层会盖在战斗 HUD 上（z 46/50 > HUD 8）。
  function setLoadoutOpen(open) {
    document.body.dataset.loadoutOpen = String(open);
    document.getElementById('LoadoutPanel')?.setAttribute('aria-hidden', String(!open));
  }
  function setSettingsOpen(open) {
    document.body.dataset.settingsOpen = String(open);
    document.getElementById('SettingsPanel')?.setAttribute('aria-hidden', String(!open));
  }
  function closePanels() {
    setLoadoutOpen(false);
    setSettingsOpen(false);
    setOutpostOpen(false);
  }
  loadoutOpen.addEventListener('click', () => { setSettingsOpen(false); setLoadoutOpen(true); });
  function leaveLoadout() {
    setLoadoutOpen(false);
    if (document.body.dataset.docked === 'true') setOutpostOpen(true);
  }
  loadoutClose.addEventListener('click', leaveLoadout);
  loadoutApply.addEventListener('click', () => { publishLoadout(); leaveLoadout(); });

  function updateStick(event) {
    if (!moveStick) return;
    const bounds = moveStick.getBoundingClientRect();
    const centerX = bounds.left + (bounds.width / 2);
    const centerY = bounds.top + (bounds.height / 2);
    const limit = bounds.width * 0.31;
    const rawX = event.clientX - centerX;
    const rawY = event.clientY - centerY;
    const distance = Math.hypot(rawX, rawY) || 1;
    const scale = Math.min(1, limit / distance);
    moveStick.style.setProperty('--stick-x', `${rawX * scale}px`);
    moveStick.style.setProperty('--stick-y', `${rawY * scale}px`);
  }

  function resetStick() {
    stickPointerId = null;
    if (!moveStick) return;
    moveStick.dataset.active = 'false';
    moveStick.style.setProperty('--stick-x', '0px');
    moveStick.style.setProperty('--stick-y', '0px');
  }

  canvas.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'mouse') {
      setInputMode('desktop');
      resetStick();
      updateOrientationState();
      return;
    }
    if (event.pointerType !== 'touch' && event.pointerType !== 'pen') return;
    setInputMode('touch');
    updateOrientationState();
    if (inputMode !== 'touch') return;
    if (stickPointerId === null && event.clientX <= window.innerWidth * 0.42) {
      stickPointerId = event.pointerId;
      moveStick.dataset.active = 'true';
      updateStick(event);
    }
  });
  canvas.addEventListener('pointermove', (event) => {
    if (event.pointerId === stickPointerId) updateStick(event);
  });
  canvas.addEventListener('pointerup', (event) => {
    if (event.pointerId === stickPointerId) resetStick();
  });
  canvas.addEventListener('pointercancel', (event) => {
    if (event.pointerId === stickPointerId) resetStick();
  });
  window.addEventListener('blur', resetStick);

  function markEngineReady() {
    engineReady = true;
    loadTimedOut = false;
    document.body.dataset.engineReady = 'true';
    launch.disabled = false;
    const tutorialStart = document.getElementById('TutorialStart');
    if (tutorialStart) tutorialStart.disabled = false;
    launchStatus.textContent = `${shipCatalog[loadout.ship]?.code || 'SF-09'} 已就绪`;
    launchLabel.textContent = '进入战斗';
  }

  // 引擎启动看门狗分两级：
  //   18 秒：只是「加载偏慢」，提示玩家别急，绝不能在这时判死——慢设备上引擎常常
  //         正好在这前后起来，早判失败会让玩家看到「未完成加载」却其实马上能玩。
  //  120 秒：确实起不来，才判失败并给出重载入口。
  function markEngineSlow() {
    if (engineReady) return;
    document.body.dataset.engineSlow = 'true';
    launchStatus.textContent = '战斗核心加载较慢，请稍候…';
  }

  function markEngineFailed() {
    if (engineReady) return;
    loadTimedOut = true;
    document.body.dataset.engineReady = 'error';
    document.body.dataset.engineSlow = 'false';
    launch.disabled = false;
    const tutorialStart = document.getElementById('TutorialStart');
    if (tutorialStart) tutorialStart.disabled = false;
    launchStatus.textContent = '战斗核心未完成加载';
    launchLabel.textContent = '重新加载';
  }

  window.addEventListener('spacefight:engine-ready', markEngineReady);
  window.addEventListener('spacefight:engine-error', markEngineFailed);
  window.setTimeout(markEngineSlow, 18000);
  window.setTimeout(markEngineFailed, 120000);

  function setText(id, value) {
    const element = document.getElementById(id);
    if (element) element.textContent = String(value);
  }

  function setBar(id, value, maximum) {
    const element = document.getElementById(id);
    if (!element) return;
    const percent = Math.max(0, Math.min(100, (Number(value) / maximum) * 100));
    element.style.width = `${percent}%`;
  }

  async function requestFlightSurface(fullscreen = false) {
    canvas.focus();
    try {
      if (fullscreen && !document.fullscreenElement && root.requestFullscreen) {
        await root.requestFullscreen({ navigationUI: 'hide' });
      }
    } catch (_) {
      // Installed apps and some browsers may already own the full viewport.
    }
    try {
      if (screen.orientation && screen.orientation.lock) {
        await screen.orientation.lock('landscape');
      }
    } catch (_) {
      // The portrait gate remains visible when orientation lock is unavailable.
    }
    try {
      if (matchMedia('(pointer: fine)').matches && canvas.requestPointerLock) {
        await canvas.requestPointerLock();
      }
    } catch (_) {
      // Clicking the canvas retries pointer lock when the browser requires it.
    }
    canvas.focus();
  }

  async function enterCombat() {
    if (document.body.dataset.orientationBlocked === 'true') return;
    if (!engineReady) {
      if (loadTimedOut) window.location.reload();
      return;
    }
    closePanels();
    publishLoadout();
    document.body.dataset.playing = 'true';
    document.body.dataset.paused = 'false';
    window.dispatchEvent(new CustomEvent('spacefight:fullscreen-enter'));
    await requestFlightSurface(true);
  }

  async function resumeCombat() {
    closePanels();
    window.dispatchEvent(new CustomEvent('spacefight:toggle-pause'));
    await requestFlightSurface();
  }

  launch.addEventListener('click', enterCombat);
  resume.addEventListener('click', resumeCombat);
  document.getElementById('LeaveBattle')?.addEventListener('click', () => {
    document.body.dataset.playing = 'false';
    document.body.dataset.paused = 'false';
    closePanels();
    if (document.pointerLockElement === canvas) document.exitPointerLock?.();
    if (document.fullscreenElement) void document.exitFullscreen?.()?.catch(() => {});
    window.dispatchEvent(new CustomEvent('spacefight:fullscreen-exit'));
  });
  restart.addEventListener('click', async () => {
    closePanels();
    window.dispatchEvent(new CustomEvent('spacefight:restart'));
    document.body.dataset.mission = 'active';
    await requestFlightSurface();
  });

  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement && document.body.dataset.playing === 'true'
      && document.body.dataset.docked !== 'true') {
      window.dispatchEvent(new CustomEvent('spacefight:pause'));
    }
  });

  document.addEventListener('pointerlockchange', () => {
    document.body.dataset.pointerLocked = document.pointerLockElement === canvas ? 'true' : 'false';
  });

  window.addEventListener('spacefight:combat-state', (event) => {
    const state = event.detail || {};
    setText('HealthValue', Math.round(state.health || 0));
    setText('ShieldValue', Math.round(state.shield || 0));
    setText('EnergyValue', Math.round(state.energy || 0));
    setText('KillValue', state.kills || 0);
    setText('WaveValue', state.wave || 1);
    setText('SectorValue', state.sectorName || '碎光航道');
    setText('EventValue', state.eventName || '敌袭预警');
    setText('CameraValue', state.cameraMode === 'cockpit' ? '驾驶舱' : '追尾');
    const objective = state.objective;
    const progress = Math.floor(objective?.progress || 0);
    const target = objective?.target || 0;
    const objectiveText = {
      collect: `回收货箱 ${progress}/${target} · 剩余敌机 ${objective?.remainingHostiles || 0}`,
      survive: `还需坚守 ${Math.ceil(Math.max(0, target - (objective?.progress || 0)))} 秒`,
      defense: `防区坚守 ${progress}/${target} 秒`,
      escort: `护航进度 ${progress}% · 运输船 ${Math.round(objective?.escortHealth || 0)}%`,
      hunt: `精英目标 ${progress}/${target}`,
      eliminate: `击毁敌机 ${progress}/${target}`,
    };
    setText('MissionLabel', state.missionStatus === 'complete' ? '返航完成'
      : state.missionStatus === 'failed' ? '战机失联' : objectiveText[objective?.type] || '清除航道威胁');
    setBar('HealthBar', state.health || 0, state.maxHealth || 100);
    setBar('ShieldBar', state.shield || 0, state.maxShield || 80);
    setBar('EnergyBar', state.energy || 0, state.maxEnergy || 100);
    document.body.dataset.paused = state.paused ? 'true' : 'false';
    document.body.dataset.mission = state.missionStatus || 'active';
    if (state.paused && document.pointerLockElement === canvas) document.exitPointerLock?.();
    const nav = state.navigation;
    if (Number.isFinite(nav?.outpostRange)) {
      setText('OutpostRange', `前哨 · ${Math.round(nav.outpostRange)} 米`);
    }
    if (dockAction) dockAction.hidden = !nav?.canDock || state.missionStatus !== 'active';
    const ability = state.deviceAbility;
    if (ability) {
      setText('AbilityName', deviceAbilities[ability.id] || ability.id);
      const phase = ability.active ? '生效中' : ability.ready ? '就绪' : '冷却';
      const seconds = ability.active ? ability.remaining : ability.cooldownRemaining;
      setText('AbilityState', seconds > 0 ? `${phase} ${seconds.toFixed(1)}s` : phase);
      document.body.dataset.abilityState = ability.active ? 'active' : ability.ready ? 'ready' : 'cooldown';
    }
  });
  // 折叠屏 / 三折叠 / 阔折叠 / 双屏：宽高比会在不重载页面的情况下突变，
  // 所以每次尺寸变化都重新求值，绝不把首次 orientation 当成永久状态。
  function applyViewportLayout() {
    const width = window.innerWidth || 1280;
    const height = window.innerHeight || 720;
    const shortEdge = Math.min(width, height);
    const longEdge = Math.max(width, height);
    const aspect = longEdge / Math.max(1, shortEdge);
    let segments = 0;
    try {
      segments = typeof window.getWindowSegments === 'function'
        ? window.getWindowSegments().length : 0;
    } catch (_) {}
    const ua = (typeof navigator !== 'undefined' && navigator.userAgent
      ? navigator.userAgent : '').toLowerCase();
    let form = 'phone';
    if (segments >= 2 || ua.includes('surface duo')) form = 'dual-screen';
    else if (ua.includes('mate xt') || ua.includes('tri-fold')) {
      form = aspect < 1.22 ? 'tri-fold-dual' : aspect < 1.75 ? 'tri-fold-triple' : 'tri-fold-single';
    } else if ((ua.includes('pura x') || ua.includes('wide-fold')) && aspect < 1.3) form = 'wide-fold';
    // 桌面端不按「触点数量」判形态：带触控的笔记本/触屏一体机会被误判成平板，
    // 桌面版布局跟着走偏。指针类型一律用 (pointer: coarse/fine) 判定。
    else if (ua.includes('ipad')) form = 'tablet';
    else if (ua.includes('iphone') || ua.includes('ipod')) form = 'iphone';
    else if (aspect >= 2.4) form = 'fold-closed';
    else if (shortEdge >= 700 && aspect >= 1.2 && aspect <= 1.55) form = 'fold-open';
    else if (shortEdge >= 760 && aspect <= 1.7) form = 'tablet';

    const aspectClass = aspect < 1.16 ? 'square'
      : aspect < 1.62 ? 'standard' : aspect < 2.05 ? 'wide'
        : aspect < 2.65 ? 'ultrawide' : 'tall';
    const columns = shortEdge < 560 ? 1 : shortEdge < 900 ? 2 : 3;
    const hudScale = Math.min(1.12, Math.max(0.82, 0.82 + (shortEdge - 480) / 2600));
    const contentMax = Math.round(Math.min(1680, Math.max(720, shortEdge * 1.9)));
    const seam = form === 'dual-screen' ? 34 : 0;
    const letterboxY = aspect < 1.18 ? 5.5 : aspect > 2.5 ? 3.5 : 0;

    const setCssVar = (name, value) => {
      if (root && root.style && typeof root.style.setProperty === 'function') {
        root.style.setProperty(name, value);
      }
    };
    setCssVar('--sf-columns', String(columns));
    setCssVar('--sf-hud-scale', hudScale.toFixed(3));
    setCssVar('--sf-content-max', `${contentMax}px`);
    setCssVar('--sf-seam', `${seam}px`);
    setCssVar('--sf-letterbox-y', `${letterboxY}vh`);
    document.body.dataset.formFactor = form;
    document.body.dataset.aspectClass = aspectClass;
    if (typeof CustomEvent === 'function' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new CustomEvent('spacefight:viewport-layout', {
        detail: { formFactor: form, aspectClass, aspect, columns, hudScale, seamInset: seam },
      }));
    }
  }

  let viewportFrame = 0;
  function scheduleViewportLayout() {
    if (viewportFrame) return;
    if (typeof requestAnimationFrame !== 'function') {
      applyViewportLayout();
      return;
    }
    viewportFrame = requestAnimationFrame(() => {
      viewportFrame = 0;
      applyViewportLayout();
    });
  }


  /* 设置面板 / 新手教学关 / 星港券结算提示（本轮新增） */
  const INPUT_KEY = 'spacefight.input.v1';
  const settingsOpenButton = document.getElementById('SettingsOpen');
  const settingsCloseButton = document.getElementById('SettingsClose');
  const tutorialStartButton = document.getElementById('TutorialStart');
  const tutorialHint = document.getElementById('TutorialHint');
  const tutorialStep = document.getElementById('TutorialStep');
  const tutorialText = document.getElementById('TutorialText');
  const ticketToast = document.getElementById('TicketToast');
  const TUTORIAL_HINTS = {
    'tutorial.move': '拖动移动杆推进与横移',
    'tutorial.target': '击落训练靶机',
    'tutorial.pickup': '飞近发光物资并回收',
    'tutorial.return': '轻点返航，回前哨站看星港券结算',
  };

  function readSettings() {
    try {
      const raw = JSON.parse(localStorage.getItem(INPUT_KEY) || '{}');
      return {
        sensitivity: Number(raw.sensitivity) || 1,
        invertY: raw.invertY === true,
        leftHanded: raw.leftHanded === true,
        controlScale: Number(raw.controlScale) || 1,
      };
    } catch (_) {
      return { sensitivity: 1, invertY: false, leftHanded: false, controlScale: 1 };
    }
  }

  function writeSettings(next) {
    try { localStorage.setItem(INPUT_KEY, JSON.stringify(next)); } catch (_) {}
    window.dispatchEvent(new CustomEvent('spacefight:input-settings', { detail: next }));
  }

  function syncSettingsUi() {
    const settings = readSettings();
    const sensitivity = document.getElementById('SettingsSensitivity');
    const scale = document.getElementById('SettingsControlScale');
    if (sensitivity) sensitivity.value = String(settings.sensitivity);
    if (scale) scale.value = String(settings.controlScale);
    const sensitivityValue = document.getElementById('SettingsSensitivityValue');
    const scaleValue = document.getElementById('SettingsControlScaleValue');
    if (sensitivityValue) sensitivityValue.textContent = settings.sensitivity.toFixed(2);
    if (scaleValue) scaleValue.textContent = `${Math.round(settings.controlScale * 100)}%`;
    document.querySelectorAll('[data-settings-toggle]').forEach((button) => {
      const on = settings[button.dataset.settingsToggle] === true;
      button.textContent = on ? '开启' : '关闭';
      button.setAttribute('aria-pressed', String(on));
      button.dataset.selected = String(on);
    });
    document.querySelectorAll('[data-settings-graphics]').forEach((button) => {
      const selected = button.dataset.settingsGraphics === graphicsTier;
      button.dataset.selected = String(selected);
      button.setAttribute('aria-pressed', String(selected));
    });
  }

  settingsOpenButton?.addEventListener('click', () => {
    setLoadoutOpen(false);
    setSettingsOpen(true);
    syncSettingsUi();

  // 输入调试读数：游戏侧（InputRouter）在 body[data-input-debug="true"] 时派发
  // spacefight:input-debug；壳里没有接收端就等于网页版看不到任何输入反馈。
  const inputDebugEl = document.getElementById('InputDebug');
  if (inputDebugEl && /(^|[?&])input-debug=1/.test(window.location.search)) {
    document.body.dataset.inputDebug = 'true';
    inputDebugEl.hidden = false;
  }
  window.addEventListener('spacefight:input-debug', (event) => {
    if (!inputDebugEl) return;
    inputDebugEl.hidden = false;
    const state = event.detail || {};
    inputDebugEl.textContent = Object.entries(state)
      .map(([key, value]) => key + ': ' + (typeof value === 'number' ? value.toFixed(2) : value))
      .join('  ');
  });
  });
  settingsCloseButton?.addEventListener('click', () => { setSettingsOpen(false); });
  document.querySelectorAll('[data-settings-graphics]').forEach((button) => {
    button.addEventListener('click', () => { setGraphicsTier(button.dataset.settingsGraphics); syncSettingsUi(); });
  });
  document.querySelectorAll('[data-settings-toggle]').forEach((button) => {
    button.addEventListener('click', () => {
      const settings = readSettings();
      settings[button.dataset.settingsToggle] = !settings[button.dataset.settingsToggle];
      writeSettings(settings);
      syncSettingsUi();

  // 输入调试读数：游戏侧（InputRouter）在 body[data-input-debug="true"] 时派发
  // spacefight:input-debug；壳里没有接收端就等于网页版看不到任何输入反馈。
  const inputDebugEl = document.getElementById('InputDebug');
  if (inputDebugEl && /(^|[?&])input-debug=1/.test(window.location.search)) {
    document.body.dataset.inputDebug = 'true';
    inputDebugEl.hidden = false;
  }
  window.addEventListener('spacefight:input-debug', (event) => {
    if (!inputDebugEl) return;
    inputDebugEl.hidden = false;
    const state = event.detail || {};
    inputDebugEl.textContent = Object.entries(state)
      .map(([key, value]) => key + ': ' + (typeof value === 'number' ? value.toFixed(2) : value))
      .join('  ');
  });
    });
  });
  for (const [id, key] of [['SettingsSensitivity', 'sensitivity'], ['SettingsControlScale', 'controlScale']]) {
    document.getElementById(id)?.addEventListener('input', (event) => {
      const settings = readSettings();
      settings[key] = Number(event.target.value);
      writeSettings(settings);
      syncSettingsUi();

  // 输入调试读数：游戏侧（InputRouter）在 body[data-input-debug="true"] 时派发
  // spacefight:input-debug；壳里没有接收端就等于网页版看不到任何输入反馈。
  const inputDebugEl = document.getElementById('InputDebug');
  if (inputDebugEl && /(^|[?&])input-debug=1/.test(window.location.search)) {
    document.body.dataset.inputDebug = 'true';
    inputDebugEl.hidden = false;
  }
  window.addEventListener('spacefight:input-debug', (event) => {
    if (!inputDebugEl) return;
    inputDebugEl.hidden = false;
    const state = event.detail || {};
    inputDebugEl.textContent = Object.entries(state)
      .map(([key, value]) => key + ': ' + (typeof value === 'number' ? value.toFixed(2) : value))
      .join('  ');
  });
    });
  }
  tutorialStartButton?.addEventListener('click', () => {
    // 引擎未就绪时 enterCombat() 会直接 return；此时绝不能先切任务或关面板，
    // 否则玩家看到「点了没反应」，引擎侧却已重建仿真并进入教学关。
    if (!engineReady) {
      if (loadTimedOut) window.location.reload();
      return;
    }
    closePanels();
    document.body.dataset.missionPreset = 'tutorial';
    // 从设置面板进入不经过 LaunchButton 的 capture 监听，必须显式同步预设，
    // 否则只会切成 tutorial 关卡而不会开启四步引导。
    window.dispatchEvent(new CustomEvent('spacefight:mission-change'));
    enterCombat();
  });
  /* 高危悬赏开关：下单押 150 券，撤离成功收益 ×1.8，失败只损失 70%（安全箱保底）。 */
  const bountyToggle = document.getElementById('BountyToggle');
  let bountyOn = false;
  bountyToggle?.addEventListener('click', () => {
    if (!engineReady) return;
    bountyOn = !bountyOn;
    const stake = bountyOn ? Number(bountyToggle.dataset.stake || 150) : 0;
    window.dispatchEvent(new CustomEvent('spacefight:bounty-order', { detail: { stake } }));
    bountyToggle.setAttribute('aria-pressed', bountyOn ? 'true' : 'false');
    bountyToggle.textContent = bountyOn ? '高危悬赏 · 已下单' : '高危悬赏 · 关闭';
  });
  window.addEventListener('spacefight:bounty-ordered', (event) => {
    // 引擎确认落单后才锁定 UI；余额不足时引擎不派发此事件，按钮保持原状。
    bountyOn = true;
    if (bountyToggle) {
      bountyToggle.setAttribute('aria-pressed', 'true');
      bountyToggle.textContent = '高危悬赏 · 已下单';
    }
  });
  /* capture 阶段先于原 enterCombat 冒泡监听：每次出击前把浏览器里的任务预设同步进仿真。 */
  launch.addEventListener('click', () => {
    syncMissionChoice();
    window.dispatchEvent(new CustomEvent('spacefight:mission-change'));
  }, true);
  window.addEventListener('spacefight:tutorial-step', (event) => {
    const state = event.detail || {};
    if (state.clear || state.complete) {
      if (tutorialHint) tutorialHint.hidden = true;
      /* 教学关走完后，下次出击自动回到常规任务。 */
      if (state.complete) document.body.dataset.missionPreset = 'salvage';
      return;
    }
    if (!tutorialHint) return;
    tutorialHint.hidden = false;
    if (tutorialStep) tutorialStep.textContent = `第 ${state.current}/${state.total} 步`;
    if (tutorialText) tutorialText.textContent = TUTORIAL_HINTS[state.key] || '';
  });
  window.addEventListener('spacefight:tickets-awarded', (event) => {
    const state = event.detail || {};
    if (!ticketToast || !(state.amount > 0)) return;
    ticketToast.textContent = `本趟结算  +${state.amount} 星港券（货值 ${state.cargoValue || 0} · 击落 ${state.kills || 0}）`;
    ticketToast.hidden = false;
    window.setTimeout(() => { ticketToast.hidden = true; }, 4200);
  });

  /* 前哨站机库舱内：把返航带回的货舱按类别/稀有度落进台账，不再只弹一个结算 toast。 */
  const outpostPanel = document.getElementById('OutpostPanel');
  const outpostCargoList = document.getElementById('OutpostCargoList');
  const outpostSettlement = document.getElementById('OutpostSettlement');
  const outpostVitals = document.getElementById('OutpostVitals');
  const dockAction = document.getElementById('DockAction');
  dockAction?.addEventListener('click', () => window.dispatchEvent(new CustomEvent('spacefight:dock-request')));
  const CARGO_LABELS = { equipment: '装备', material: '材料', currency: '通货', intel: '情报', cosmetic: '外观' };
  const RARITY_LABELS = { common: '普通', uncommon: '优良', rare: '稀有', epic: '史诗' };

  function setOutpostOpen(open) {
    if (open && document.pointerLockElement === canvas) document.exitPointerLock?.();
    document.body.dataset.outpostOpen = String(open);
    // 直接查 DOM：closePanels 可能在脚本初始化早期被调到，别依赖末尾的 const。
    document.getElementById('OutpostPanel')?.setAttribute('aria-hidden', String(!open));
  }

  function fillOutpost(state) {
    const items = (state.cargo && state.cargo.items) || [];
    const groups = new Map();
    for (const item of items) {
      const key = item.category || 'material';
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(item);
    }
    if (!outpostCargoList) return;
    if (groups.size === 0) {
      outpostCargoList.innerHTML = '<p class="outpost-empty">本趟没有回收物资</p>';
    } else {
      outpostCargoList.innerHTML = [...groups.entries()].map(([category, list]) => {
        const best = list.reduce((acc, item) => {
          const order = ['common', 'uncommon', 'rare', 'epic'];
          return order.indexOf(item.rarity) > order.indexOf(acc) ? item.rarity : acc;
        }, 'common');
        return `<div class="outpost-cargo-row"><b>${CARGO_LABELS[category] || category}</b>` +
          `<small>${list.length} 件 · ${RARITY_LABELS[best] || best}</small></div>`;
      }).join('');
    }
    const player = state.player || {};
    if (outpostVitals) {
      outpostVitals.textContent = `装甲 ${Math.round(player.health || 0)} / ${Math.round(player.maxHealth || 0)}　` +
        `护盾 ${Math.round(player.shield || 0)}　能量 ${Math.round(player.energy || 0)}`;
    }
  }

  window.addEventListener('spacefight:outpost-entered', (event) => {
    const mechanicStatus = document.getElementById('OutpostMechanicStatus');
    if (mechanicStatus) mechanicStatus.textContent = 'R-7 有一条货箱搜救委托。';
    // 停靠状态：前哨面板开着时玩家在港内，飞行输入不该生效。
    document.body.dataset.docked = 'true';
    fillOutpost(event.detail || {});
    setOutpostOpen(true);
  });
  window.addEventListener('spacefight:tickets-awarded', (event) => {
    const state = event.detail || {};
    if (!outpostSettlement) return;
    outpostSettlement.hidden = false;
    outpostSettlement.textContent = `本趟结算  +${state.amount || 0} 星港券　·　货值 ${state.cargoValue || 0}　·　击落 ${state.kills || 0}`;
  });
  document.getElementById('OutpostMechanic')?.addEventListener('click', () => {
    window.dispatchEvent(new CustomEvent('spacefight:mechanic-briefing'));
  });
  window.addEventListener('spacefight:mechanic-briefed', (event) => {
    const status = document.getElementById('OutpostMechanicStatus');
    if (status) status.textContent = event.detail?.message || '';
  });
  // 前哨面板 → 装配台：和原生 HUD 的「进入装配台」一致，装配完再回前哨。
  document.getElementById('OutpostLoadout')?.addEventListener('click', () => {
    setOutpostOpen(false);
    setLoadoutOpen(true);
  });
  document.getElementById('OutpostUndock')?.addEventListener('click', async () => {
    setOutpostOpen(false);
    // 离港 = 解除停靠：先落状态，再重新进入飞行画面（与 enterCombat 同一套流程）。
    document.body.dataset.docked = 'false';
    window.dispatchEvent(new CustomEvent('spacefight:outpost-exit'));
    await requestFlightSurface();
    window.dispatchEvent(new CustomEvent('spacefight:fullscreen-enter'));
  });
  syncSettingsUi();

(() => {
  const panel = document.getElementById('FreightBench');
  if (!panel) return;
  const goods = ['能量电池', '维修包', '护盾包', '装备箱', '合金', '数据核心'];
  const orders = [[2,3,4,5,6,7], [3,4,5,6,8,9], [1,3,4,6,7,9]];
  const targets = [7, 9, 10];
  let order = 0, slots = Array(6).fill(0), shipped = false;
  const bins = ['待装', '左舱', '右舱'];
  const crates = [...panel.querySelectorAll('[data-crate]')];
  const submit = panel.querySelector('[data-dispatch]');
  const status = panel.querySelector('output');
  function render() {
    const weights = orders[order], target = targets[order];
    const sum = side => slots.reduce((total, s, i) => total + (s === side ? weights[i] : 0), 0);
    const left = sum(1), right = sum(2);
    panel.querySelector('h3').textContent = '货运配平 · ' + ['前哨补给','机库抢修','深空接驳'][order];
    crates.forEach((b,i) => {
      b.querySelector('span').textContent = goods[i] + ' · ' + weights[i] + 't';
      b.querySelector('b').textContent = bins[slots[i]];
      b.dataset.side = slots[i]; b.disabled = shipped;
    });
    status.textContent = shipped ? '已放行 · 货单完成' : '左舱 ' + left + ' / ' + target + 't　右舱 ' + right + ' / ' + target + 't';
    submit.disabled = !shipped && (left !== target || right !== target);
    submit.textContent = shipped ? '接下一单' : '确认放行';
  }
  crates.forEach((b,i) => b.addEventListener('click', () => {
    if (!shipped) slots[i] = (slots[i]+1)%3;
    render();
  }));
  submit.addEventListener('click', () => {
    if (submit.disabled) return;
    if (shipped) { order = (order+1)%orders.length; slots.fill(0); shipped = false; }
    else shipped = true;
    render();
  });
  render();
})();

  // 输入调试读数：游戏侧（InputRouter）在 body[data-input-debug="true"] 时派发
  // spacefight:input-debug；壳里没有接收端就等于网页版看不到任何输入反馈。
  const inputDebugEl = document.getElementById('InputDebug');
  if (inputDebugEl && /(^|[?&])input-debug=1/.test(window.location.search)) {
    document.body.dataset.inputDebug = 'true';
    inputDebugEl.hidden = false;
  }
  window.addEventListener('spacefight:input-debug', (event) => {
    if (!inputDebugEl) return;
    inputDebugEl.hidden = false;
    const state = event.detail || {};
    inputDebugEl.textContent = Object.entries(state)
      .map(([key, value]) => key + ': ' + (typeof value === 'number' ? value.toFixed(2) : value))
      .join('  ');
  });

})();
