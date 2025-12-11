// Generate PNG icons from SVG
import sharp from 'sharp';
import fs from 'fs';
import path from 'path';

const sizes = [16, 48, 128];
const iconsDir = './public/icons';

// Create SVG content
const createSvg = (size) => `
<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <defs>
    <linearGradient id="grad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" style="stop-color:#ff6b6b"/>
      <stop offset="100%" style="stop-color:#ff8e53"/>
    </linearGradient>
  </defs>
  <circle cx="${size / 2}" cy="${size / 2}" r="${size / 2 - 1}" fill="url(#grad)"/>
  <polygon points="${size * 0.375},${size * 0.3125} ${size * 0.75},${size * 0.5} ${size * 0.375},${size * 0.6875}" fill="white"/>
</svg>
`;

async function generateIcons() {
    // Ensure directory exists
    if (!fs.existsSync(iconsDir)) {
        fs.mkdirSync(iconsDir, { recursive: true });
    }

    for (const size of sizes) {
        const svgContent = createSvg(size);
        const outputPath = path.join(iconsDir, `icon-${size}.png`);

        await sharp(Buffer.from(svgContent))
            .png()
            .toFile(outputPath);

        console.log(`Generated: ${outputPath}`);
    }

    console.log('All icons generated!');
}

generateIcons().catch(console.error);
