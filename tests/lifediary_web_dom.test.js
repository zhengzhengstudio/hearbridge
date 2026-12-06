const test = require('node:test');
const fs = require('fs');
const path = require('path');
const assert = require('node:assert/strict');
const { JSDOM } = require(path.join(process.env.HOME, 'node_modules', 'jsdom'));

const root = path.join(__dirname, '..', 'website', 'life.zhengzhengstudio.cn');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf-8');

function boot() {
  const errors = [];
  const dom = new JSDOM(html, {
    url: 'https://life.zhengzhengstudio.cn/index.html',
    runScripts: 'outside-only',
    pretendToBeVisual: true
  });
  const w = dom.window;
  w.crypto = w.crypto || { randomUUID: () => 'id-' + Math.random().toString(36).slice(2) };
  if (!w.crypto.randomUUID) w.crypto.randomUUID = () => 'id-' + Math.random().toString(36).slice(2);
  w.indexedDB = undefined; // 强制走 localStorage fallback
  w.addEventListener('error', e => errors.push(String(e.message)));
  const scripts = ['life-models.js','life-log.js','ledger.js','health.js','auth.js','store.js','life-log-store.js','shell.js','today.js'];
  for (const s of scripts) {
    try { w.eval(fs.readFileSync(path.join(root,'assets','js',s),'utf-8')); }
    catch(e){ errors.push(s+': '+e.message); }
  }
  return { w, dom, errors };
}

test('首页 dom 初始化与记录闭环', async () => {
  const { w, errors } = boot();
  assert.equal(errors.length, 0, 'boot errors: ' + errors.join(' | '));
  assert.ok(w.LifeLog && w.LifeLogStore && w.LifeLedger, '核心模块已挂载');

  const q = sel => w.document.querySelector(sel);
  const fire = (el, type) => el.dispatchEvent(new w.Event(type, { bubbles: true, cancelable: true }));

  // 添加计划
  q('[data-plan-form] input[name="title"]').value = '背单词20个';
  fire(q('[data-plan-form]'), 'submit');
  await new Promise(r => setTimeout(r, 60));
  assert.match(q('[data-plan-list]').textContent, /背单词20个/);

  // 添加课程
  q('[data-schedule-form] input[name="time"]').value = '09:00';
  q('[data-schedule-form] input[name="course"]').value = '英语';
  fire(q('[data-schedule-form]'), 'submit');
  await new Promise(r => setTimeout(r, 60));
  assert.match(q('[data-schedule-list]').textContent, /英语/);

  // 饮食花费联动账本
  q('[data-meal-form] input[name="meal"]').value = '午饭';
  q('[data-meal-form] input[name="cost"]').value = '18';
  fire(q('[data-meal-form]'), 'submit');
  await new Promise(r => setTimeout(r, 60));
  const ledger = JSON.parse(w.localStorage.getItem('lifediary:ledger:v1') || '[]');
  assert.equal(ledger.length, 1, '饮食花费生成一笔账');
  assert.equal(ledger[0].amount, 18);
  assert.equal(ledger[0].category, 'food');
  assert.match(ledger[0].note, /饮食/);

  // 回看时间线出现
  const recent = q('[data-recent-list]').textContent;
  assert.match(recent, /计划 1/);
  assert.match(recent, /饮食 1/);

  // 记录真正持久化到统一 key（不再按天一次性）
  const tools = JSON.parse(w.localStorage.getItem('lifediary_tools_v2') || '[]');
  assert.ok(tools.length >= 3, '统一记录至少 3 条');
  assert.ok(tools.every(r => r.id && r.kind && r.date), '每条记录结构完整');

  // 状态保存
  q('[data-discomfort]').value = '8';
  fire(q('[data-discomfort-save]'), 'click');
  await new Promise(r => setTimeout(r, 60));
  const states = JSON.parse(w.localStorage.getItem('lifediary_tools_v2') || '[]').filter(r=>r.kind==='state');
  assert.equal(states.length, 1);
  assert.equal(states[0].mood, 8);

});
