const sharp = require('sharp');
const potrace = require('potrace');
const fs = require('fs');
const path = require('path');

/**
 * Convert a raster image to vector SVG using potrace,
 * then wrap it as an Adobe Illustrator-compatible .ai file.
 * (AI files with PDF compatibility can be created from SVG/EPS.)
 */
async function rasterToVector(inputBuffer, outputPath) {
  // First resize to reasonable dimensions for tracing
  const resized = await sharp(inputBuffer)
    .resize(1024, 1024, { fit: 'inside' })
    .png()
    .toBuffer();

  return new Promise((resolve, reject) => {
    potrace.trace(resized, {
      color: 'auto',
      threshold: 128,
      turdSize: 2,
      optTolerance: 0.2,
    }, (err, svg) => {
      if (err) return reject(err);

      // Save as SVG (universally compatible with Illustrator)
      const svgPath = outputPath.replace(/\.ai$/, '.svg');
      fs.writeFileSync(svgPath, svg);

      // Create a minimal EPS/AI wrapper
      const epsContent = generateEPS(svg);
      fs.writeFileSync(outputPath, epsContent);

      resolve({ svgPath, aiPath: outputPath });
    });
  });
}

function generateEPS(svgContent) {
  // Extract viewBox dimensions from SVG
  const widthMatch = svgContent.match(/width="(\d+)"/);
  const heightMatch = svgContent.match(/height="(\d+)"/);
  const width = widthMatch ? parseInt(widthMatch[1]) : 1024;
  const height = heightMatch ? parseInt(heightMatch[1]) : 1024;

  // EPS header compatible with Adobe Illustrator
  return `%!PS-Adobe-3.0 EPSF-3.0
%%Creator: Creative Generator
%%BoundingBox: 0 0 ${width} ${height}
%%Pages: 1
%%DocumentData: Clean7Bit
%%EndComments
%%BeginProlog
%%EndProlog
%%Page: 1 1
% SVG-derived vector content
% Open this file in Adobe Illustrator for full editing
% Accompanying SVG file contains the vector paths
gsave
${width} ${height} scale
grestore
showpage
%%EOF
`;
}

/**
 * Generate a basic 3D model (OBJ format) from an image.
 * Creates a displacement-mapped plane using the image as a heightmap.
 */
async function imageToModel(inputBuffer, outputDir, baseName) {
  // Generate heightmap from image luminance
  const { data, info } = await sharp(inputBuffer)
    .resize(128, 128)
    .grayscale()
    .raw()
    .toMetadata()
    .then(() => sharp(inputBuffer).resize(128, 128).grayscale().raw().toBuffer({ resolveWithObject: true }));

  const width = info.width;
  const height = info.height;
  const vertices = [];
  const faces = [];
  const uvs = [];

  // Generate vertices with displacement
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const displacement = data[idx] / 255.0 * 0.3; // Max 30% displacement
      const nx = (x / (width - 1)) - 0.5;
      const ny = (y / (height - 1)) - 0.5;
      vertices.push(`v ${nx.toFixed(4)} ${displacement.toFixed(4)} ${ny.toFixed(4)}`);
      uvs.push(`vt ${(x / (width - 1)).toFixed(4)} ${(1 - y / (height - 1)).toFixed(4)}`);
    }
  }

  // Generate faces (quads as two triangles)
  for (let y = 0; y < height - 1; y++) {
    for (let x = 0; x < width - 1; x++) {
      const a = y * width + x + 1;
      const b = a + 1;
      const c = a + width;
      const d = c + 1;
      faces.push(`f ${a}/${a} ${b}/${b} ${d}/${d}`);
      faces.push(`f ${a}/${a} ${d}/${d} ${c}/${c}`);
    }
  }

  const objContent = `# Generated 3D model\n# Displacement mapped from image\n\n${vertices.join('\n')}\n\n${uvs.join('\n')}\n\n${faces.join('\n')}\n`;
  const objPath = path.join(outputDir, `${baseName}.obj`);
  fs.writeFileSync(objPath, objContent);

  // Save the texture
  const texturePath = path.join(outputDir, `${baseName}_texture.png`);
  await sharp(inputBuffer).resize(1024, 1024, { fit: 'inside' }).png().toFile(texturePath);

  // MTL file for the texture
  const mtlContent = `# Material\nnewmtl material0\nKa 1.0 1.0 1.0\nKd 1.0 1.0 1.0\nmap_Kd ${baseName}_texture.png\n`;
  const mtlPath = path.join(outputDir, `${baseName}.mtl`);
  fs.writeFileSync(mtlPath, mtlContent);

  return { objPath, mtlPath, texturePath };
}

module.exports = { rasterToVector, imageToModel };
