// Copies the NPC dialogues of https://encore.moe, the talk that is overheard in the streets of
// the game, into the Dialogues room.
//
//   node scripts/add-dialogues.mjs            only the groups that are not on the site yet
//   node scripts/add-dialogues.mjs --force    every group again
//
// Writes the list to public/data/dialogues.json and the lines of every group to
// public/data/dialogues/<id>.json (the types are in src/lib/dialogues.ts).

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { API, get, readList, root } from './encore.mjs'
import { plain } from './profile.mjs'

const AT_ONCE = 8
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
 * The region a group is heard in. The source names its groups only in Chinese, and for the
 * developers, so the region is read from the words and the version number in that name. The
 * first pattern that fits wins.
 */
const WINGS = [
  ['Black Shores', /黑海岸/],
  ['Honami', /穗波|^2[._]8|夜之城/],
  ['Xuanfang', /玄方|玄元境|朝月|^3[._][5-8]/],
  ['Lahai-Roi', /拉海洛|学院|星炬|冰原|日灵|狩原|^V?3[._][0-4]/],
  [
    'Rinascita',
    /七丘|黎那汐塔|黎娜汐塔|拉古纳|拉古那|黎乔利|龙岛|贵族|金库|隐海|卡提希娅|嘉贝莉娜|珂莱塔|赞妮|椿|^V?2[._]/,
  ],
  [
    'Huanglong',
    /^V?1[._]|天城|今州|中曲|虎口|云陵|拂风|荒石|无光|遗落|鸣钟|虹镇|乘宵|藏地|怨鸟|忌炎|吟霖|心月狐|锁暝|新主线/,
  ],
]
const wingOf = (name) => WINGS.find(([, pattern]) => pattern.test(name))?.[0] ?? 'Wayfaring'

/** Groups that the developers made to try things out. */
const TRIAL = /测试|test|^Default$|QuestText/i

/** Game text to one line. A word that only one gender of the player hears is kept. */
const text = (value) =>
  plain((value ?? '').replace(/\{Male=;Female=([^{}]*)\}/g, '$1'))
    .replace(/\s+/g, ' ')
    .trim()

const short = (value, most) =>
  value.length <= most ? value : `${value.slice(0, most).replace(/\s+\S*$/, '')}…`

/** Who is heard, as a title: the first names, and how many more there are. */
function titleOf(speakers, quote) {
  const named = speakers.filter((name) => !/^[?？.\s]+$/.test(name))
  if (named.length === 0) return `“${short(quote, 34)}”`
  if (named.length === 1) return named[0]
  if (named.length <= 3) return `${named.slice(0, -1).join(', ')} & ${named.at(-1)}`
  return `${named.slice(0, 2).join(', ')} & ${named.length - 2} more`
}

const folder = join(root, 'public', 'data', 'dialogues')
mkdirSync(folder, { recursive: true })
const fileOf = (id) => join(folder, `${id}.json`)

const listed = (await get(`${API}bubble`)).json().bubbleList
const wanted = listed.filter((group) => !TRIAL.test(group.Name.replace(/^剧情_/, '')))

const known = new Map(readList('dialogues.json').map((group) => [group.id, group]))
const found = []
const failed = []
await each(wanted, async (group) => {
  const id = String(group.Id)
  const old = known.get(id)
  if (old && !force && existsSync(fileOf(id))) {
    return found.push({ ...old, talksFile: JSON.parse(readFileSync(fileOf(id), 'utf8')) })
  }
  try {
    const data = (await get(`${API}bubble/${group.Id}`)).json()
    const talks = data.States.map(({ Lines }) =>
      Lines.flatMap((line) => {
        const said = text(line.Text)
        const speaker = text(line.Speaker)
        return said ? [{ ...(speaker && { speaker }), text: said }] : []
      }),
    ).filter((lines) => lines.length > 0)
    if (talks.length === 0) return
    const lines = talks.flat()
    const speakers = [...new Set(lines.flatMap((line) => line.speaker ?? []))]
    // A short grunt says little about a group, so the first line of some length stands for it.
    const quote = (lines.find((line) => line.text.length > 24) ?? lines[0]).text
    found.push({
      id,
      name: titleOf(speakers, quote),
      wing: wingOf(data.Name.replace(/^剧情_/, '')),
      speakers,
      talks: talks.length,
      lines: lines.length,
      quote: short(quote, 130),
      talksFile: { id, talks },
    })
  } catch (error) {
    failed.push(id)
    console.warn(`  ${id}: ${error.message}`)
  }
})

// Some groups are the same talk under a second id. The market holds each of them once.
const heard = new Set()
/** Many groups have the same people, so the later ones get a number. */
const used = new Map()
const list = found
  .sort((a, b) => Number(a.id) - Number(b.id))
  .filter(({ talksFile }) => {
    const key = JSON.stringify(talksFile.talks)
    if (heard.has(key)) return false
    heard.add(key)
    return true
  })
  .map(({ talksFile, ...group }) => {
    writeFileSync(fileOf(group.id), JSON.stringify(talksFile) + '\n')
    const title = group.name.replace(/ \(\d+\)$/, '')
    const count = (used.get(title) ?? 0) + 1
    used.set(title, count)
    return { ...group, name: count > 1 ? `${title} (${count})` : title }
  })

writeFileSync(join(root, 'public', 'data', 'dialogues.json'), JSON.stringify(list) + '\n')

const wings = {}
for (const { wing } of list) wings[wing] = (wings[wing] ?? 0) + 1
console.log(`${listed.length} listed, ${list.length} saved`, wings)
if (failed.length > 0) {
  console.error(`Failed: ${failed.join(', ')}`)
  process.exit(1)
}
