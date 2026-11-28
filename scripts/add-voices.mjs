// Keeps a copy of the voice lines, so they still play when encore.moe moves or drops them.
//
//   node scripts/add-voices.mjs            all languages
//   node scripts/add-voices.mjs ja en      only the named ones
//
// Reads the voice links of public/data/profiles/ and saves each file to
// public/audio/<language>/<file name>. A file that is there already is skipped, so a run that
// was cut off goes on where it stopped. The hall plays the copy and falls back to the link.

import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { get, root } from './encore.mjs'

const LANGUAGES = ['ja', 'en', 'zh', 'ko']
/** How many files are downloaded at once. */
const AT_ONCE = 6

const asked = process.argv.slice(2)
const unknown = asked.filter((language) => !LANGUAGES.includes(language))
if (unknown.length > 0) {
  console.error(`Unknown language: ${unknown.join(', ')}. Use ${LANGUAGES.join(', ')}.`)
  process.exit(1)
}
const wanted = asked.length > 0 ? asked : LANGUAGES

/** The links by the file that each one is saved to. */
const files = new Map()
const profiles = join(root, 'public', 'data', 'profiles')
for (const name of readdirSync(profiles)) {
  const { voices = [] } = JSON.parse(readFileSync(join(profiles, name), 'utf8'))
  for (const voice of voices) {
    for (const language of wanted) {
      const url = voice.audio[language]
      if (!url) continue
      // The name goes into a path, so nothing but a plain file name is taken.
      const file = url.split('/').pop()
      if (!/^[\w.-]+\.mp3$/.test(file)) throw new Error(`unexpected voice link: ${url}`)
      files.set(join(root, 'public', 'audio', language, file), url)
    }
  }
}

const queue = [...files].filter(([file]) => !existsSync(file) || statSync(file).size === 0)
console.log(`${files.size} voice files, ${files.size - queue.length} are here already.`)

/** An MP3 starts with an ID3 tag or with the mark of its first frame. */
const isMp3 = (data) =>
  data.subarray(0, 3).toString('latin1') === 'ID3' || (data[0] === 0xff && (data[1] & 0xe0) === 0xe0)

const total = queue.length
const failed = []
let done = 0
let bytes = 0

async function worker() {
  for (let job = queue.shift(); job; job = queue.shift()) {
    const [file, url] = job
    try {
      const { buffer } = await get(url)
      if (!isMp3(buffer)) throw new Error(`not an MP3: ${url}`)
      mkdirSync(dirname(file), { recursive: true })
      // Written under another name first, so a half file is never taken for a whole one.
      writeFileSync(`${file}.part`, buffer)
      renameSync(`${file}.part`, file)
      bytes += buffer.length
    } catch (error) {
      failed.push(error.message)
    }
    if (++done % 500 === 0 || done === total) {
      console.log(`${done}/${total}, ${(bytes / 1e6).toFixed(0)} MB, ${failed.length} failed`)
    }
  }
}

await Promise.all(Array.from({ length: AT_ONCE }, worker))
if (failed.length > 0) {
  for (const message of failed.slice(0, 20)) console.error(`  ${message}`)
  console.error(`\n${failed.length} files failed. Run the script again to try them again.`)
  process.exit(1)
}
console.log('All voice files are here.')
