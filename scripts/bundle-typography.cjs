const fs = require('node:fs');
const path = require('node:path');

// Native shells load local font files on demand. Standalone HTML carries those same files inline.
module.exports = function bundleTypography(html, root, nativeDirectory) {
  const css = fs.readFileSync(path.join(root, 'typography.css'), 'utf8')
    .replace(/url\("(\.\/assets\/fonts\/[\w-]+\.woff2)"\)/g, (url, asset) => {
      const source = path.join(root, asset);
      if (nativeDirectory) {
        const target = path.join(nativeDirectory, asset);
        fs.mkdirSync(path.dirname(target), {recursive: true});
        fs.copyFileSync(source, target);
        return url;
      }
      return 'url("data:font/woff2;base64,' + fs.readFileSync(source).toString('base64') + '")';
    });
  return html.replace('<link rel="stylesheet" href="typography.css">', () => '<style>' + css + '</style>');
};
