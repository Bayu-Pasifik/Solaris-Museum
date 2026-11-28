// Copies the items of https://encore.moe into the Items room.
//
//   node scripts/add-items.mjs            only what is not on the site yet
//   node scripts/add-items.mjs --force    every text and picture again
//
// Writes the list to public/data/items.json (the Item type is in src/lib/items.ts) and the
// icons to public/art/items/. Needs ffmpeg to shrink the icons; set FFMPEG to its path when it
// is not on PATH.

import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { API, get, readList, root } from './encore.mjs'
import { plain } from './profile.mjs'

const AT_ONCE = 8
/** An icon is shown at about the size of a hand, so it needs no more pixels than this. */
const SIZE = 192

const force = process.argv.includes('--force')

/** Runs "work" for every item, a few at a time. */
async function each(items, work) {
  const queue = [...items]
  await Promise.all(
    Array.from({ length: AT_ONCE }, async () => {
      while (queue.length > 0) await work(queue.shift())
    }),
  )
}

/** The part of the table that a kind of item lies on. A kind that is not listed is a keepsake. */
const WINGS = {
  Pantry: [
    'Dish',
    'Cooking Ingredient',
    'Processed Item',
    'Recipe',
    'Potion',
    'Medicinal Material',
    'Synthesis Recipe: Potion Making',
    'Synthesis Result: Potion',
  ],
  Workbench: [
    'Weapon and Skill Material',
    'Ascension Material',
    'Resonator Ascension Material',
    'Skill Upgrade Material',
    'Resonator EXP Material',
    'Weapon EXP Material',
    'Echo Development Material',
    'Crafting Material',
    'Crafting Recipe',
    'Material',
    'Sediment',
    'Synthesis Recipe: Constructing',
    'Synthesis Result: Gameplay Item',
  ],
  Errands: ['Quest Item', 'Remnant Shard', 'Utility'],
  Parcels: ['Supply Chest', 'Random Echo Item', 'Consumable'],
  'Coin Purse': [
    'EXP',
    'Universal Currency',
    'Premium Currency',
    'Token',
    'Special Token',
    'Convene Token',
    'Convene Exchange Token',
    'Voucher',
    'Lunite Subscription Token',
    'Weekly Subscription',
    'Pioneer Podcast',
    'Activity Points',
    'Influence',
    'Intimacy',
  ],
  'Music Case': ['Melody Box', 'Instrument'],
  Events: ['Event Item', 'Event Limited-Time Item'],
}
const wingOf = (type) =>
  Object.keys(WINGS).find((wing) => WINGS[wing].includes(type)) ?? 'Keepsakes'

/** Names that the game uses for entries that are not filled in, and names left in Chinese. */
const NOTHING = /^[?？\s]*$|Customer Service|An error occurred|Test Item|[㐀-鿿]/i
/** A text of the same kind. */
const text = (value) => {
  const found = plain(value)
  return NOTHING.test(found) ? '' : found
}

const listed = (await get(`${API}item`)).json().itemList
const wanted = listed.filter((item) => item.Icon && !NOTHING.test(plain(item.Name)))

const known = new Map(readList('items.json').map((item) => [item.id, item]))
const found = []
const failed = []
await each(wanted, async (item) => {
  const id = String(item.Id)
  const old = known.get(id)
  if (old && !force) return found.push({ ...old, source: item.Icon })
  try {
    const data = (await get(`${API}item/${item.Id}`)).json()
    const type = plain(item.TypeName)
    const effect = text(data.AttributesDescription)
    const story = text(data.BgDescription)
    const from = [...new Set((data.AccessDescriptions ?? []).map(text).filter(Boolean))]
    const file = item.Icon.match(/([\w-]+)\.webp$/)?.[1]
    if (!file) return
    found.push({
      id,
      name: plain(item.Name),
      type,
      wing: wingOf(type),
      rarity: item.QualityId,
      picture: `art/items/${file}.webp`,
      ...(effect && { effect }),
      ...(story && { story }),
      ...(from.length > 0 && { from }),
      source: item.Icon,
    })
  } catch (error) {
    failed.push(id)
    console.warn(`  ${id}: ${error.message}`)
  }
})

const folder = join(root, 'public', 'art', 'items')
mkdirSync(folder, { recursive: true })
const saved = (picture) => join(root, 'public', picture)

// Many items share an icon, so every picture is downloaded once.
const icons = new Map(found.map((item) => [item.picture, item.source]))
await each(
  [...icons].filter(([icon]) => force || !existsSync(saved(icon))),
  async ([icon, url]) => {
    const source = `${saved(icon)}.source`
    // The API has no WebP for some newer pictures; its file storage still has the PNG.
    const png = url
      .replace('//api-v2.encore.moe/', '//s3-storage-api.encore.moe/')
      .replace(/webp$/, 'png')
    try {
      writeFileSync(source, (await get(url).catch(() => get(png))).buffer)
      execFileSync(process.env.FFMPEG ?? 'ffmpeg', [
        ...['-loglevel', 'error', '-y', '-i', source],
        ...['-vf', `scale='min(${SIZE},iw)':-1`, '-c:v', 'libwebp', '-quality', '86'],
        saved(icon),
      ])
    } catch (error) {
      console.warn(`  ${icon}: ${error.message.split('\n')[0]}`)
    } finally {
      rmSync(source, { force: true })
    }
  },
)

// The source repeats some entries under new ids. The table shows each of them once.
const shown = new Set()
const list = found
  .sort((a, b) => Number(a.id) - Number(b.id))
  .filter((item) => {
    const key = [item.name, item.type, item.picture, item.effect, item.story].join('\n')
    if (shown.has(key) || !existsSync(saved(item.picture))) return false
    shown.add(key)
    return true
  })
  .map(({ source, ...item }) => item)

mkdirSync(join(root, 'public', 'data'), { recursive: true })
writeFileSync(join(root, 'public', 'data', 'items.json'), JSON.stringify(list) + '\n')

const wings = {}
for (const { wing } of list) wings[wing] = (wings[wing] ?? 0) + 1
console.log(`${listed.length} listed, ${wanted.length} named, ${list.length} saved`, wings)
const missing = [...icons.keys()].filter((icon) => !existsSync(saved(icon)))
if (missing.length > 0) console.warn(`No icon: ${missing.join(', ')}`)
if (failed.length > 0) {
  console.error(`Failed: ${failed.join(', ')}`)
  process.exit(1)
}
