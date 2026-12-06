'use strict';

const { mkdtempSync, rmSync } = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { childExitCode } = require('./process-status.js');

const projectRoot = path.resolve(__dirname, '..');
const repositoryRoot = path.resolve(projectRoot, '..');
const outputRoot = mkdtempSync(path.join(os.tmpdir(), 'spacefight-cocos-core-'));
const compilerArguments = [
  '--yes',
  '--package',
  'typescript@4.9.5',
  'tsc',
  '--target',
  'ES2020',
  '--module',
  'commonjs',
  '--moduleResolution',
  'node',
  '--strict',
  '--skipLibCheck',
  '--lib',
  'ES2020,DOM',
  '--rootDir',
  path.join(projectRoot, 'assets', 'scripts'),
  '--outDir',
  outputRoot,
  path.join(projectRoot, 'assets', 'scripts', 'core', 'FlightCommand.ts'),
  path.join(projectRoot, 'assets', 'scripts', 'core', 'FlightAttitude.ts'),
  path.join(projectRoot, 'assets', 'scripts', 'core', 'FlightTuning.ts'),
  path.join(projectRoot, 'assets', 'scripts', 'core', 'ExpeditionDirector.ts'),
  path.join(projectRoot, 'assets', 'scripts', 'core', 'EnemyBehaviorSystem.ts'),
  path.join(projectRoot, 'assets', 'scripts', 'core', 'LootAndCargoSystem.ts'),
  path.join(projectRoot, 'assets', 'scripts', 'core', 'WeaponCatalog.ts'),
  path.join(projectRoot, 'assets', 'scripts', 'core', 'CombatSimulation.ts'),
  path.join(projectRoot, 'assets', 'scripts', 'core', 'StationSystem.ts'),
  path.join(projectRoot, 'assets', 'scripts', 'core', 'StationWalkSystem.ts'),
  path.join(projectRoot, 'assets', 'scripts', 'core', 'SortieReadiness.ts'),
  path.join(projectRoot, 'assets', 'scripts', 'core', 'PilotCareer.ts'),
  path.join(projectRoot, 'assets', 'scripts', 'core', 'WeaponSynergy.ts'),
  path.join(projectRoot, 'assets', 'scripts', 'core', 'CombatMomentum.ts'),
  path.join(projectRoot, 'assets', 'scripts', 'core', 'BoostFeel.ts'),
  path.join(projectRoot, 'assets', 'scripts', 'core', 'CoopSharedLoot.ts'),
  path.join(projectRoot, 'assets', 'scripts', 'core', 'ExtractionRules.ts'),
  path.join(projectRoot, 'assets', 'scripts', 'core', 'SquadTactics.ts'),
  path.join(projectRoot, 'assets', 'scripts', 'core', 'StationDispatch.ts'),
  path.join(projectRoot, 'assets', 'scripts', 'core', 'ContractLoop.ts'),
];

try {
  const compile = spawnSync('npx', compilerArguments, {
    cwd: projectRoot,
    encoding: 'utf8',
  });
  if (compile.status !== 0) {
    process.stderr.write(`${compile.stdout}${compile.stderr}`);
    process.exitCode = childExitCode(compile);
  } else {
    process.stdout.write('TypeScript 4.9.5 compatibility compile passed.\n');
    const tests = spawnSync(process.execPath, [
      '--test',
      path.join(repositoryRoot, 'tests', 'spacefight_cocos_simulation.test.js'),
      path.join(repositoryRoot, 'tests', 'spacefight_weapon_behavior.test.js'),
      path.join(repositoryRoot, 'tests', 'spacefight_device_ability.test.js'),
      path.join(repositoryRoot, 'tests', 'spacefight_station_system.test.js'),
      path.join(repositoryRoot, 'tests', 'spacefight_station_walk.test.js'),
      path.join(repositoryRoot, 'tests', 'spacefight_sortie_readiness.test.js'),
      path.join(repositoryRoot, 'tests', 'spacefight_pilot_career.test.js'),
      path.join(repositoryRoot, 'tests', 'spacefight_weapon_synergy.test.js'),
      path.join(repositoryRoot, 'tests', 'spacefight_combat_momentum.test.js'),
      path.join(repositoryRoot, 'tests', 'spacefight_boost_feel.test.js'),
      path.join(repositoryRoot, 'tests', 'spacefight_coop_shared_loot.test.js'),
      path.join(repositoryRoot, 'tests', 'spacefight_combat_engagement.test.js'),
      path.join(repositoryRoot, 'tests', 'spacefight_depth_systems.test.js'),
    ], {
      cwd: repositoryRoot,
      env: {
        ...process.env,
        SPACEFIGHT_COCOS_COMPILED_CORE: path.join(outputRoot, 'core'),
      },
      stdio: 'inherit',
    });
    process.exitCode = childExitCode(tests);
  }
} finally {
  rmSync(outputRoot, { recursive: true, force: true });
}
