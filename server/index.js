const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');
const { getOptionImage, generateFinalImages } = require('./gemini');

const app = express();
const PORT = process.env.PORT || 3001;
const CACHE_DIR = path.join(__dirname, 'cache');
const OUTPUT_DIR = path.join(__dirname, 'output');

if (!fs.existsSync(OUTPUT_DIR)) fs.mkdirSync(OUTPUT_DIR, { recursive: true });
if (!fs.existsSync(CACHE_DIR)) fs.mkdirSync(CACHE_DIR, { recursive: true });

app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use('/output', express.static(OUTPUT_DIR));
app.use('/cache', express.static(CACHE_DIR));

/**
 * GET /api/image/:category/:name
 * Generate (or return cached) a single option image.
 * The frontend calls this per-option so images appear one by one.
 */
app.get('/api/image/:category/:name', async (req, res) => {
  const { category, name } = req.params;

  try {
    const imgPath = await getOptionImage(category, name);
    const rel = path.relative(CACHE_DIR, imgPath).replace(/\\/g, '/');
    res.json({ name, url: `/cache/${rel}` });
  } catch (err) {
    console.error(`Image gen failed for ${category}/${name}:`, err.message);
    res.status(500).json({ name, url: null, error: err.message });
  }
});

/**
 * POST /api/final-images
 * Generates two final comparison images.
 */
app.post('/api/final-images', async (req, res) => {
  const { archPrompt, userSelections, buildingName, architect } = req.body;
  if (!archPrompt) return res.status(400).json({ error: 'Missing archPrompt' });

  const jobId = uuidv4();
  const jobDir = path.join(OUTPUT_DIR, jobId);
  fs.mkdirSync(jobDir, { recursive: true });

  try {
    await generateFinalImages(archPrompt, userSelections, jobDir, buildingName, architect);
    res.json({
      actual: `/output/${jobId}/final_actual.png`,
      user: `/output/${jobId}/final_user.png`,
    });
  } catch (err) {
    console.error('Final image generation failed:', err);
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok' });
});

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
  console.log('Image generation: Pollinations.ai');
});
