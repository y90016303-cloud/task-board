const fs = require("node:fs/promises");
const path = require("node:path");

async function buildDesktopShell() {
  const desktopRoot = __dirname;
  const outputDir = path.join(desktopRoot, "dist");
  await fs.mkdir(outputDir, { recursive: true });
  await fs.copyFile(path.join(desktopRoot, "index.html"), path.join(outputDir, "index.html"));
}

buildDesktopShell().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
