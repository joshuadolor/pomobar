/**
 * electron-builder afterPack hook: ad-hoc sign the macOS bundle.
 *
 * Without an Apple Developer certificate, electron-builder skips signing, which
 * leaves the app bundle with an invalid signature and Apple Silicon refuses to
 * launch it ("Pomobar is damaged"). Ad-hoc signing (`codesign -s -`) produces a
 * locally valid signature; users still have to clear the quarantine flag.
 */
const { execFileSync } = require("node:child_process");
const path = require("node:path");

module.exports = async function afterPack(context) {
  // Cross-assembly on Linux is allowed (no codesign there); signing needs macOS.
  if (context.electronPlatformName !== "darwin" || process.platform !== "darwin") return;

  const appPath = path.join(
    context.appOutDir,
    `${context.packager.appInfo.productFilename}.app`,
  );

  execFileSync(
    "codesign",
    ["--force", "--deep", "--sign", "-", "--timestamp=none", appPath],
    { stdio: "inherit" },
  );

  console.log(`[pomobar] ad-hoc signed ${appPath}`);
};
