// Drops koffi binaries for other platforms from the packaged app (~70 MB saved).
const fs = require('node:fs');
const path = require('node:path');
exports.default = async function afterPack(ctx) {
  const plat = { win32: 'win32', darwin: 'darwin', linux: 'linux' }[ctx.electronPlatformName];
  const arch = { 0: 'ia32', 1: 'x64', 2: 'armv7l', 3: 'arm64' }[ctx.arch] || 'x64';
  const res = ctx.electronPlatformName === 'darwin'
    ? path.join(ctx.appOutDir, `${ctx.packager.appInfo.productFilename}.app`, 'Contents', 'Resources')
    : path.join(ctx.appOutDir, 'resources');
  const dir = path.join(res, 'app.asar.unpacked', 'node_modules', 'koffi', 'build', 'koffi');
  if (!fs.existsSync(dir)) return;
  const keep = `${plat}_${arch}`;
  for (const d of fs.readdirSync(dir)) if (d !== keep) fs.rmSync(path.join(dir, d), { recursive: true, force: true });
};
