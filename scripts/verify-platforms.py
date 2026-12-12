import hashlib,json,pathlib,subprocess,zipfile,os,tempfile
root=pathlib.Path.cwd();version=json.loads((root/'package.json').read_text(encoding='utf8'))['version']
js="import {platformFiles} from './scripts/platform-files.mjs';console.log(JSON.stringify(platformFiles(process.argv[1])))"
plan=json.loads(subprocess.check_output(['node','--input-type=module','-e',js,version]))
for platform,files in plan.items():
    prefix=f'Wupai-{version}-{platform}/'
    with zipfile.ZipFile(root/'dist'/version/f'Wupai-{version}-{platform}.zip') as archive:
        # Reading each complete stream below verifies the ZIP CRC and SHA-256 in one pass.
        assert len(archive.infolist()) == len(files), platform
        assert set(archive.namelist())=={prefix+f['name'] for f in files},platform
        for file in files:
            with archive.open(prefix+file['name']) as stream: actual=hashlib.file_digest(stream,'sha256').digest()
            with (root/file['source']).open('rb') as stream: assert actual==hashlib.file_digest(stream,'sha256').digest(),file['name']
        if platform=='Linux':
            scripts = ['Launch.sh', 'Create-Desktop-Entry.sh']
            for name in [*scripts, '物派.AppImage']:
                assert (archive.getinfo(prefix+name).external_attr>>16)&0o111,name
            for name in scripts:
                assert b'\r' not in archive.read(prefix+name),name
            if os.name!='nt':
                with tempfile.TemporaryDirectory(prefix='wupai linux ') as temp:
                    temp=pathlib.Path(temp)
                    for name in scripts:
                        script=archive.extract(prefix+name,temp)
                        subprocess.run(['sh','-n',script],check=True)
                    stub=temp/prefix/'物派.AppImage';stub.write_text('#!/bin/sh\nprintf \'%s\\n\' "$APPIMAGE_EXTRACT_AND_RUN" "$1"\n')
                    actual=subprocess.check_output(['sh',str(temp/prefix/'Launch.sh'),'test argument'],text=True).strip()
                    assert actual=='1\ntest argument','Linux launcher must preserve paths and arguments'
    print(platform,'ZIP verified:',len(files),'entries')
output = root / 'dist' / version
apk = f'Wupai-{version}-Android.apk'
assets = [f'Wupai-{version}-{platform}.zip' for platform in plan] + [apk]
assert sorted(p.name for p in output.iterdir()) == sorted([*assets, 'SHA256SUMS.txt'])
with zipfile.ZipFile(output / f'Wupai-{version}-Android.zip') as archive:
    with archive.open(f'Wupai-{version}-Android/Wupai.apk') as embedded, (output/apk).open('rb') as direct:
        assert hashlib.file_digest(embedded, 'sha256').digest() == hashlib.file_digest(direct, 'sha256').digest()
expected = []
for name in sorted(assets):
    with (output / name).open('rb') as stream:
        expected.append(hashlib.file_digest(stream, 'sha256').hexdigest() + '  ' + name)
assert (output/'SHA256SUMS.txt').read_text(encoding='utf8').splitlines() == expected
print('PLATFORM_ARCHIVES_CONTENT_HASHES_LINUX_EXECUTABLE_AND_SIX_DOWNLOADS_PASS')
