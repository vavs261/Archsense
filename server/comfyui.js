const WebSocket = require('ws');
const { v4: uuidv4 } = require('uuid');
const fs = require('fs');
const path = require('path');

const COMFYUI_URL = process.env.COMFYUI_URL || 'http://127.0.0.1:8188';

async function uploadImage(filepath, subfolder = '') {
  const form = new FormData();
  const blob = new Blob([fs.readFileSync(filepath)]);
  form.append('image', blob, path.basename(filepath));
  if (subfolder) form.append('subfolder', subfolder);
  form.append('overwrite', 'true');

  const res = await fetch(`${COMFYUI_URL}/upload/image`, {
    method: 'POST',
    body: form,
  });
  if (!res.ok) throw new Error(`Upload failed: ${res.statusText}`);
  return res.json();
}

function buildWorkflow(uploadedImages) {
  // Base workflow: load reference images, combine via IPAdapter, generate, output
  // This is a template — adjust node IDs and types to match your ComfyUI setup
  const workflow = {
    // Checkpoint loader
    '1': {
      class_type: 'CheckpointLoaderSimple',
      inputs: { ckpt_name: 'sd_xl_base_1.0.safetensors' },
    },
    // Empty latent
    '2': {
      class_type: 'EmptyLatentImage',
      inputs: { width: 1024, height: 1024, batch_size: 1 },
    },
    // CLIP text encode (positive) — built from selected categories
    '3': {
      class_type: 'CLIPTextEncode',
      inputs: {
        text: buildPromptFromSelections(uploadedImages),
        clip: ['1', 1],
      },
    },
    // CLIP text encode (negative)
    '4': {
      class_type: 'CLIPTextEncode',
      inputs: {
        text: 'blurry, low quality, distorted, deformed',
        clip: ['1', 1],
      },
    },
    // KSampler
    '5': {
      class_type: 'KSampler',
      inputs: {
        seed: Math.floor(Math.random() * 2 ** 32),
        steps: 30,
        cfg: 7.5,
        sampler_name: 'euler_ancestral',
        scheduler: 'normal',
        denoise: 1.0,
        model: ['1', 0],
        positive: ['3', 0],
        negative: ['4', 0],
        latent_image: ['2', 0],
      },
    },
    // VAE Decode
    '6': {
      class_type: 'VAEDecode',
      inputs: {
        samples: ['5', 0],
        vae: ['1', 2],
      },
    },
    // Save image
    '7': {
      class_type: 'SaveImage',
      inputs: {
        filename_prefix: 'generated',
        images: ['6', 0],
      },
    },
  };

  // Add IPAdapter nodes for each reference image if IPAdapter is available
  let nodeId = 10;
  let lastModelOutput = ['1', 0];

  for (const img of uploadedImages) {
    // Load image node
    const loadId = String(nodeId++);
    workflow[loadId] = {
      class_type: 'LoadImage',
      inputs: { image: img.name },
    };

    // IPAdapter Apply node (requires ComfyUI IPAdapter extension)
    const ipaId = String(nodeId++);
    workflow[ipaId] = {
      class_type: 'IPAdapterApply',
      inputs: {
        model: lastModelOutput,
        image: [loadId, 0],
        weight: 0.6,
        noise: 0.1,
        ipadapter: null, // Will use default if available
      },
    };
    lastModelOutput = [ipaId, 0];
  }

  // Point KSampler to the last IPAdapter output if we added any
  if (uploadedImages.length > 0) {
    workflow['5'].inputs.model = lastModelOutput;
  }

  return workflow;
}

function buildPromptFromSelections(uploadedImages) {
  const parts = [];
  const categoryMap = {};

  for (const img of uploadedImages) {
    if (!categoryMap[img.category]) categoryMap[img.category] = [];
    categoryMap[img.category].push(img.label);
  }

  if (categoryMap.Styles) parts.push(`in the style of ${categoryMap.Styles.join(' and ')}`);
  if (categoryMap.Objects) parts.push(categoryMap.Objects.join(', '));
  if (categoryMap.Eras) parts.push(`${categoryMap.Eras.join(' and ')} era`);
  if (categoryMap.Textures) parts.push(`with ${categoryMap.Textures.join(' and ')} texture`);
  if (categoryMap.Colors) parts.push('vibrant color palette');
  if (categoryMap.Patterns) parts.push('intricate patterns');

  return parts.join(', ') || 'a creative design';
}

async function queuePrompt(workflow) {
  const clientId = uuidv4();
  const res = await fetch(`${COMFYUI_URL}/prompt`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt: workflow, client_id: clientId }),
  });
  if (!res.ok) throw new Error(`Queue failed: ${res.statusText}`);
  const data = await res.json();
  return { promptId: data.prompt_id, clientId };
}

function waitForCompletion(promptId, clientId) {
  return new Promise((resolve, reject) => {
    const wsUrl = COMFYUI_URL.replace('http', 'ws');
    const ws = new WebSocket(`${wsUrl}/ws?clientId=${clientId}`);
    const timeout = setTimeout(() => {
      ws.close();
      reject(new Error('Generation timed out after 5 minutes'));
    }, 300000);

    ws.on('message', (data) => {
      const msg = JSON.parse(data.toString());
      if (msg.type === 'executed' && msg.data?.prompt_id === promptId) {
        clearTimeout(timeout);
        ws.close();
        resolve(msg.data.output);
      }
    });

    ws.on('error', (err) => {
      clearTimeout(timeout);
      reject(err);
    });
  });
}

async function getGeneratedImage(filename, subfolder = '') {
  const params = new URLSearchParams({ filename, subfolder, type: 'output' });
  const res = await fetch(`${COMFYUI_URL}/view?${params}`);
  if (!res.ok) throw new Error(`Failed to fetch image: ${res.statusText}`);
  return Buffer.from(await res.arrayBuffer());
}

module.exports = {
  uploadImage,
  buildWorkflow,
  queuePrompt,
  waitForCompletion,
  getGeneratedImage,
};
