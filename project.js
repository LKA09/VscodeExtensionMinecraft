'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');

// 지원 버전 목록. paper-api랑 마크 버전 맞춰야 함!!
const PRESETS = ['1.19.4', '1.19.3', '1.19.2'].map(v => ({
  label: 'Paper ' + v, minecraft: v, api: v + '-R0.1-SNAPSHOT', release: 17
}));
const DEFAULT = PRESETS[0];
const RESERVED = new Set(('abstract assert boolean break byte case catch char class const continue default do double else enum extends final finally float for goto if implements import instanceof int interface long native new package private protected public return short static strictfp super switch synchronized this throw throws transient try void volatile while true false null _').split(' '));
const TASKS = {
  build: 'Paper: Build JAR',
  run: 'Paper: Run local server',
  debug: 'Paper: Start debug server'
};
const DEBUG_CONFIG = 'Paper: Build, start & debug';
// 이 파일들은 Gradle Wrapper 원본이라 함부로 건들지 말것.
const WRAPPER = ['gradlew', 'gradlew.bat', 'gradle/wrapper/gradle-wrapper.jar', 'gradle/wrapper/gradle-wrapper.properties', 'gradle/WRAPPER-LICENSE.txt', 'gradle/WRAPPER-NOTICE.txt'];

// 폴더명에 이상한 문자나 윈도우 예약 이름 들어오는거 방지
function validateName(name) {
  if (!/^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(name) || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(name)) {
    return 'Use 1-64 letters, numbers, underscore or hyphen, starting with a letter.';
  }
}
function validatePackage(name) {
  if (!name || name.length > 150 || name.split('.').some(s => !/^[a-z][a-z0-9_]*$/.test(s) || RESERVED.has(s))) {
    return 'Use a Java package such as dev.example.myplugin (lowercase, separated by dots).';
  }
}
function className(name) {
  return name.split(/[-_]+/).filter(Boolean).map(s => s[0].toUpperCase() + s.slice(1)).join('');
}
function defaultPackage(name) {
  let part = name.toLowerCase().replace(/[-_]+/g, '');
  if (RESERVED.has(part)) part += 'plugin';
  return 'dev.example.' + part;
}
function validateVersion(v) {
  return PRESETS.some(p => p.minecraft === v) ? undefined : 'Select Paper 1.19.2, 1.19.3 or 1.19.4.';
}
function validateApi(v) {
  return PRESETS.some(p => p.api === v) ? undefined : 'Select a supported Paper API version.';
}
function validateRelease(v) {
  return String(v) === '17' ? undefined : 'Use JDK 17 with Gradle 8.0.2.';
}
function assertValid(options) {
  for (const message of [validateName(options.name), validatePackage(options.packageName), validateVersion(options.minecraft),
    validateApi(options.api), validateRelease(options.release)]) {
    if (message) throw new Error(message);
  }
  if (!PRESETS.some(p => p.minecraft === options.minecraft && p.api === options.api)) {
    throw new Error('The Minecraft and Paper API versions must match.');
  }
  if (options.jdkHome && typeof options.jdkHome !== 'string') throw new Error('Invalid JDK path.');
}

