# vsce 설치 안 하고 그냥 파이썬으로 vsix 파일 만드는거
import json
import sys
from pathlib import Path
from xml.etree.ElementTree import Element, SubElement, tostring
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

root = Path(__file__).resolve().parent
target = Path(sys.argv[1]).resolve()
pkg = json.loads((root / "package.json").read_text(encoding="utf-8"))

# VSCode에서 읽는 manifest. 여기 이름 바꾸면 설치 안될 수 있음!!
manifest = Element("PackageManifest", {
    "Version": "2.0.0",
    "xmlns": "http://schemas.microsoft.com/developer/vsx-schema/2011",
    "xmlns:d": "http://schemas.microsoft.com/developer/vsx-schema-design/2011"
})
meta = SubElement(manifest, "Metadata")
SubElement(meta, "Identity", {"Id": pkg["name"], "Version": pkg["version"],
                             "Publisher": pkg["publisher"], "Language": "en-US"})
SubElement(meta, "DisplayName").text = pkg["displayName"]
SubElement(meta, "Description", {"xml:space": "preserve"}).text = pkg["description"]
SubElement(meta, "Tags").text = ",".join(pkg["keywords"])
SubElement(meta, "Categories").text = ",".join(pkg["categories"])
props = SubElement(meta, "Properties")
for key, value in {
    "Microsoft.VisualStudio.Code.Engine": pkg["engines"]["vscode"],
    "Microsoft.VisualStudio.Code.ExtensionDependencies": "",
    "Microsoft.VisualStudio.Code.ExtensionKind": "workspace",
}.items():
    SubElement(props, "Property", {"Id": key, "Value": value})
SubElement(meta, "GalleryFlags").text = "Public"
install = SubElement(manifest, "Installation")
SubElement(install, "InstallationTarget", {"Id": "Microsoft.VisualStudio.Code"})
SubElement(manifest, "Dependencies")
assets = SubElement(manifest, "Assets")
for typ, file in [
    ("Microsoft.VisualStudio.Code.Manifest", "package.json"),
    ("Microsoft.VisualStudio.Services.Content.Details", "README.md"),
    ("Microsoft.VisualStudio.Services.Content.License", "LICENSE"),
]:
    SubElement(assets, "Asset", {"Type": typ, "Path": "extension/" + file, "Addressable": "true"})

# 확장에 필요한 파일만 넣음. 테스트나 빌드 도구는 필요없음
parts = [root / f for f in ("package.json", "extension.js", "project.js", "LICENSE", "README.md")]
parts += [p for p in (root / "template").rglob("*") if p.is_file()]
files = {"extension/" + p.relative_to(root).as_posix(): p for p in parts}
types = Element("Types", {"xmlns": "http://schemas.openxmlformats.org/package/2006/content-types"})
SubElement(types, "Default", {"Extension": "vsixmanifest", "ContentType": "text/xml"})
mime = {".json": "application/json", ".js": "application/javascript", ".md": "text/plain", ".txt": "text/plain",
        ".jar": "application/java-archive", ".properties": "text/plain", ".bat": "text/plain"}
for name, f in files.items():
    SubElement(types, "Override", {"PartName": "/" + name,
               "ContentType": mime.get(f.suffix, "application/octet-stream")})

target.parent.mkdir(parents=True, exist_ok=True)
with ZipFile(target, "x", ZIP_DEFLATED) as z:
    z.writestr("extension.vsixmanifest", tostring(manifest, encoding="utf-8", xml_declaration=True))
    z.writestr("[Content_Types].xml", tostring(types, encoding="utf-8", xml_declaration=True))
    for name, f in files.items():
        # 리눅스에서 gradlew 실행 가능하게 권한 줌. 이거 빼지 말것
        if f.name == "gradlew":
            info = ZipInfo(name)
            info.create_system = 3
            info.external_attr = 0o100755 << 16
            info.compress_type = ZIP_DEFLATED
            z.writestr(info, f.read_bytes())
        else:
            z.write(f, name)
# 파일 제대로 만들어졌는지 마지막에 확인
with ZipFile(target) as z:
    assert z.testzip() is None
    assert json.loads(z.read("extension/package.json"))["name"] == pkg["name"]
    print(f"Validated {len(z.namelist())} parts: {target}")
