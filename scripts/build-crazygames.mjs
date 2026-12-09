import { execFileSync, execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const OUT_ZIP = path.join(ROOT, 'crazygames-build.zip');
const OUT_DIR = path.join(ROOT, 'crazygames-upload');

console.log('1/4 Building production bundle with relative paths (base: "./")...');
execSync('npx vite build', { cwd: ROOT, stdio: 'inherit' });

// Remove unneeded workspace screenshots and store-only cover art from dist before zipping
const unusedScreenshotsDir = path.join(DIST, 'assets', 'aistudio');
if (fs.existsSync(unusedScreenshotsDir)) {
  fs.rmSync(unusedScreenshotsDir, { recursive: true, force: true });
}
const distSrcImagesDir = path.join(DIST, 'src', 'assets', 'images');
if (fs.existsSync(distSrcImagesDir)) {
  for (const entry of fs.readdirSync(distSrcImagesDir)) {
    if (entry.startsWith('crazygames_cover_')) {
      fs.rmSync(path.join(distSrcImagesDir, entry), { force: true });
    }
  }
  if (fs.readdirSync(distSrcImagesDir).length === 0) {
    fs.rmSync(path.join(DIST, 'src'), { recursive: true, force: true });
  }
}
console.log('2/4 Stripped store-only cover images & unused screenshots to keep CrazyGames ZIP lean.');

// Verify dist/index.html exists and uses relative paths only (no root-relative src="/" or href="/")
const indexPath = path.join(DIST, 'index.html');
if (!fs.existsSync(indexPath)) {
  throw new Error('dist/index.html was not generated!');
}
const indexHtml = fs.readFileSync(indexPath, 'utf8');
const badRootLinks = indexHtml.match(/(?:src|href)=["']\/(?!\/)/g);
if (badRootLinks && badRootLinks.length > 0) {
  throw new Error(
    `Found root-relative asset paths in dist/index.html (${badRootLinks.join(', ')}). CrazyGames requires relative paths only.`
  );
}
console.log('3/4 Verified dist/index.html uses strictly relative asset paths.');

// Mirror clean built files into crazygames-upload/ for folder-based uploads
if (fs.existsSync(OUT_DIR)) {
  fs.rmSync(OUT_DIR, { recursive: true, force: true });
}
fs.cpSync(DIST, OUT_DIR, { recursive: true, force: true });

// Remove any previous ZIP before creating a clean archive with index.html directly at ZIP root
if (fs.existsSync(OUT_ZIP)) {
  fs.unlinkSync(OUT_ZIP);
}

let zipped = false;
try {
  execFileSync('zip', ['-r', '-q', OUT_ZIP, '.'], { cwd: DIST, stdio: 'inherit' });
  zipped = true;
} catch {
  // Fallback to Python's built-in zipfile module if `zip` CLI is not installed
  const pyScript = `
import os, sys, zipfile
dist_dir, out_zip = sys.argv[1], sys.argv[2]
count = 0
with zipfile.ZipFile(out_zip, 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
    for root, _, files in os.walk(dist_dir):
        for fname in sorted(files):
            full = os.path.join(root, fname)
            rel = os.path.relpath(full, dist_dir).replace(os.sep, '/')
            zf.write(full, rel)
            count += 1
print(f"Packaged {count} files via python3 zipfile.")
`;
  execFileSync('python3', ['-c', pyScript, DIST, OUT_ZIP], { cwd: ROOT, stdio: 'inherit' });
  zipped = true;
}

if (!zipped || !fs.existsSync(OUT_ZIP)) {
  throw new Error('Failed to create crazygames-build.zip');
}

const sizeMb = (fs.statSync(OUT_ZIP).size / (1024 * 1024)).toFixed(2);
console.log(`4/4 CrazyGames package ready: ${OUT_ZIP} (${sizeMb} MB) and folder ${OUT_DIR}.`);
