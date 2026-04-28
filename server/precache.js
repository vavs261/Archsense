const fs = require('fs');
const path = require('path');
const { getOptionImage } = require('./gemini');

const content = fs.readFileSync(path.join(__dirname, '..', 'client', 'src', 'data', 'prompts.ts'), 'utf8');

const categories = { texture: new Set(), material: new Set(), object: new Set(), mood: new Set() };

let currentCat = null;
for (const line of content.split('\n')) {
  if (line.includes("texture:")) currentCat = 'texture';
  else if (line.includes("material:")) currentCat = 'material';
  else if (line.includes("object:")) currentCat = 'object';
  else if (line.includes("mood:")) currentCat = 'mood';
  else if (line.includes("finalFunFact")) currentCat = null;

  if (currentCat) {
    const match = line.match(/name:\s*'([^']+)'/);
    if (match) categories[currentCat].add(match[1]);
  }
}

async function run() {
  let ok = 0, fail = 0;
  for (const [cat, names] of Object.entries(categories)) {
    const arr = [...names];
    console.log(`\n${cat} (${arr.length}): ${arr.join(', ')}`);
    for (const name of arr) {
      try {
        await getOptionImage(cat, name);
        ok++;
      } catch (err) {
        console.error(`  FAILED: ${name} - ${err.message}`);
        fail++;
      }
    }
  }
  console.log(`\nDone: ${ok} cached, ${fail} failed`);
}
run();
