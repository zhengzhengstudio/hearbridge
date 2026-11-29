'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const vm = require('node:vm');
const {spawnSync} = require('node:child_process');

test('empty dock pays nothing; meaningful expeditions pay once; invalid values stay finite', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-economy-'));
  try {
    const source = path.resolve(__dirname, '../SpaceFight-Cocos/assets/scripts/core/PlayerEconomy.ts');
    const compiled = spawnSync('npx', ['--yes', '--package', 'typescript@4.9.5', 'tsc',
      '--target', 'ES2020', '--module', 'commonjs', '--skipLibCheck', '--outDir', dir, source], {encoding:'utf8'});
    // cc is supplied by Cocos at runtime; this isolated test supplies only storage.
    const js = path.join(dir, 'PlayerEconomy.js');
    assert(fs.existsSync(js), compiled.stdout + compiled.stderr);
    const data = new Map(), exports = {};
    vm.runInNewContext(fs.readFileSync(js, 'utf8'), {exports, require(name) {
      assert.equal(name,'cc');
      return {sys:{localStorage:{getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)}}};
    }});
    const start = exports.loadEconomy().starportTickets;
    assert.equal(exports.awardStarportTickets(0,'empty',0).starportTickets,start);
    assert.equal(exports.expeditionPayout(NaN,Infinity),0);
    assert.equal(exports.expeditionPayout(0,1),30);
    assert.equal(exports.awardStarportTickets(90,'cargo',0).starportTickets,start+45);
    assert.equal(exports.awardStarportTickets(90,'cargo',0).starportTickets,start+45);
  } finally { fs.rmSync(dir,{recursive:true,force:true}); }
});
