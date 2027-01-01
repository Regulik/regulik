// Draws the social cards and icons into public/ in the layouts of the brand
// kit: the social banner and the launch poster. Text becomes paths, so no system
// fonts are involved.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { create, type Font } from "fontkit";
import sharp from "sharp";
import {
  cardPath,
  cardSize,
  type SocialCard,
  socialCards,
} from "../src/lib/social-cards.ts";

const docs = new URL("../", import.meta.url);
const file = (path: string) => fileURLToPath(new URL(path, docs));

const ink = "#0B0B0F";
const ivory = "#F6F1E6";
const red = "#FF3B2F";

async function font(name: string): Promise<Font> {
  const [family] = name.split("-latin-");
  const loaded = create(
    await readFile(
      file(`node_modules/@fontsource/${family}/files/${name}-normal.woff2`),
    ),
  );
  if (!("layout" in loaded)) throw new Error(`Expected one font: ${name}`);

  return loaded;
}

const display = await font("space-grotesk-latin-700");
const body = await font("inter-latin-600");
const mono = await font("jetbrains-mono-latin-400");

// The headline ends where the disc begins.
const columnWidth = 600;

function text(
  face: Font,
  value: string,
  y: number,
  size: number,
  fill: string,
): string {
  const scale = size / face.unitsPerEm;
  const run = face.layout(value);
  if (run.advanceWidth * scale > columnWidth) {
    throw new Error(`Social card text is too wide: ${value}`);
  }

  let x = 58;
  const glyphs = run.glyphs.map((glyph, index) => {
    const position = run.positions[index];
    const path = `<path transform="translate(${x} ${y}) ` +
      `scale(${scale} ${-scale})" d="${glyph.path.toSVG()}"/>`;
    x += (position?.xAdvance ?? 0) * scale;

    return path;
  });

  return `<g fill="${fill}">${glyphs.join("")}</g>`;
}

async function wordmark(name: string): Promise<string> {
  const svg = await readFile(file(`src/assets/${name}.svg`), "utf8");

  return svg.replace(/^<svg[^>]*>|<\/svg>\s*$|<title>[\s\S]*?<\/title>/g, "");
}

// Colors and placement: where the disc sits and where Ruli stands on it.
const layouts = {
  banner: {
    field: ink,
    disc: red,
    foreground: ivory,
    logo: "regulik-dark",
    circle: { x: 990, y: 340, radius: 312 },
    bird: { x: 915, y: 320, width: 490, height: 470 },
    headline: { y: 215, size: 92 },
    subtitle: 468,
  },
  poster: {
    field: red,
    disc: ivory,
    foreground: ink,
    logo: "regulik-mono-dark",
    circle: { x: 975, y: 590, radius: 330 },
    bird: { x: 945, y: 425, width: 420, height: 390 },
    headline: { y: 228, size: 104 },
    subtitle: 502,
  },
};

async function card(content: SocialCard): Promise<Buffer> {
  const { width, height } = cardSize;
  const layout = layouts[content.layout];
  const { circle, headline, foreground } = layout;
  const background = `<svg xmlns="http://www.w3.org/2000/svg" ` +
    `width="${width}" height="${height}">` +
    `<rect width="100%" height="100%" fill="${layout.field}"/>` +
    `<circle cx="${circle.x}" cy="${circle.y}" r="${circle.radius}" ` +
    `fill="${layout.disc}"/>` +
    `<g transform="translate(58 38) scale(0.57)">` +
    `${await wordmark(layout.logo)}</g>` +
    content.headline.map((line, index) =>
      text(
        display,
        line,
        headline.y + index * headline.size,
        headline.size,
        foreground,
      )
    ).join("") +
    text(body, content.subtitle, layout.subtitle, 30, foreground) +
    text(mono, content.label, 582, 18, foreground) +
    "</svg>";

  const bird = await sharp(file(`src/assets/mascot/${content.pose}.webp`))
    .resize(layout.bird.width, layout.bird.height, { fit: "inside" })
    .toBuffer({ resolveWithObject: true });

  return await sharp(Buffer.from(background))
    .composite([{
      input: bird.data,
      left: Math.round(layout.bird.x - bird.info.width / 2),
      top: Math.round(layout.bird.y - bird.info.height / 2),
    }])
    .jpeg({ quality: 62, mozjpeg: true })
    .toBuffer();
}

function icon(source: string, size: number): Promise<Buffer> {
  return sharp(file(source), { density: 288 })
    .resize(size, size, { fit: "contain", background: "#0000" })
    .png({ palette: true, compressionLevel: 9 })
    .toBuffer();
}

await mkdir(file("public/og"), { recursive: true });

for (const content of socialCards) {
  const image = await card(content);
  await writeFile(file("public" + cardPath(content)), image);
  console.log(cardPath(content), image.length, "bytes");
}

await writeFile(
  file("public/apple-touch-icon.png"),
  await icon("src/assets/regulik-avatar.svg", 180),
);
await writeFile(
  file("public/favicon-32.png"),
  await icon("public/favicon.svg", 32),
);
