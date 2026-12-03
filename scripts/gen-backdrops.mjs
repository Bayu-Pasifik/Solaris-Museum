// Paints the sky behind the 3D scene of each room with Z-Image Turbo, through the API of a ComfyUI
// that is running on this machine. The pictures are our own, not game art.
//   node scripts/gen-backdrops.mjs [room ...]      candidates go to work/backdrops/<room>-<seed>.png
// Then pick one per room and run:  node scripts/gen-backdrops.mjs --finish map=101 bestiary=103
import { mkdirSync, writeFileSync, existsSync } from 'node:fs'
import { spawnSync } from 'node:child_process'

const API = process.env.COMFY ?? 'http://127.0.0.1:8188'
const OUT = 'work/backdrops'
const FINAL = 'src/assets/backdrops'
const SEEDS = [101, 102, 103]
const W = 1344
const H = 768

const STYLE =
  'flat anime background painting, soft pastel colors, clean shapes, subtle paper grain, no characters, no text, no people, no buildings, empty sky, calm composition with the center area quiet and uncluttered'
const ROOMS = {
  map: 'bright daytime sky, gradient from clear light blue at the top to pale pink at the horizon, a few large fluffy stylized clouds near the edges',
  bestiary:
    'dusk sky, gradient from deep indigo at the top through violet to warm peach at the bottom, thin stylized clouds, a few tiny stars at the top',
}

const workflow = (prompt, seed, prefix) => ({
  1: { class_type: 'UNETLoader', inputs: { unet_name: 'z_image_turbo_bf16.safetensors', weight_dtype: 'default' } },
  2: { class_type: 'CLIPLoader', inputs: { clip_name: 'qwen_3_4b_fp8_mixed.safetensors', type: 'lumina2', device: 'default' } },
  3: { class_type: 'VAELoader', inputs: { vae_name: 'ae.safetensors' } },
  4: { class_type: 'ModelSamplingAuraFlow', inputs: { model: ['1', 0], shift: 3 } },
  5: { class_type: 'CLIPTextEncode', inputs: { clip: ['2', 0], text: prompt } },
  6: { class_type: 'ConditioningZeroOut', inputs: { conditioning: ['5', 0] } },
  7: { class_type: 'EmptySD3LatentImage', inputs: { batch_size: 1, width: W, height: H } },
  8: {
    class_type: 'KSampler',
    inputs: { model: ['4', 0], positive: ['5', 0], negative: ['6', 0], latent_image: ['7', 0], seed, steps: 8, cfg: 1, sampler_name: 'res_multistep', scheduler: 'simple', denoise: 1 },
  },
  9: { class_type: 'VAEDecode', inputs: { samples: ['8', 0], vae: ['3', 0] } },
  10: { class_type: 'SaveImage', inputs: { images: ['9', 0], filename_prefix: prefix } },
})

async function render(room, seed) {
  const file = `${OUT}/${room}-${seed}.png`
  if (existsSync(file)) return console.log(`skip ${room}-${seed}`)
  const prompt = `${ROOMS[room]}, ${STYLE}`
  const queued = await (await fetch(`${API}/prompt`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prompt: workflow(prompt, seed, `solaris/${room}-${seed}`) }) })).json()
  if (!queued.prompt_id) throw new Error(JSON.stringify(queued))
  for (;;) {
    await new Promise((r) => setTimeout(r, 2000))
    const entry = (await (await fetch(`${API}/history/${queued.prompt_id}`)).json())[queued.prompt_id]
    if (!entry) continue
    if (entry.status.status_str !== 'success') throw new Error(`failed: ${room}-${seed}`)
    const image = entry.outputs[10].images[0]
    const bytes = await (await fetch(`${API}/view?${new URLSearchParams(image)}`)).arrayBuffer()
    writeFileSync(file, Buffer.from(bytes))
    return console.log(`ok ${room}-${seed}`)
  }
}

mkdirSync(OUT, { recursive: true })
const args = process.argv.slice(2)
if (args[0] === '--finish') {
  mkdirSync(FINAL, { recursive: true })
  for (const pick of args.slice(1)) {
    const [room, seed] = pick.split('=')
    const done = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', `${OUT}/${room}-${seed}.png`, '-vf', 'scale=1600:-2', '-quality', '78', `${FINAL}/${room}.webp`], { stdio: 'inherit' })
    console.log(done.status === 0 ? `wrote ${FINAL}/${room}.webp` : `failed ${room}`)
  }
} else {
  for (const room of args.length ? args : Object.keys(ROOMS)) for (const seed of SEEDS) await render(room, seed)
}
