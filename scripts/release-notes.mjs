import { readFile } from "node:fs/promises";

const version = process.argv[2];
if (!version) throw new Error("Usage: node scripts/release-notes.mjs <version>");

const changelog = await readFile(new URL("../CHANGELOG.md", import.meta.url), "utf8");
const escaped = version.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const heading = new RegExp(`^## \\[${escaped}\\][^\\n]*\\n`, "m").exec(changelog);
const remainder = heading ? changelog.slice(heading.index + heading[0].length) : "";
const boundaries = [remainder.search(/^## \[/m), remainder.search(/^\[[^\n]+\]:/m)]
  .filter((index) => index >= 0);
const section = remainder.slice(0, boundaries.length ? Math.min(...boundaries) : undefined).trim();
if (!section) throw new Error(`CHANGELOG.md has no release notes for ${version}`);

console.log(`[Desktop installation](https://volum.didac.dev/docs/getting-started/install-desktop) · [Mobile installation](https://volum.didac.dev/docs/companion/install) · [Server updates](https://volum.didac.dev/docs/server/update-and-recover)

## What's new in ${version}

${section}

## Choose a download

| Platform | File in this release |
| --- | --- |
| macOS, Apple silicon and Intel | \`Volum_${version}_universal.dmg\` |
| Windows x64 | \`Volum_windows_x86_64_setup.exe\` |
| Windows ARM64 | \`Volum_windows_arm64_setup.exe\` |
| Linux x86_64 | \`Volum_linux_x86_64.AppImage\` |
| Arch Linux x86_64 | \`volum-bin-${version}-1-x86_64.pkg.tar.zst\` |
| Android ARM64 | \`Volum_Companion_${version}_android_arm64.apk\` |

iPhone and iPad builds are distributed separately through [TestFlight](https://testflight.apple.com/join/Vcet13mC).

Windows installers are not yet Authenticode-signed, so Microsoft Defender SmartScreen may show a warning on first install. In-app update packages are signed and verified by Volum.`);
