# VscodeExtensionMinecraft

VSCode에서도 마크 플러그인 개발 좀 편하게 하려고 만든 확장 기능임.

폴더부터 Gradle 세팅까지 매번 하기 귀찮으면 그냥 이거 쓰면 됨 ㅋㅋ

## 필요한거

- VSCode 1.76 이상
- Java 17 (JDK)
- Extension Pack for Java, Gradle for Java 확장

기본 버전은 Paper 1.19.4이고 1.19.3, 1.19.2도 선택 가능함.
Gradle은 8.0.2로 고정해놨으니 따로 설치 안 해도 됨.

## 설치하는 법

레포 다운받고 폴더 안에서 아래 명령 실행하면 됨.
Node.js랑 Python 3가 필요함.

```powershell
npm test
python package_vsix.py minecraft-paper-dev-legacy-0.1.0.vsix
code --install-extension minecraft-paper-dev-legacy-0.1.0.vsix
```

명령어로 설치하기 귀찮으면 VSCode 켜고 `Ctrl+Shift+P` 누른 다음
`Extensions: Install from VSIX...` 검색해서 만들어진 vsix 파일 선택하면 끝.

## 사용법

1. `Ctrl+Shift+P` 누르고 `Minecraft Legacy: Create Paper Plugin` 검색
2. 플러그인 이름, 패키지명, 버전, 저장할 폴더 선택
3. 생성된 프로젝트에서 코드 짜고 `Ctrl+Shift+B` 누르면 JAR 빌드됨
4. `build/libs` 폴더 안에 플러그인 들어있음

왼쪽 탐색기 아래에 Minecraft Paper Dev Legacy 메뉴도 생김.
여기서 프로젝트 만들거나 JAR 빌드하거나 서버 열 수 있음.

## 테스트 서버

`Run Test Server` 누르면 플러그인 빌드하고 테스트 서버까지 같이 열림.
처음에는 [마인크래프트 EULA](https://www.minecraft.net/eula) 읽고 동의해야 함.

- 서버 주소: `127.0.0.1:25566`
- 디버깅: `F5` 또는 `Debug Plugin`
- 예제 명령어: `/pluginping`
- 서버 끌 때는 터미널에 `stop` 입력

이제 플러그인 고칠 때마다 따로 서버 폴더에 복사 안 해도 됨. 개쩔징? ㅋㅋ

첫 실행에는 Gradle이랑 Paper 받아야 해서 인터넷 필요함.
JDK는 17 써야 하고 구버전 서버는 로컬 테스트용으로만 쓰는 거 추천함.

## 참고

- `extension.js` : VSCode 메뉴, 명령어, 프로젝트 생성 화면
- `project.js` : 프로젝트 폴더랑 Gradle, Java 파일 생성하는 부분
- `template/` : Gradle Wrapper 원본 파일 (8.0.2)
- `project.test.js` : 프로젝트 생성 테스트
- `package_vsix.py` : vsix 패키징

개발할 때는 이 폴더를 VSCode에서 열고 `F5`로 Extension Development Host 띄우면 됨.

이 프로젝트는 2023년 3월 기준의 Paper 1.19.x 개발 환경을 대상으로 함.
확장 소스는 MIT 라이선스고, [Gradle Wrapper](https://github.com/gradle/gradle/tree/v8.0.2)는 Apache 2.0임 (`template/gradle/WRAPPER-LICENSE.txt` 참고).
