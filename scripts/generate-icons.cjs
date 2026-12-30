// Convert the SVG master into platform icon containers (macOS tools required).
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const source = path.join(root, 'public/favicon.svg');
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'hexostudio-icons-'));
const desktop = path.join(root, 'desktop/icons');
const web = path.join(root, 'public');
const master = path.join(temporary, 'master.png');
const dock = path.join(desktop, 'icon.png');
function render(svg, size, destination, inset = 0) {
  execFileSync('swift', ['-module-cache-path', path.join(temporary, 'modules'),
    path.join(__dirname, 'render-icon.swift'), svg, String(size), destination, String(inset)]);
}
function png(size, destination, input = master) {
  execFileSync('sips', ['-z', String(size), String(size), input, '--out', destination], { stdio: 'pipe' });
}
function ico(sizes, destination) {
  const header = Buffer.alloc(6 + sizes.length * 16);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(sizes.length, 4);
  let offset = header.length;
  const images = sizes.map((size, index) => {
    const file = path.join(temporary, `${size}.png`);
    png(size, file);
    const data = fs.readFileSync(file), entry = 6 + index * 16;
    header[entry] = header[entry + 1] = size === 256 ? 0 : size;
    header.writeUInt16LE(1, entry + 4);
    header.writeUInt16LE(32, entry + 6);
    header.writeUInt32LE(data.length, entry + 8);
    header.writeUInt32LE(offset, entry + 12);
    offset += data.length;
    return data;
  });
  fs.writeFileSync(destination, Buffer.concat([header, ...images]));
}
try {
  fs.mkdirSync(desktop, { recursive: true });
  render(source, 1024, master);
  render(source, 1024, dock, 96);
  // iOS masks the tile itself. Move the shared clip and edge highlight outside the canvas.
  const square = path.join(temporary, 'square.svg');
  const svg = fs.readFileSync(source, 'utf8');
  const fullBleed = svg.replace(/<path id="outline" d="[^"]+"\s*\/>/, '<rect id="outline" x="-4" y="-4" width="264" height="264"/>');
  if (fullBleed === svg) throw new Error('Missing SVG outline for the Apple touch icon');
  fs.writeFileSync(square, fullBleed);
  render(square, 180, path.join(web, 'apple-touch-icon.png'));
  png(32, path.join(web, 'favicon-32.png'));
  png(192, path.join(web, 'icon-192.png'));
  ico([16, 32, 48], path.join(web, 'favicon.ico'));
  ico([16, 24, 32, 48, 64, 128, 256], path.join(desktop, 'icon.ico'));
  const iconset = path.join(temporary, 'icon.iconset');
  fs.mkdirSync(iconset);
  for (const size of [16, 32, 128, 256, 512]) {
    png(size, path.join(iconset, `icon_${size}x${size}.png`), dock);
    png(size * 2, path.join(iconset, `icon_${size}x${size}@2x.png`), dock);
  }
  execFileSync('iconutil', ['-c', 'icns', iconset, '-o', path.join(desktop, 'icon.icns')]);
  console.log('Website, macOS and Windows icons generated from the SVG master.');
} finally {
  fs.rmSync(temporary, { recursive: true, force: true });
}
