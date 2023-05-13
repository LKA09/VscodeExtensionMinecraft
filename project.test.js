'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const p = require('./project');

test('names, reserved identifiers, paths, versions and packages', () => {
  assert.equal(p.validateName('Cabinet-Plugin'), undefined);
  assert.ok(p.validateName('../escape'));
  assert.ok(p.validateName('CON'));
  assert.equal(p.defaultPackage('class'), 'dev.example.classplugin');
  assert.equal(p.className('my-cool-plugin'), 'MyCoolPlugin');
  assert.equal(p.validatePackage('dev.example.good'), undefined);
  assert.ok(p.validatePackage('dev.class.bad'));
  assert.ok(p.validateVersion("1.19.4'; break"));
  assert.ok(p.validateApi("abc'"));
  assert.equal(p.validateRelease(17), undefined);
  assert.ok(p.validateRelease(26));
  assert.ok(p.validateVersion('1.20.1'));
  assert.deepEqual(p.PRESETS.map(p => p.release), [17, 17, 17]);
});

test('generate working project layout for every built-in preset', async () => {
  const prefix = path.join(os.tmpdir(), 'paperdev-test-');
  const parent = await fs.mkdtemp(prefix);
  try {
    for (const [i, preset] of p.PRESETS.entries()) {
      const name = 'Plugin-' + i;
      const input = { ...preset, name, packageName: 'dev.example.demo', jdkHome: '/example/jdk' };
      const target = await p.createProject(parent, input);
      assert.equal(target, path.join(parent, name));
      const read = rel => fs.readFile(path.join(target, rel), 'utf8');
      assert.match(await read('build.gradle'), /xyz.jpenilla.run-paper' version '2\.0\.1'/);
      assert.match(await read('build.gradle'), /apiVersion: '1\.19'/);
      assert.ok(await p.exists(path.join(target, '.paperdev-legacy.json')));
      assert.ok((await read('build.gradle')).includes("def paperApi = '" + preset.api + "'"));
      assert.ok((await read('build.gradle')).includes('options.release = ' + preset.release));
      assert.ok((await read('build.gradle')).includes('paper-api:${paperApi}'));
      assert.ok((await read('src/main/resources/plugin.yml')).includes("version: '${pluginVersion}'"));
      assert.ok((await read('src/main/resources/plugin.yml')).includes('main: dev.example.demo.Plugin' + i));
      assert.match(await read('src/main/java/dev/example/demo/Plugin' + i + '.java'), /extends JavaPlugin/);
      assert.match(await read('run/eula.txt'), /eula=false/);
      assert.match(await read('run/server.properties'), /server-ip=127.0.0.1/);
      assert.match(await read('config/dev-server.properties'), /server-port=25566/);
      const tasks = JSON.parse(await read('.vscode/tasks.json')).tasks;
      assert.equal(tasks.find(t => t.label === p.TASKS.build).group.isDefault, true);
      assert.equal(tasks.find(t => t.label === p.TASKS.debug).isBackground, true);
      const launch = JSON.parse(await read('.vscode/launch.json')).configurations;
      assert.equal(launch[0].preLaunchTask, p.TASKS.debug);
      assert.equal(launch[0].hostName, '127.0.0.1');
      assert.equal(JSON.parse(await read('.vscode/settings.json'))['java.import.gradle.java.home'], '/example/jdk');
      assert.match(await read('gradle/wrapper/gradle-wrapper.properties'), /gradle-8.0.2-bin.zip/);
      assert.ok((await fs.stat(path.join(target, 'gradle/wrapper/gradle-wrapper.jar'))).size > 10000);
      await assert.rejects(p.createProject(parent, input), /exist/i);
      assert.match(await read('run/eula.txt'), /eula=false/);
    }
  } finally {
    const root = path.resolve(os.tmpdir());
    const abs = path.resolve(parent);
    if (path.dirname(abs) === root && path.basename(abs).startsWith('paperdev-test-')) {
      await fs.rm(abs, { recursive: true, force: true });
    }
  }
});
