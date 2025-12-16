/**
 * Script to generate PNG icons from SVG for the browser extension
 * Run with: node scripts/generate-icons.js
 */

const fs = require('fs');
const path = require('path');

// Try to use sharp if available, otherwise create placeholder PNGs
async function generateIcons() {
  const sizes = [16, 32, 48, 128];
  const iconsDir = path.join(__dirname, '..', 'extension', 'icons');
  const svgPath = path.join(iconsDir, 'icon.svg');

  // Ensure icons directory exists
  if (!fs.existsSync(iconsDir)) {
    fs.mkdirSync(iconsDir, { recursive: true });
  }

  try {
    // Try to use sharp for proper SVG to PNG conversion
    const sharp = require('sharp');
    const svgBuffer = fs.readFileSync(svgPath);

    for (const size of sizes) {
      const outputPath = path.join(iconsDir, `icon${size}.png`);
      await sharp(svgBuffer)
        .resize(size, size)
        .png()
        .toFile(outputPath);
      console.log(`Generated: icon${size}.png`);
    }
    
    console.log('\n✓ All icons generated successfully!');
  } catch (error) {
    console.log('Sharp not available, creating placeholder icons...');
    console.log('For proper icons, install sharp: npm install sharp\n');
    
    // Create simple placeholder PNG files (1x1 transparent pixel as base)
    // This is a minimal valid PNG
    const minimalPng = Buffer.from([
      0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, // PNG signature
      0x00, 0x00, 0x00, 0x0D, 0x49, 0x48, 0x44, 0x52, // IHDR chunk
      0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
      0x08, 0x06, 0x00, 0x00, 0x00, 0x1F, 0x15, 0xC4,
      0x89, 0x00, 0x00, 0x00, 0x0A, 0x49, 0x44, 0x41, // IDAT chunk
      0x54, 0x78, 0x9C, 0x63, 0x00, 0x01, 0x00, 0x00,
      0x05, 0x00, 0x01, 0x0D, 0x0A, 0x2D, 0xB4, 0x00,
      0x00, 0x00, 0x00, 0x49, 0x45, 0x4E, 0x44, 0xAE, // IEND chunk
      0x42, 0x60, 0x82
    ]);

    for (const size of sizes) {
      const outputPath = path.join(iconsDir, `icon${size}.png`);
      fs.writeFileSync(outputPath, minimalPng);
      console.log(`Created placeholder: icon${size}.png`);
    }
    
    console.log('\n⚠ Placeholder icons created. Install sharp for proper icons.');
  }
}

generateIcons().catch(console.error);

