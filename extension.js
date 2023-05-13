'use strict';
const vscode = require('vscode');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const p = require('./project');

const commands = 'minecraftPaperDevLegacy.';
const EULA = 'https://www.minecraft.net/eula';

// 왼쪽 탐색기에 뜨는 Minecraft 메뉴
class ActionTree {
  getTreeItem(item) { return item; }
  getChildren() {
    const action = (label, suffix, icon, description) => {
      const item = new vscode.TreeItem(label, vscode.TreeItemCollapsibleState.None);
      item.command = { command: commands + suffix, title: label };
      item.iconPath = new vscode.ThemeIcon(icon);
      item.description = description;
      return item;
    };
    return [
      action('New Paper Plugin', 'create', 'new-folder', 'Java + Gradle'),
      action('Build JAR', 'build', 'package', 'Ctrl+Shift+B'),
      action('Run Test Server', 'run', 'play', '127.0.0.1:25566'),
      action('Debug Plugin', 'debug', 'debug-alt', 'F5'),
      action('Review Server EULA', 'eula', 'law', 'First run'),
      action('Open JAR Folder', 'output', 'folder-opened', 'build/libs')
    ];
  }
}

// 이름부터 저장 경로까지 받아서 프로젝트 생성
async function newProject(context) {
  const name = await vscode.window.showInputBox({
    title: 'New Minecraft Paper plugin', prompt: 'Plugin name (also the folder and JAR name)',
    value: 'MyPlugin', ignoreFocusOut: true, validateInput: p.validateName
  });
  if (!name) return;
  const packageName = await vscode.window.showInputBox({
    title: 'Java package', value: p.defaultPackage(name), prompt: 'Base package containing the main Java class',
    ignoreFocusOut: true, validateInput: p.validatePackage
  });
  if (!packageName) return;

  const preset = await vscode.window.showQuickPick(p.PRESETS,
    { title: 'Minecraft version', placeHolder: 'Select a Paper 1.19.x version', ignoreFocusOut: true });
  if (!preset) return;
  const { minecraft, api, release } = preset;

  const recent = context.globalState.get('lastParent');
  const initial = recent || vscode.workspace.workspaceFolders?.[0]?.uri.fsPath || os.homedir();
  const selected = await vscode.window.showOpenDialog({
    title: 'Select a parent folder for ' + name,
    canSelectFolders: true, canSelectFiles: false, canSelectMany: false,
    defaultUri: vscode.Uri.file(initial), openLabel: 'Create here'
  });
  if (!selected?.length) return;
  const parent = selected[0].fsPath;
  if (await p.exists(path.join(parent, name))) {
    vscode.window.showErrorMessage('A file or folder named ' + name + ' already exists. Nothing was changed.');
    return;
  }
  let jdk = await p.detectJdk(release, [vscode.workspace.getConfiguration('java').get('import.gradle.java.home')]);
  if (!jdk) {
    const response = await vscode.window.showWarningMessage('JDK ' + release + ' was not found. Select your JDK directory, or create the project and configure Java later.', 'Select JDK', 'Create anyway');
    if (!response) return;
    if (response === 'Select JDK') {
      const selectedJdk = await vscode.window.showOpenDialog({ title: 'Select JDK home containing bin/javac', canSelectFolders: true, canSelectFiles: false, canSelectMany: false });
      if (!selectedJdk?.length) return;
      const home = selectedJdk[0].fsPath;
      const version = await p.jdkVersion(home);
      if (!version || version !== release) throw new Error('Selected folder is not a suitable JDK ' + release + '.');
      jdk = { home, version };
    }
  }
  const target = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: 'Creating ' + name },
    () => p.createProject(parent, { name, packageName, minecraft, api, release, jdkHome: jdk?.home }));
  await context.globalState.update('lastParent', parent);
  vscode.window.showInformationMessage(name + ' created. First build downloads Gradle and Paper.');
  await vscode.commands.executeCommand('vscode.openFolder', vscode.Uri.file(target), { forceNewWindow: true });
}

