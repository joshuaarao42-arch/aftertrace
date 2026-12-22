// Regenerates the PWA PNG icons from the SVG sources in public/icons.
// Usage: node scripts/generate-icons.mjs
import sharp from "sharp";
import { readFile } from "node:fs/promises";

const dir = new URL("../public/icons/", import.meta.url);
const icon = await readFile(new URL("icon.svg", dir));
const maskable = await readFile(new URL("icon-maskable.svg", dir));

const out = [
  [icon, 192, "icon-192.png"],
  [icon, 512, "icon-512.png"],
  [maskable, 512, "icon-maskable-512.png"],
  [maskable, 180, "apple-touch-icon.png"],
  [icon, 32, "favicon-32.png"],
];
for (const [src, size, name] of out) {
  await sharp(src, { density: 1200 }).resize(size, size).png().toFile(new URL(name, dir).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
  console.log("wrote", name);
}
