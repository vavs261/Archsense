require('dotenv').config();
const fs = require('fs');
const path = require('path');

const CACHE_DIR = path.join(__dirname, 'cache');
const API_KEY = process.env.POLLINATIONS_API_KEY || '';

if (!fs.existsSync(CACHE_DIR)) fs.mkdirSync(CACHE_DIR, { recursive: true });

function getCachePath(category, name) {
  const dir = path.join(CACHE_DIR, category);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const safeName = name.replace(/[^a-zA-Z0-9]/g, '_').toLowerCase();
  return path.join(dir, `${safeName}.png`);
}

function buildImagePrompt(category, name) {
  const prompts = {
    texture: `Close-up photograph of ${name} texture on an architectural surface, detailed, photographic, square format, no text no labels no words`,
    material: `Close-up photograph of ${name} building material, showing natural appearance and surface quality, architectural context, detailed photographic, square format, no text no labels no words`,
    object: `Simple elegant architectural illustration of a ${name}, recognizable building form, minimal background, clean composition, square format, no text no labels no words`,
    mood: `Abstract architectural scene evoking a ${name} mood, atmospheric, artistic, square format, no text no labels no words`,
    final_actual: name,
    final_user: name,
  };
  return prompts[category] || prompts.texture;
}

/**
 * Generate one image. Waits and retries on 429.
 * Free tier allows 1 concurrent request — we must be patient.
 */
async function generateImage(prompt) {
  const encoded = encodeURIComponent(prompt);
  const seed = Math.floor(Math.random() * 100000);
  let url = `https://image.pollinations.ai/prompt/${encoded}?width=512&height=512&nologo=true&seed=${seed}`;
  if (API_KEY) url += `&token=${API_KEY}`;

  const headers = {};
  if (API_KEY) headers['Authorization'] = `Bearer ${API_KEY}`;

  const maxAttempts = 10;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const res = await fetch(url, { redirect: 'follow', headers });

    if (res.status === 429) {
      // Queue full — wait and retry
      const wait = 5000 + attempt * 2000; // 7s, 9s, 11s, ...
      console.log(`    429 — queue full, retrying in ${wait / 1000}s (${attempt}/${maxAttempts})`);
      await new Promise(r => setTimeout(r, wait));
      continue;
    }

    if (!res.ok) {
      throw new Error(`Pollinations ${res.status}: ${res.statusText}`);
    }

    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('json')) {
      // Got JSON instead of image — queue info, retry
      const wait = 5000;
      console.log(`    Got JSON response, retrying in ${wait / 1000}s`);
      await new Promise(r => setTimeout(r, wait));
      continue;
    }

    const buffer = Buffer.from(await res.arrayBuffer());
    if (buffer.length < 1000) {
      throw new Error('Image too small');
    }
    return buffer;
  }

  throw new Error('Max retries exceeded — Pollinations queue stayed full');
}

async function getOptionImage(category, name) {
  const cachePath = getCachePath(category, name);
  if (fs.existsSync(cachePath)) {
    console.log(`  [cached] ${category}/${name}`);
    return cachePath;
  }

  const prompt = buildImagePrompt(category, name);
  console.log(`  [gen] ${category}/${name}...`);
  const imageBuffer = await generateImage(prompt);
  fs.writeFileSync(cachePath, imageBuffer);
  console.log(`  [done] ${category}/${name} (${Math.round(imageBuffer.length / 1024)}KB)`);
  return cachePath;
}

/**
 * Generate all option images for a round — strictly one at a time.
 */
async function generateRoundImages(category, options) {
  console.log(`\n=== Generating ${options.length} ${category} images ===`);
  const results = [];

  for (const opt of options) {
    try {
      const imgPath = await getOptionImage(category, opt.name);
      results.push({ name: opt.name, path: imgPath });
    } catch (err) {
      console.error(`  [fail] ${opt.name}: ${err.message.substring(0, 60)}`);
      results.push({ name: opt.name, path: null });
    }
  }

  const ok = results.filter(r => r.path).length;
  console.log(`=== ${ok}/${options.length} succeeded ===\n`);
  return results;
}

/**
 * Generate a single "actual building" image. Cached by building name.
 */
async function generateBuildingImage(buildingName, architect) {
  const cachePath = getCachePath('buildings', `${buildingName} by ${architect}`);
  if (fs.existsSync(cachePath)) {
    console.log(`  [cached] building: ${buildingName}`);
    return cachePath;
  }

  const prompt = `Photorealistic photograph of ${buildingName} by ${architect}, iconic view, cinematic lighting, architectural photography, no text no labels`;
  console.log(`  [gen] building: ${buildingName}...`);
  const buffer = await generateImage(prompt);
  fs.writeFileSync(cachePath, buffer);
  console.log(`  [done] building: ${buildingName}`);
  return cachePath;
}

async function generateFinalImages(archPrompt, userSelections, jobDir, buildingName, architect) {
  console.log('\n=== Generating final comparison images ===');

  // 1. Actual building — short prompt using building name, cached across games
  const buildingPath = await generateBuildingImage(buildingName || 'building', architect || 'unknown');
  const actualPath = path.join(jobDir, 'final_actual.png');
  fs.copyFileSync(buildingPath, actualPath);

  // 2. User's version — short prompt from their 5 selections
  const userParts = [];
  if (userSelections.color) userParts.push(`${userSelections.color} color`);
  if (userSelections.texture) userParts.push(`${userSelections.texture} texture`);
  if (userSelections.material) userParts.push(`${userSelections.material}`);
  if (userSelections.object) userParts.push(`a ${userSelections.object}`);
  if (userSelections.mood) userParts.push(`${userSelections.mood} mood`);

  const userPrompt = `${userParts.join(', ')}, architectural rendering, cinematic lighting, no text`;
  console.log('  [gen] user version...');
  const userBuffer = await generateImage(userPrompt);
  const userPath = path.join(jobDir, 'final_user.png');
  fs.writeFileSync(userPath, userBuffer);
  console.log('  [done] user version');

  return { actualPath, userPath };
}

module.exports = {
  generateImage,
  getOptionImage,
  generateBuildingImage,
  generateRoundImages,
  generateFinalImages,
};