async function exists(p) {
  try { await fs.access(p); return true; } catch { return false; }
}
async function jdkVersion(home) {
  if (!home || typeof home !== 'string') return null;
  try {
    const javac = path.join(home, 'bin', process.platform === 'win32' ? 'javac.exe' : 'javac');
    await fs.access(javac);
    const release = await fs.readFile(path.join(home, 'release'), 'utf8');
    const match = release.match(/^JAVA_VERSION="(\d+)/m);
    return match ? Number(match[1]) : null;
  } catch { return null; }
}
// JAVA_HOME, .jdks, 기본 설치 경로 뒤져서 자바 17 찾는 부분
async function detectJdk(required, preferred = []) {
  const roots = [path.join(os.homedir(), '.jdks'), path.join(os.homedir(), '.jenv', 'versions')];
  if (process.platform === 'win32') {
    const pf = process.env.ProgramFiles || 'C:\\Program Files';
    roots.push(path.join(pf, 'Java'), path.join(pf, 'Eclipse Adoptium'), path.join(pf, 'Microsoft'), path.join(pf, 'Amazon Corretto'));
  } else {
    roots.push('/usr/lib/jvm', '/opt/java', '/Library/Java/JavaVirtualMachines');
  }
  const candidates = [...preferred, process.env.JAVA_HOME].filter(Boolean);
  for (const root of roots) {
    try {
      for (const entry of await fs.readdir(root, { withFileTypes: true })) {
        if (entry.isDirectory() || entry.isSymbolicLink()) {
          const dir = path.join(root, entry.name);
          candidates.push(dir, path.join(dir, 'Contents', 'Home'));
        }
      }
    } catch {}
  }
  for (const home of [...new Set(candidates)]) {
    const version = await jdkVersion(home);
    if (version && version === required) return { home, version };
  }
  return null;
}

// 프로젝트마다 JDK 경로랑 터미널 환경 맞춰줌
function settings(jdk) {
  const config = {
    'java.import.gradle.enabled': true,
    'java.import.gradle.wrapper.enabled': true,
    'java.configuration.updateBuildConfiguration': 'automatic',
    'java.debug.settings.hotCodeReplace': 'manual',
    'files.encoding': 'utf8'
  };
  if (jdk) {
    config['java.import.gradle.java.home'] = jdk;
    const bin = path.join(jdk, 'bin');
    const env = process.platform === 'win32' ? 'windows' : (process.platform === 'darwin' ? 'osx' : 'linux');
    config['terminal.integrated.env.' + env] = { JAVA_HOME: jdk, PATH: bin + path.delimiter + '${env:PATH}' };
  }
  return config;
}
// 빌드, 서버 실행, 디버그용 vscode task 설정
function tasks(jdk) {
  const mk = (label, args, extra = {}) => {
    const task = {
      label, type: 'shell', command: './gradlew', windows: { command: '.\\gradlew.bat' },
      args: [...args, '--console=plain'], options: { cwd: '${workspaceFolder}' },
      problemMatcher: [], presentation: { reveal: 'always', panel: 'dedicated', focus: true }, ...extra
    };
    if (jdk) task.options.env = { JAVA_HOME: jdk };
    return task;
  };
  return { version: '2.0.0', tasks: [
    mk(TASKS.build, ['build'], { group: { kind: 'build', isDefault: true } }),
    mk(TASKS.run, ['runServer']),
    mk(TASKS.debug, ['runServer', '-PpaperDebug=true'], {
      isBackground: true,
      problemMatcher: {
        owner: 'paper-java',
        fileLocation: ['relative', '${workspaceFolder}'],
        pattern: { regexp: '^(.+\\.java):(\\d+):\\s+(error|warning):\\s+(.*)$', file: 1, line: 2, severity: 3, message: 4 },
        background: { activeOnStart: true, beginsPattern: '^> Task :runServer', endsPattern: '.*Listening for transport dt_socket at address:.*5005.*' }
      }
    })
  ] };
}
// 디버거 주소는 로컬로 고정. 포트 바꾸면 Gradle 쪽도 같이 바꿔야 함
function launch() {
  const base = { type: 'java', request: 'attach', hostName: '127.0.0.1', port: 5005, timeout: 60000, sourcePaths: ['${workspaceFolder}/src/main/java'] };
  return { version: '0.2.0', configurations: [
    { ...base, name: DEBUG_CONFIG, preLaunchTask: TASKS.debug },
    { ...base, name: 'Paper: Attach to existing debug server' }
  ] };
}
// 실제 프로젝트에 들어갈 build.gradle 생성
function buildGradle(o) {
  return `plugins {
    id 'java'
    id 'xyz.jpenilla.run-paper' version '2.0.1'
}

group = '${o.packageName}'
version = '1.0.0'

def minecraft = '${o.minecraft}'
def paperApi = '${o.api}'
def paperDebug = providers.gradleProperty('paperDebug').map { it.toBoolean() }.getOrElse(false)

repositories {
    mavenCentral()
    maven {
        name = 'PaperMC'
        url = uri('https://repo.papermc.io/repository/maven-public/')
    }
}
dependencies {
    compileOnly "io.papermc.paper:paper-api:\${paperApi}"
}
java {
    sourceCompatibility = JavaVersion.toVersion(${o.release})
    targetCompatibility = JavaVersion.toVersion(${o.release})
}
tasks.withType(JavaCompile).configureEach {
    options.encoding = 'UTF-8'
    options.release = ${o.release}
}
tasks.named('processResources') {
    filteringCharset = 'UTF-8'
    inputs.property('pluginVersion', project.version)
    inputs.property('apiVersion', '1.19')
    filesMatching('plugin.yml') {
        expand(pluginVersion: project.version, apiVersion: '1.19')
    }
}

tasks.register('prepareDevServer') {
    doLast {
        def dir = file('run')
        dir.mkdirs()
        def serverProperties = new File(dir, 'server.properties')
        if (!serverProperties.exists()) {
            serverProperties.bytes = file('config/dev-server.properties').bytes
        }
    }
}

tasks.named('runServer') {
    dependsOn('prepareDevServer')
    minecraftVersion(minecraft)
    jvmArgs('-Xms1G', '-Xmx3G')
    if (paperDebug) {
        jvmArgs('-Ddisable.watchdog=true',
                '-agentlib:jdwp=transport=dt_socket,server=y,suspend=y,address=127.0.0.1:5005')
    }
}
`;
}
// 테스트용이라 외부에서 접속 못 하게 localhost로 설정함
function serverProperties() {
  return 'server-ip=127.0.0.1\nserver-port=25566\nonline-mode=true\nenable-rcon=false\nenable-query=false\nlevel-name=dev-world\ngamemode=creative\nmax-players=5\nspawn-protection=0\nview-distance=6\nsimulation-distance=4\nmotd=Local Paper plugin development\n';
}
// 플러그인 만들면 기본적으로 들어가는 예제 클래스
function sourceJava(o) {
  const name = className(o.name);
  return `package ${o.packageName};

import java.util.Objects;
import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.format.NamedTextColor;
import org.bukkit.event.EventHandler;
import org.bukkit.event.Listener;
import org.bukkit.event.player.PlayerJoinEvent;
import org.bukkit.plugin.java.JavaPlugin;

public final class ${name} extends JavaPlugin implements Listener {
    @Override
    public void onEnable() {
        getServer().getPluginManager().registerEvents(this, this);
        Objects.requireNonNull(getCommand("pluginping")).setExecutor((sender, command, label, args) -> {
            // 여기다 breakpoint 걸고 /pluginping 입력하면 디버깅 확인 가능
            sender.sendMessage(Component.text("Pong! ${o.name} is running.", NamedTextColor.GREEN));
            return true;
        });
        getLogger().info("${o.name} enabled.");
    }

    @EventHandler
    public void onJoin(PlayerJoinEvent event) {
        event.getPlayer().sendMessage(Component.text("Try /pluginping.", NamedTextColor.AQUA));
    }
}
`;
}
function pluginYml(o) {
  return `name: ${o.name}
version: '\${pluginVersion}'
main: ${o.packageName}.${className(o.name)}
api-version: '\${apiVersion}'
description: Java Paper plugin.
commands:
  pluginping:
    description: Verify the plugin is running.
    usage: /pluginping
`;
}
function readme(o) {
  return `# ${o.name}

Java Paper ${o.minecraft} plugin (Java ${o.release}).

- Ctrl+Shift+B or **Minecraft Legacy: Build Plugin JAR**: build/libs/
- **Minecraft Legacy: Run Test Server**: build and run locally at 127.0.0.1:25566
- **Minecraft Legacy: Debug Plugin**: start server and attach VS Code Java debugger (F5 also works after EULA)
- Type /pluginping in the Minecraft client. Stop the server with \`stop\` in the task terminal before restarting.
- On first launch read https://www.minecraft.net/eula and only accept if you agree.
- Use Minecraft client version ${o.minecraft}. The test server is local-only; debugger is bound to 127.0.0.1:5005.
- The Gradle Wrapper downloads Gradle and Paper dependencies on first build; internet access is required.
- Use JDK 17 when running Gradle 8.0.2. JDK paths, if detected, are saved for this computer in .vscode/settings.json and tasks.json; update them if moving to another computer.

You can build directly with \`.\\gradlew.bat build\` on Windows or \`./gradlew build\` on Linux.
`;
}

// 폴더 하나 만들고 필요한 파일 전부 넣어주는 부분
async function createProject(parent, o, templateDir = path.join(__dirname, 'template')) {
  assertValid(o);
  const target = path.resolve(parent, o.name);
  if (path.dirname(target) !== path.resolve(parent)) throw new Error('Invalid project destination.');
  // 기존 프로젝트 날리면 안되니까 이미 있는 폴더는 건들지 말것!!
  await fs.mkdir(target, { recursive: false });
  const files = {
    'settings.gradle': `rootProject.name = '${o.name}'\n`,
    'build.gradle': buildGradle(o),
    'gradle.properties': 'org.gradle.jvmargs=-Xmx2g -Dfile.encoding=UTF-8\norg.gradle.caching=true\n',
    '.gitignore': '.gradle/\nbuild/\nrun/\nbin/\n.classpath\n.project\n.settings/\n.idea/\n*.iml\n',
    '.paperdev-legacy.json': JSON.stringify({ name: o.name, minecraft: o.minecraft, api: o.api, release: o.release }, null, 2),
    '.vscode/settings.json': JSON.stringify(settings(o.jdkHome), null, 2),
    '.vscode/tasks.json': JSON.stringify(tasks(o.jdkHome), null, 2),
    '.vscode/launch.json': JSON.stringify(launch(), null, 2),
    '.vscode/extensions.json': JSON.stringify({ recommendations: ['vscjava.vscode-java-pack', 'vscjava.vscode-gradle'] }, null, 2),
    'config/dev-server.properties': serverProperties(),
    'run/server.properties': serverProperties(),
    'run/eula.txt': '# Read https://www.minecraft.net/eula first. Set true only if you accept it.\neula=false\n',
    [`src/main/java/${o.packageName.replace(/\./g, '/')}/${className(o.name)}.java`]: sourceJava(o),
    'src/main/resources/plugin.yml': pluginYml(o),
    'README.md': readme(o)
  };
  for (const [relative, content] of Object.entries(files)) {
    const dest = path.join(target, relative);
    await fs.mkdir(path.dirname(dest), { recursive: true });
    await fs.writeFile(dest, content, { encoding: 'utf8', flag: 'wx' });
  }
  for (const relative of WRAPPER) {
    const dest = path.join(target, relative);
    await fs.mkdir(path.dirname(dest), { recursive: true });
    await fs.copyFile(path.join(templateDir, relative), dest, require('node:fs').constants.COPYFILE_EXCL);
  }
  if (process.platform !== 'win32') await fs.chmod(path.join(target, 'gradlew'), 0o755);
  return target;
}

module.exports = { PRESETS, DEFAULT, TASKS, DEBUG_CONFIG, validateName, validatePackage, defaultPackage, className,
  validateVersion, validateApi, validateRelease, detectJdk, jdkVersion, createProject, exists };
