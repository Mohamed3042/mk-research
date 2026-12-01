// Renders icons/icon.svg into the PNG sizes the manifest and iOS need. Dev only: node dev/make-icons.mjs
import { chromium } from "playwright";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const svg = readFileSync(join(root, "icons/icon.svg"), "utf8");
// maskable: full-bleed background, the monogram inside the 80% safe zone
const inner = svg.replace(/^<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "");
const maskable = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#12161d"/><g transform="translate(9.6 9.6) scale(0.7)">${inner.replace(/<rect width="64" height="64" rx="14.4" fill="url\(#b\)"\/>/, "")}</g></svg>`;
// apple-touch-icon: iOS rounds the corners itself, so it gets a square background
const square = svg.replace('rx="14.4"', 'rx="0"');

const browser = await chromium.launch();
const page = await browser.newPage();
async function shot(markup, size, out) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<html><body style="margin:0;background:transparent">${markup.replace("<svg ", `<svg width="${size}" height="${size}" `)}</body></html>`);
  await page.locator("svg").screenshot({ path: join(root, "icons", out), omitBackground: true });
}
await shot(svg, 192, "icon-192.png");
await shot(svg, 512, "icon-512.png");
await shot(maskable, 512, "icon-maskable-512.png");
await shot(square, 180, "apple-touch-icon.png");
await browser.close();
console.log("icons written");
