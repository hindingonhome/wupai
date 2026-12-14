"""Compare the Android APK's offline library, mesh decoders and pages with their build sources."""
import hashlib
import json
import subprocess
import sys
from pathlib import Path
from zipfile import ZipFile

root = Path(__file__).resolve().parents[1]
apk_file = Path(sys.argv[1]) if len(sys.argv) > 1 else root / 'android/app/build/outputs/apk/release/app-release.apk'
if len(sys.argv) > 2:
    package = json.loads((root / 'package.json').read_text(encoding='utf8'))
    major, minor, patch = map(int, package['version'].split('.'))
    code = major * 1_000_000 + minor * 1_000 + patch
    badges = subprocess.check_output([sys.argv[2], 'dump', 'badging', apk_file], encoding='utf8').splitlines()
    expected = f"package: name='cn.chamber.qiwuzhijian' versionCode='{code}' versionName='{package['version']}'"
    assert any(line.startswith(expected) for line in badges), 'Unexpected Android application ID or version'
    assert f"application-label:'{package['productName']}'" in badges, 'Unexpected launcher name'
    assert not any(line.startswith('application-debuggable') for line in badges), 'Debug APK in release'
resources = {
    **{f'assets/fonts/{p}.woff2': f'assets/fonts/{p}.woff2' for p in ('SourceHanSansCN-Medium','SourceHanSerifCN-SemiBold')},
    **{f'assets/decoders/{p}': f'assets/decoders/{p}' for p in ('draco_decoder.js','draco_decoder.wasm','draco_wasm_wrapper.js')},
    'assets/decoders/rhino3dm.js': 'assets/decoders/rhino3dm.js',
    'assets/decoders/rhino3dm.wasm': 'assets/decoders/rhino3dm.wasm',
    'assets/decoders/occt-import-js.js': 'assets/decoders/occt-import-js.js',
    'assets/decoders/occt-import-js.wasm': 'assets/decoders/occt-import-js.wasm',
    'assets/mobile-museum.hdr': 'assets/mobile-museum.hdr',
}
prefix = 'assets/public/'
with ZipFile(apk_file) as archive:
    packaged = {entry[len(prefix):] for entry in archive.namelist()
                if entry.startswith(prefix+'assets/') and not entry.endswith('/')}
    assert packaged == set(resources), sorted(packaged.symmetric_difference(resources))
    for member, source in {**resources, 'index.html': 'mobile-web/index.html',
                            'app.js': 'mobile-web/app.js'}.items():
        with archive.open(prefix+member) as packed, (root/source).open('rb') as generated:
            assert hashlib.file_digest(packed,'sha256').digest() == hashlib.file_digest(generated,'sha256').digest(), member
print('APK offline library, lighting and embedded decoders match:', apk_file)
