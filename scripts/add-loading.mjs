// Copies the loading screens of https://encore.moe and the tips that the game shows on them
// into the Loading Screens room.
//
//   node scripts/add-loading.mjs            only the pictures that are not on the site yet
//   node scripts/add-loading.mjs --force    every picture again
//
// Writes the list to public/data/loading.json (the Screen type is in src/lib/loading.ts) and
// the pictures to public/art/loading/. Needs ffmpeg to shrink the pictures; set FFMPEG to its
// path when it is not on PATH.

import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { API, get, root } from './encore.mjs'
import { plain } from './profile.mjs'

const AT_ONCE = 6
/** The source pictures are 2560 wide and about 1 MB each, far more than a wall needs. */
const WIDTH = 1280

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

/**
 * The part of the journey a screen belongs to. The source does not name it, but the file names
 * of the pictures do, in pinyin.
 */
const WINGS = [
  ['Black Shores', /Heihaian/],
  ['Huanglong', /Chengxiaoshan|UGC_HL|T_Bgloadin\d|T_Bgloading(Jing|Jinn|Jiaoxue|Nijing|Wuwang|Shanghen|Mengjing|Damao)/],
  ['Rinascita', /Lianxita|Linaxita|UGC_LNXT/],
  ['Honami', /Suibo/],
  ['Lahai-Roi', /Lahailuo|Bingyuan|Anyuan/],
  ['Xuanfang', /T_Bgloading03\d/],
]
const wingOf = (file) => WINGS.find(([, pattern]) => pattern.test(file))?.[0] ?? 'Chronicles'

const ids = (await get(`${API}loading`)).json().loadingList.map((item) => item.Id)
const screens = []
await each(ids, async (id) => screens.push((await get(`${API}loading/${id}`)).json()))
screens.sort((a, b) => a.Id - b.Id)

// Several screens share a picture. The museum hangs it once, with the tips of all of them.
const found = new Map()
for (const screen of screens) {
  const url = screen.ImageM || screen.ImageF || screen.Image
  const file = url?.match(/([\w-]+)\.webp$/)?.[1]
  if (!file) continue
  let entry = found.get(file)
  if (!entry) found.set(file, (entry = { id: screen.Id, file, url, tips: new Map() }))
  for (const tip of screen.Tips ?? []) {
    const title = plain(tip.Title)
    const text = plain(tip.TipsText)
    if (text) entry.tips.set(`${title}\n${text}`, { title, text })
  }
}

const folder = join(root, 'public', 'art', 'loading')
mkdirSync(folder, { recursive: true })
const saved = (file) => join(folder, `${file}.webp`)

const wanted = [...found.values()].filter(({ file }) => force || !existsSync(saved(file)))
await each(wanted, async ({ file, url }) => {
  const source = join(folder, `${file}.source`)
  try {
    writeFileSync(source, (await get(url)).buffer)
    execFileSync(process.env.FFMPEG ?? 'ffmpeg', [
      ...['-loglevel', 'error', '-y', '-i', source],
      ...['-vf', `scale='min(${WIDTH},iw)':-2`, '-c:v', 'libwebp', '-quality', '80'],
      saved(file),
    ])
  } catch (error) {
    console.warn(`  ${file}: ${error.message}`)
  } finally {
    rmSync(source, { force: true })
  }
})

/** "Solaris-3" names many screens, so the later ones get a number. */
const used = new Map()
const list = [...found.values()]
  .filter(({ file }) => existsSync(saved(file)))
  .map(({ id, file, tips }) => {
    const all = [...tips.values()]
    const title = all[0]?.title || 'Untitled screen'
    const count = (used.get(title) ?? 0) + 1
    used.set(title, count)
    return {
      id: String(id),
      name: count > 1 ? `${title} (${count})` : title,
      wing: wingOf(file),
      picture: `art/loading/${file}.webp`,
      tips: all,
    }
  })

mkdirSync(join(root, 'public', 'data'), { recursive: true })
writeFileSync(join(root, 'public', 'data', 'loading.json'), JSON.stringify(list) + '\n')

const wings = {}
for (const { wing } of list) wings[wing] = (wings[wing] ?? 0) + 1
console.log(`${screens.length} screens, ${list.length} of ${found.size} pictures`, wings)
if (list.length < found.size) process.exit(1)