// 현재 열린 폴더 중 이 확장으로 만든 프로젝트 찾기
async function chooseProject() {
  const matches = [];
  for (const folder of vscode.workspace.workspaceFolders || []) {
    const base = folder.uri.fsPath;
    if (await p.exists(path.join(base, '.paperdev-legacy.json'))) {
      matches.push(folder);
    }
  }
  if (!matches.length) {
    const choice = await vscode.window.showInformationMessage('Open a generated Paper project first, or create a new one.', 'New Paper Plugin');
    if (choice) await vscode.commands.executeCommand(commands + 'create');
    return;
  }
  if (matches.length === 1) return matches[0];
  return (await vscode.window.showQuickPick(matches.map(folder => ({ label: folder.name, description: folder.uri.fsPath, folder })), { title: 'Select Paper project' }))?.folder;
}

// EULA 동의는 사용자한테 직접 받아야 함. 자동으로 true 넣지 말것!!
async function ensureEula(folder) {
  const dir = path.join(folder.uri.fsPath, 'run');
  const file = path.join(dir, 'eula.txt');
  try {
    if (/^\s*eula\s*=\s*true\s*$/im.test(await fs.readFile(file, 'utf8'))) return true;
  } catch {}
  const choice = await vscode.window.showWarningMessage(
    'Before running a Minecraft server, read the Minecraft EULA. Select Accept only if you have read and agree to the terms.',
    { modal: true }, 'Open Minecraft EULA', 'I accept the EULA');
  if (choice === 'Open Minecraft EULA') {
    await vscode.env.openExternal(vscode.Uri.parse(EULA));
    return false;
  }
  if (choice !== 'I accept the EULA') return false;
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(file, '# Accepted by the user via Minecraft Paper Dev Legacy.\neula=true\n', 'utf8');
  return true;
}

// 이미 실행 중인 서버 있는지 확인하는거
function serverRunning() {
  return vscode.tasks.taskExecutions.some(e => [p.TASKS.run, p.TASKS.debug].includes(e.task.name));
}

async function runTask(folder, label) {
  const all = await vscode.tasks.fetchTasks();
  const task = all.find(t => t.name === label && t.scope && typeof t.scope === 'object' && t.scope.uri.toString() === folder.uri.toString()) ||
    (vscode.workspace.workspaceFolders?.length === 1 ? all.find(t => t.name === label) : undefined);
  if (!task) throw new Error('Cannot find task "' + label + '". Open .vscode/tasks.json and check workspace trust.');
  if (serverRunning() && label !== p.TASKS.build) {
    throw new Error('A Paper server task is already running. Type stop in its terminal before starting another.');
  }
  await vscode.tasks.executeTask(task);
}

// 확장 켜지면 명령어 등록
function activate(context) {
  const register = (id, handler) => context.subscriptions.push(vscode.commands.registerCommand(commands + id, async () => {
    try { await handler(); } catch (error) { vscode.window.showErrorMessage('Minecraft Paper Dev Legacy: ' + (error?.message || String(error))); }
  }));
  context.subscriptions.push(vscode.window.registerTreeDataProvider('minecraftPaperDevLegacy.panel', new ActionTree()));
  register('create', () => newProject(context));
  register('build', async () => { const folder = await chooseProject(); if (folder) await runTask(folder, p.TASKS.build); });
  register('run', async () => { const folder = await chooseProject(); if (folder && await ensureEula(folder)) await runTask(folder, p.TASKS.run); });
  register('debug', async () => {
    const folder = await chooseProject();
    if (!folder || !await ensureEula(folder)) return;
    if (serverRunning()) {
      throw new Error('Stop the existing server with stop in its terminal before debugging.');
    }
    if (!vscode.extensions.getExtension('vscjava.vscode-java-debug')) {
      throw new Error('Install Debugger for Java or Extension Pack for Java from the Extensions view.');
    }
    await vscode.debug.startDebugging(folder, p.DEBUG_CONFIG);
  });
  register('eula', async () => {
    const folder = await chooseProject();
    if (folder && await ensureEula(folder)) vscode.window.showInformationMessage('Minecraft server EULA accepted.');
  });
  register('output', async () => {
    const folder = await chooseProject();
    if (!folder) return;
    const target = path.join(folder.uri.fsPath, 'build', 'libs');
    if (!await p.exists(target)) { vscode.window.showInformationMessage('Build the project first to create build/libs.'); return; }
    await vscode.commands.executeCommand('revealFileInOS', vscode.Uri.file(target));
  });
}
function deactivate() {}
module.exports = { activate, deactivate };
