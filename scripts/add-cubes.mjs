// Adds the cubes (the round mascots of the Cubie Derby) to the Cube Island.
//
//   node scripts/add-cubes.mjs              all cubes of the encore.moe 3D viewer
//   node scripts/add-cubes.mjs jinhsi ...   only the named ones
//
// Downloads each model, its animations and its textures into assets-raw/cubes/, converts
// them to public/models/cubes/<id>.glb with Blender and updates public/data/cubes.json.
// Needs the same tools as add-character.mjs.

import { join } from 'node:path'
import {
  API,
  addAll,
  addMaterials,
  addPicture,
  convert,
  download,
  get,
  root,
  saveEntry,
  slugOf,
} from './encore.mjs'

// Clip name in the GLB, and the files that can be it (the first one on the server wins). The
// list of the API names files that are not there, so not every cube gets every clip.
const CLIPS = {
  Stand01: ['stand01', 'montage/stand01_montage'],
  Jump01: ['jump01_1', 'jump01_2'],
  Cheer01: ['cheer01', 'cheer02', 'montage/cheer02_montage'],
  Show1: ['show1', 'show2'],
}

/** "Jinhsi Cube" is "jinhsi". The Rover has a female and a male cube under one name. */
function idOf(item) {
  const name = slugOf(item.Name.replace(/ cube$/i, ''))
  if (name !== 'rover') return name
  return /_FM\//.test(item.Model3D.Model) ? 'rover-wanita' : 'rover-pria'
}

const cubes = (await get(`${API}viewer`)).json().Cube
const byId = new Map(cubes.map((item) => [idOf(item), item]))
if (byId.size !== cubes.length) throw new Error('two cubes have the same id')

/** Downloads the first of the named animation files that the server has. */
async function firstOnServer(urls, files, folder) {
  for (const name of files) {
    const end = `/commonanim/${name}.ueanim`
    const url = urls.find((path) => path.toLowerCase().endsWith(end))
    if (!url) continue
    try {
      return await download(url, folder)
    } catch (error) {
      // Any other failure stops the import, so no clip goes missing by chance.
      if (!/^HTTP 40[34]:/.test(error.message)) throw error
    }
  }
}

async function add(id) {
  const item = byId.get(id)
  if (!item) throw new Error(`${id}: no such cube`)
  console.log(`\n== ${item.Name} (${id})`)
  const folder = join(root, 'assets-raw', 'cubes', id)
  const model = await download(item.Model3D.Model, folder)

  const animations = []
  for (const [name, files] of Object.entries(CLIPS)) {
    const file = await firstOnServer(item.Model3D.Animations, files, folder)
    if (file) animations.push({ name, file })
    else console.warn(`  animation not found: ${name}`)
  }
  if (!animations.some((clip) => clip.name === 'Stand01')) throw new Error(`${id}: no idle animation`)

  const materials = await addMaterials([model], folder)
  const output = join(root, 'public', 'models', 'cubes', `${id}.glb`)
  const textures = join(root, 'work', 'textures', 'cubes', id)
  convert('convert-cube.py', { model, animations, materials, textures, output }, folder)

  await addPicture('picture', item.Icon, `cubes/${id}`)
  saveEntry('cubes.json', {
    id,
    name: item.Name,
    model: `models/cubes/${id}.glb`,
    picture: `art/cubes/${id}.webp`,
    clips: animations.map((clip) => clip.name),
  })
}

const asked = process.argv.slice(2)
await addAll(asked.length > 0 ? asked : [...byId.keys()], add)
