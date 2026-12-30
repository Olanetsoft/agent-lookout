// Prints how big the npm package is, and stops when it has grown past a
// limit, so that it does not grow back unnoticed. The CI job `package` and the
// release workflow's job of the same name run it on the tarball they packed,
// once it is installed into a folder of its own. To run it by hand:
//
//   npm pack --pack-destination /tmp
//   mkdir /tmp/try && cd /tmp/try && echo '{ "private": true }' > package.json
//   npm install /tmp/agent-lookout-*.tgz
//   node /path/to/agent-lookout/scripts/package-size.mjs /tmp/agent-lookout-*.tgz /tmp/try
//
// It measures three sizes, in bytes: the tarball as npm downloads it, the
// files in it once unpacked, and everything npm installed into the folder's
// node_modules, the package's dependencies included, as each file's length,
// so the number is the same on every file system. A link is counted as a
// link and not followed.
//
// It exits with 0 when every size is within its limit, 1 when one is not and
// 2 when it could not measure them.

import { readdir, readFile, lstat } from "node:fs/promises";
import path from "node:path";
import { gunzipSync } from "node:zlib";

/**
 * The limits, with headroom over the sizes once the MCP SDK and zod were
 * bundled and the .woff fonts left out: a tarball of 0.66 MB, 2.37 MB
 * unpacked, and 3.96 MB installed with nodemailer. Before, they were 0.63 MB,
 * 1.69 MB and 20.45 MB. Raise a limit only on purpose, and say why in the
 * pull request.
 *
 * Unpacked was raised from 3.00 MB to 3.25 MB once it reached 3.01 MB. Of
 * the 0.64 MB it grew from 2.37 MB, about half is the documents the package
 * ships, the guide, PRIVACY.md, the API, SECURITY.md and the CHANGELOG, and
 * the rest the dashboard and the command, as phone pushes, other machines,
 * the Antigravity CLI and permission rules came.
 *
 * Unpacked was raised from 3.25 MB to 3.60 MB, and installed from 5.00 MB to
 * 5.50 MB, once four sources came at once, Mistral Vibe, Gemini CLI, OpenCode
 * and Qwen Code, and unpacked reached 3.26 MB and installed 4.93 MB. The
 * documents the package ships grew by about 66 KB with them, and the rest is
 * their code in the command.
 *
 * Unpacked was raised from 3.60 MB to 3.90 MB once Cline took it just past 3.60
 * MB. It added 34 KB, 17 KB of code in the command and 16 KB of the documents
 * the package ships, which leaves room for several more sources.
 *
 * The tarball was raised from 1.00 MB to 1.20 MB, and installed from 5.50 MB to
 * 6.00 MB, once Goose, Pi and Kimi Code took the tarball to 1.002 MB and
 * installed to 5.49 MB. They added 126 KB unpacked, about 27 KB of it in the
 * tarball, of code in the command and the documents the package ships.
 *
 * Unpacked was raised from 3.90 MB to 4.20 MB once MiMo Code took it to 3.8998
 * MB and Kimchi past the limit, to 3.92 MB. Kimchi added 19 KB, 6 KB of code in
 * the command and 13 KB of the documents the package ships, which leaves room
 * for several more sources.
 *
 * Unpacked was raised from 4.20 MB to 4.30 MB, and installed from 6.00 MB to
 * 6.10 MB, once DeepSeek Harness took unpacked to 4.26 MB and installed to
 * 6.07 MB, from 4.17 MB and 5.98 MB. It added 92 KB, 64 KB of code in the
 * command and 28 KB of the documents the package ships.
 *
 * Installed was raised from 6.10 MB to 6.20 MB once Droid took it to 6.11 MB,
 * from 6.07 MB. It added 36 KB, 18 KB of code in the command and 18 KB of the
 * documents the package ships. Unpacked, at 4.29 MB from 4.26 MB, is still
 * under its 4.30 MB, so it was left as it was.
 *
 * Unpacked was raised from 4.30 MB to 4.40 MB once Grok Build took it to 4.36
 * MB, from 4.29 MB. It added 71 KB, 49 KB of code in the command and 21 KB of
 * the documents the package ships. Installed, at 6.18 MB from 6.11 MB, is still
 * under its 6.20 MB, so it was left as it was.
 *
 * Installed was raised from 6.20 MB to 6.30 MB once the Amp plugin in the guide
 * and the Gemini CLI 0.69.0 fix took it 1,389 bytes past 6.20 MB, from 6.187 MB
 * with Autohand Code's Jump. They added 14 KB, most of it the guide's Amp
 * section. Unpacked, at 4.387 MB, is still under its 4.40 MB, so it was left as
 * it was.
 *
 * Unpacked was raised from 4.40 MB to 4.50 MB once Oh My Pi took it to 4.46
 * MB, from 4.39 MB. It added 72 KB, 45 KB of code in the command and 27 KB of
 * the documents the package ships. Installed, at 6.28 MB, and the tarball, at
 * 1.18 MB, are still under their 6.30 MB and 1.20 MB, so they were left as
 * they were.
 *
 * Unpacked was raised from 4.50 MB to 4.60 MB, and installed from 6.30 MB to
 * 6.40 MB, once Muse Code took unpacked to 4.54 MB and installed to 6.36 MB,
 * from 4.46 MB and 6.28 MB. It added 78 KB, 56 KB of code in the command and
 * 23 KB of the documents the package ships, and 21 KB to the tarball. The
 * tarball was raised from 1.20 MB to 1.25 MB on purpose, as Muse Code took it
 * to 1.20 MB, 2 KB under that limit, from 1.18 MB, which leaves no room for
 * another source.
 *
 * Unpacked was raised from 4.60 MB to 4.70 MB, and installed, which holds it
 * and nodemailer's 1.76 MB, from 6.40 MB to 6.50 MB, once Copilot CLI took
 * unpacked to 4.61 MB, past its limit. It added 22 KB of the documents the
 * package ships, and its code in the command. The tarball, at 1.22 MB, is
 * still under its 1.25 MB.
 *
 * Unpacked was raised from 4.70 MB to 4.80 MB, and installed from 6.50 MB to
 * 6.60 MB, once Kiro CLI took unpacked to 4.71 MB and installed to 6.52 MB,
 * from 4.65 MB and 6.47 MB with Mistral Vibe's last message. It added 57 KB,
 * its code in the command and the documents the package ships. The tarball,
 * at 1.24 MB, is still under its 1.25 MB.
 *
 * The tarball was raised from 1.25 MB to 1.30 MB once the comparison of a
 * Codex name with the first prompt took it to 1.252 MB, from 1.238 MB. It
 * added 13 KB to the tarball and 44 KB unpacked, most of it the comparison's
 * code in the command. Unpacked, at 4.75 MB, and installed, at 6.57 MB, are
 * still under their 4.80 MB and 6.60 MB, so they were left as they were.
 *
 * Unpacked was raised from 4.80 MB to 4.90 MB, and installed from 6.60 MB to
 * 6.70 MB, once Antigravity's subagents took unpacked to 4.79 MB and installed
 * past its limit, from 4.78 MB and 6.597 MB with Oh My Pi's approvals. They
 * added 8 KB, their code in the command and the documents the package ships.
 * The tarball, at 1.26 MB, is still under its 1.30 MB.
 *
 * Installed was raised from 6.70 MB to 6.80 MB, unpacked from 4.90 MB to 5.00
 * MB, and the tarball from 1.30 MB to 1.35 MB, for the fixes of 0.2.33. The
 * permission rules' second reading of a line, and the options an allow rule
 * no longer answers, took installed past its limit, to 6.704 MB from 6.693 MB.
 * With the fixes after them stacked on top, through `status` naming another
 * computer, unpacked reached 4.91 MB, installed 6.73 MB, and the tarball
 * 1.297 MB, 3 KB under its limit. From 0.2.32 they added 39 KB unpacked, their
 * code in the command and the documents the package ships.
 *
 * Installed was raised from 6.80 MB to 7.00 MB once post-0.2.33 fixes and a
 * newer nodemailer release under `^10.3.1` took installed to 6.85 MB while
 * unpacked (4.95 MB) and the tarball (1.31 MB) stayed under their limits.
 *
 * Unpacked was raised from 5.00 MB to 5.10 MB once the opt-in Codex, Droid and
 * Gemini CLI hook handlers and their docs took unpacked to 5.004 MB (5,003,650
 * bytes) while the tarball (1.32 MB) and installed (6.91 MB) stayed under
 * their limits.
 */
