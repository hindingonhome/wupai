export function platformFiles(version){
 const common=[{source:'licenses/SourceHanSans-OFL.txt',name:'Licenses/SourceHanSans-OFL.txt'},{source:'licenses/SourceHanSerif-OFL.txt',name:'Licenses/SourceHanSerif-OFL.txt'},{source:'licenses/draco-LICENSE.txt',name:'Licenses/Draco.txt'},{source:'licenses/meshoptimizer-LICENSE.txt',name:'Licenses/meshoptimizer.txt'},{source:'licenses/OCCT_LGPL_EXCEPTION.txt',name:'Licenses/Open-CASCADE-exception.txt'},{source:'licenses/license.occt-import-js.txt',name:'Licenses/occt-import-js.txt'},{source:'licenses/license.occt.txt',name:'Licenses/Open-CASCADE.txt'},{source:'licenses/rhino3dm-LICENSE.txt',name:'Licenses/rhino3dm.txt'},{source:'licenses/CC-BY-4.0.txt',name:'Licenses/CC-BY-4.0.txt'},{source:'licenses/fflate-LICENSE.txt',name:'Licenses/fflate.txt'},{source:'docs/物派-简明使用说明.pdf',name:'Quick-Start.pdf'},{source:'docs/COMMERCIAL-LICENSE.md',name:'Commercial-License.md'},{source:'docs/PRIVACY.md',name:'Privacy.md'},{source:'SUPPORT.md',name:'Support.md'},{source:'licenses/Electron-LICENSE.txt',name:'Licenses/Electron.txt'},{source:'PRODUCT_README.md',name:'User-Guide.md'},{source:'CHANGELOG.md',name:'CHANGELOG.md'},{source:'LICENSE',name:'LICENSE.txt'},{source:'docs/ADDING-SERIES.md',name:'Adding-Series.md'},{source:'THIRD_PARTY_LICENSE.txt',name:'THIRD_PARTY_LICENSE.txt'},{source:'assets/ASSET_LICENSES.md',name:'Licenses/Assets.md'},{source:'licenses/Capacitor-LICENSE',name:'Licenses/Capacitor.txt'},{source:'vendor/package/LICENSE',name:'Licenses/Three.txt'},{source:'licenses/GenSen-OFL.txt',name:'Licenses/GenSen-OFL.txt'},{source:'assets/branding/icon.svg',name:'Branding/icon.svg'},{source:'assets/branding/icon.png',name:'Branding/icon.png'},{source:'assets/branding/icon.ico',name:'Branding/icon.ico'}];
 const html=platform=>({source:`.release-work/Wupai-${version}-${platform}-Offline.html`,name:'Wupai.html'});
 const cadSources=[
   {source:'release-assets/third-party-sources/occt-import-js-0.0.23-source.tar.xz',name:'Licenses/occt-import-js-0.0.23-source.tar.xz'},
   {source:'licenses/CAD-decoder.md',name:'Licenses/CAD-decoder.md'},
   {source:'scripts/replace-cad-decoder.mjs',name:'Licenses/replace-cad-decoder.mjs'}
 ];
 const maxReader=['convert_max.py','README.md','COPYING.txt','io_scene_max/import_max.py','io_scene_max/__init__.py','io_scene_max/LICENSE','io_scene_max/blender_manifest.toml']
   .map(file=>({source:'desktop/max-reader/'+file,name:'Licenses/MAX-reader/'+file}));
 const files=(platform,items)=>[{source:`docs/platforms/${platform}.md`,name:'README.md'},...items,...common,...cadSources];
 return {
  Desktop:files('Desktop',[...maxReader,{...html('Desktop'),name:'Backup-HTML/Wupai.html'},{source:`.release-work/Wupai-${version}-Windows.exe`,name:'物派-素材管理软件.exe'}]),
  Android:files('Android',[html('Android'),{source:`.release-work/Wupai-${version}-Android.apk`,name:'Wupai.apk'}]),
  iPhone:files('iPhone',[html('iPhone'),{source:'docs/IPHONE-OPENING.txt',name:'iPhone-Opening-Guide.txt'}]),
  Linux:files('Linux',[...maxReader,{...html('Desktop'),name:'Backup-HTML/Wupai.html'},{source:`.release-work/Wupai-${version}-Linux.AppImage`,name:'物派.AppImage',mode:0o100755},{source:'packaging/Launch.sh',name:'Launch.sh',mode:0o100755},{source:'packaging/Create-Desktop-Entry.sh',name:'Create-Desktop-Entry.sh',mode:0o100755}])
 };
}
