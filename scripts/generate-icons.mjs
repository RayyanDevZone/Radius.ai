// Rebuilds the raster app icons from the vector mark (src/app/icon.svg):
//   src/app/favicon.ico    16, 32 and 48 px (PNG-in-ICO), for older browsers
//   src/app/apple-icon.png 180 px, full-bleed (iOS rounds the corners itself)
// Usage: npm run icons
import { readFile, writeFile } from "node:fs/promises";
import sharp from "sharp";

const APP = new URL("../src/app/", import.meta.url);
const VIEWBOX = 32; // icon.svg is drawn on a 32-unit grid
const TILE = "#1f3a2b"; // icon.svg tile colour, fills the apple icon's corners

const svg = await readFile(new URL("icon.svg", APP));

// Rasterise straight at the target size (not a downscale) for crisp edges.
const render = (size) =>
  sharp(svg, { density: (72 * size) / VIEWBOX }).resize(size, size);

function ico(pngs) {
  const header = Buffer.alloc(6 + 16 * pngs.length);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type: icon
  header.writeUInt16LE(pngs.length, 4);
  let offset = header.length;
  pngs.forEach(({ size, data }, i) => {
    const e = 6 + 16 * i;
    header.writeUInt8(size >= 256 ? 0 : size, e); // width (0 = 256)
    header.writeUInt8(size >= 256 ? 0 : size, e + 1); // height
    header.writeUInt8(0, e + 2); // palette size
    header.writeUInt8(0, e + 3); // reserved
    header.writeUInt16LE(1, e + 4); // colour planes
    header.writeUInt16LE(32, e + 6); // bits per pixel
    header.writeUInt32LE(data.length, e + 8);
    header.writeUInt32LE(offset, e + 12);
    offset += data.length;
  });
  return Buffer.concat([header, ...pngs.map((p) => p.data)]);
}

const pngs = await Promise.all(
  [16, 32, 48].map(async (size) => ({ size, data: await render(size).png().toBuffer() })),
);
await writeFile(new URL("favicon.ico", APP), ico(pngs));

await writeFile(
  new URL("apple-icon.png", APP),
  await render(180).flatten({ background: TILE }).png().toBuffer(),
);

console.log("Wrote src/app/favicon.ico and src/app/apple-icon.png");