const LIMITS = {
  tarball: 1_350_000,
  unpacked: 5_100_000,
  installed: 7_000_000,
};

/** Bytes as megabytes, as npm gives sizes. */
function megabytes(bytes) {
  return `${(bytes / 1_000_000).toFixed(2)} MB`;
}

/** The total length of the files in a gzipped tar, and how many there are, from its headers. */
function unpacked(tarball) {
  const tar = gunzipSync(tarball);
  let bytes = 0;
  let files = 0;
  let at = 0;
  while (at + 512 <= tar.length) {
    const header = tar.subarray(at, at + 512);
    if (header.every((byte) => byte === 0)) break;
    const size = parseInt(
      header.subarray(124, 136).toString("latin1").replace(/\0/g, "").trim() || "0",
      8,
    );
    if (!Number.isFinite(size)) throw new Error("The tarball has a header that cannot be read.");
    // A regular file. Folders, links and the headers that hold long names are not files.
    const type = header[156];
    if (type === 0 || type === 0x30) {
      bytes += size;
      files += 1;
    }
    at += 512 + Math.ceil(size / 512) * 512;
  }
  return { bytes, files };
}

/** The total length of the files under a folder, and how many there are. */
async function folderSize(folder) {
  let bytes = 0;
  let files = 0;
  for (const entry of await readdir(folder, { withFileTypes: true })) {
    const file = path.join(folder, entry.name);
    if (entry.isDirectory()) {
      const inside = await folderSize(file);
      bytes += inside.bytes;
      files += inside.files;
    } else {
      bytes += (await lstat(file)).size;
      files += 1;
    }
  }
  return { bytes, files };
}

