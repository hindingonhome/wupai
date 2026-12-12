module.exports = {
  appId: 'cn.chamber.wupai.desktop',
  electronDist: 'node_modules/electron/dist',
  directories: { output: 'desktop-output' },
  files: ['!node_modules/**/*', 'desktop/**', 'desktop-web/**', 'assets/branding/icon.png', 'assets/branding/icon.ico', 'licenses/**', 'LICENSE', 'THIRD_PARTY_LICENSE.txt'],
  asar: true,
  asarUnpack: ['desktop/wupai_blender_bridge.py'],
  win: { executableName: '物派', target: ['portable'], icon: 'assets/branding/icon.ico', artifactName: 'Wupai-${version}-Windows.exe' },
  // Give every launcher its own extraction folder, including when two copies share a library.
  portable: { requestExecutionLevel: 'user', unpackDirName: true },
  linux: { syncDesktopName: true, target: ['AppImage'], icon: 'assets/branding/icon.png', category: 'Graphics', executableName: 'wupai', artifactName: 'Wupai-${version}-Linux.AppImage' },
};