/** The names of the packages installed directly in a node_modules folder. */
async function packagesIn(nodeModules) {
  const names = [];
  for (const entry of await readdir(nodeModules, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.startsWith(".")) continue;
    if (!entry.name.startsWith("@")) {
      names.push(entry.name);
      continue;
    }
    for (const inner of await readdir(path.join(nodeModules, entry.name), {
      withFileTypes: true,
    })) {
      if (inner.isDirectory()) names.push(`${entry.name}/${inner.name}`);
    }
  }
  return names.sort();
}

async function main() {
  const [tarballFile, installFolder] = process.argv.slice(2);
  if (!tarballFile || !installFolder) {
    console.error(
      "Give the tarball and the folder it is installed in: package-size.mjs <tarball> <folder>.",
    );
    return 2;
  }
  const tarball = await readFile(tarballFile);
  const inside = unpacked(tarball);
  const nodeModules = path.join(installFolder, "node_modules");
  const installed = await folderSize(nodeModules);
  const packages = await packagesIn(nodeModules);

  const sizes = [
    ["tarball", tarball.length, "the tarball npm downloads"],
    ["unpacked", inside.bytes, `the ${inside.files} files in it`],
    [
      "installed",
      installed.bytes,
      `node_modules, ${installed.files} files in ${packages.length} packages: ${packages.join(", ")}`,
    ],
  ];
  let over = 0;
  for (const [name, bytes, what] of sizes) {
    const limit = LIMITS[name];
    const within = bytes <= limit;
    if (!within) over += 1;
    console.log(
      `${within ? "ok  " : "OVER"}  ${name.padEnd(9)} ${megabytes(bytes).padStart(8)} of ${megabytes(limit)} (${bytes} bytes), ${what}`,
    );
  }
  if (over > 0) {
    console.log(
      "\nThe package has grown past its limits. Find what grew, or raise the limit in scripts/package-size.mjs and say why.",
    );
    return 1;
  }
  return 0;
}

let code = 2;
try {
  code = await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
}
process.exit(code);
