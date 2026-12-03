# Solaris Museum

A non-commercial fan project: a small 3D museum built with React, Vite and React Three Fiber.
Wuthering Waves and its assets belong to Kuro Games. This project is not affiliated with them.

The anime effects come from [Sakuga VFX](https://github.com/finktheartist/sakuga-vfx) by
Justin Finkelman (MIT, copied from commit `c3dabb1` into `public/sakuga-vfx/`).

## Run locally

```bash
npm install
npm run dev
```

## Smoke test

```bash
npm run build
npm run smoke
```

Opens every room of the built site in a headless browser and lists the ones with a script error,
a missing file, no heading, no 3D scene, an image without `alt` or a button without a name. It starts
`vite preview` on a free port itself, or takes the address of a running server as an argument. It needs
the assets below, so it runs on this machine and not in CI. The first run asks for a browser:
`npx playwright install chromium`.

## Assets (not in Git)

`public/models/`, `public/data/`, `public/art/` and `public/audio/` are ignored on purpose. Put
your own files there. `public/art/<id>.webp` is the optional splash art behind a model, with a transparent
background. `public/art/faces/<id>.webp` is the optional square face picture in the character
list; without it the list shows the first letter of the name.

`public/data/profiles/<id>.json` is the optional profile below the model (introduction,
stories, voice lines, skills, resonance chain and keepsakes), and `public/art/skills/`,
`public/art/chain/` and `public/art/keepsakes/` hold the pictures it points to. The script
below writes them; the format is the `Profile` type in `src/lib/profiles.ts`.

The voice lines are kept in `public/audio/<language>/`, about 3.6 GB for all four languages:

```bash
node scripts/add-voices.mjs
```

Name languages (`node scripts/add-voices.mjs ja en`) to download only those. Files that are
there already are skipped, so run it again after adding characters or after a lost connection.
The player takes this copy first and falls back to the link on encore.moe when there is none.

`public/data/characters.json`:

```json
[
  {
    "id": "example",
    "name": "Example",
    "element": "Aero",
    "weapon": "Sword",
    "rarity": 4,
    "model": "models/example.glb",
    "defaultAnimation": "Idle",
    "animationLabels": { "Idle": "Idle" }
  }
]
```

Models are GLB files with Meshopt compression. Draco is not supported by the viewer.

## Add a character

```bash
node scripts/add-character.mjs 1202 1103
```

To download only the pictures and the profile, without the model and without Blender, add
`--no-model` before the ids. With `--profile` it only writes the profile and its pictures, and
keeps the splash art and the face picture that are there.

Some characters have more than one outfit. The script converts all of them, and the hall shows
a button for each. With `--skins` it only converts the alternate outfits of characters that
`characters.json` lists already.

Characters with animated gacha art in the API also get it in `public/art/l2d/<id>/`, and the
hall offers it next to the 3D model; the others show the splash art. With `--l2d` the script
only downloads that art. The hall plays it with the
[Spine Runtimes](http://esotericsoftware.com/spine-runtimes-license), whose license asks for
a Spine Editor license when you add them to your own software.

A character that is not released yet is only in the beta data of encore.moe
(`https://api-v2.encore.moe/api/en/character?v=Beta`). Add `--beta` before the id to import
it, and run the import again without `--beta` after the release.

The arguments are character ids from `https://api-v2.encore.moe/api/en/character`. The script
downloads the model, the animations (poses, attacks and, where available, walking and
running) and the textures into `assets-raw/`, converts them with Blender, writes
`public/models/<id>.glb` and updates `public/data/characters.json`. It also writes the splash
art, the face picture, the skill icons and the profile described above.

It needs Node 22.15 or newer, Blender (on `PATH`, or set `BLENDER` to the executable) and the
[UEFormat](https://github.com/h4lfheart/UEFormat) Blender addon source in `tools/ueformat/src/`.
The character models come without weapons and props.

The converter corrects what does not work outside the game. An alternate outfit shares the
animation files of the first outfit, so the hair and cloth bones that differ between the two
do not take their movement from them. A limb that a clip pulls metres away keeps its own
position, and the body stays near the podium and above the floor in clips that fly across the
map.

## The profile page

`/resonator/<id>/profile` tells about one Resonator, one screen at a time, with a different
transition into each screen. It needs nothing beyond what `add-character.mjs` writes, and it
leaves out the screens that a character has no data for. With reduced motion it is an ordinary
scrolling page.

Before animated splash art plays, a loading screen puts a broken crystal of the element
together as the files arrive. The crystals are in `src/assets/loader/`, one per element. To
change them, edit `scripts/build-loader.py` and run it:

```bash
blender --background --factory-startup --python scripts/build-loader.py
```

## Add weapons

```bash
node scripts/add-weapon.mjs --all
node scripts/add-weapon.mjs 21010015 21020015
```

The arguments are weapon ids from `https://api-v2.encore.moe/api/en/weapon`; `--all` takes
every weapon that `public/data/weapons.json` does not list yet. For each one the script writes
a still model to `public/models/weapons/<slug>.glb`, a copy in the size and place that it has
in a hand to `public/models/weapons/<slug>.held.glb` (the Resonator hall offers it to the
characters that use that type), a picture to
`public/art/weapons/<slug>.webp` and an entry to `public/data/weapons.json` (the `Weapon` type
in `src/lib/weapons.ts`). It needs the same tools as the character script. A weapon without a
3D model in the API is reported as failed. Effects of the game that have no main texture are
left out.

## Add stories

```bash
node scripts/add-story.mjs
node scripts/add-story.mjs --force
```

The script copies the story archive of `https://encore.moe/story` into the Library: the list to
`public/data/story.json`, the script of each story to `public/data/story/<id>.json` and the
pictures to `public/art/story/` (the `Story` types are in `src/lib/stories.ts`). Without
`--force` it only downloads what is missing. It does not need Blender. The scenes of the event
"Second Coming of Solaris" are not in the API response, so only its summary is shown.

## Add the gallery

```bash
node scripts/add-gallery.mjs
node scripts/add-gallery.mjs --force
```

The script copies the namecards, the titles and the achievements into the Gallery: the list,
with the name and the description of every achievement, to `public/data/gallery.json` (the
`Gallery` type is in `src/lib/gallery.ts`) and the pictures to `public/art/gallery/`. Without
`--force` it only downloads the pictures that are missing. It does not need Blender.

## Add the glossary

```bash
node scripts/add-glossary.mjs
```

The script copies the term explanations of the game to `public/data/glossary.json` (the `Term`
type is in `src/lib/glossary.ts`). It does not need Blender. The page `/glossary`, linked from
the Library, lists every term. In the stories, the character profiles and keepsakes, the area
reports and the Bestiary, the first mention of a term in a block of text gets a tooltip;
`isStoryTerm` in `src/lib/glossary.ts` leaves out the combat terms and the names that the texts
mostly use as ordinary words. The tooltip stands next to its word in browsers with CSS
anchor positioning, and in the middle of the screen in the others.

## Add the phone chats

```bash
node scripts/add-chat.mjs
node scripts/add-chat.mjs --force
```

The script copies the phone chats of the game to the page `/messages`, linked from the
Library: the list to `public/data/chat.json`, the messages of each conversation to
`public/data/chat/<id>.json` (the types are in `src/lib/chats.ts`) and the avatars, stickers
and photos to `public/art/chat/`. Without `--force` it only downloads the pictures that are
missing. It does not need Blender. Conversations without any message are left out. A few
messages have only their text key in the API; the page shows them as not available.

## Add the documents

```bash
node scripts/add-document.mjs
node scripts/add-document.mjs --force
```

The script copies the documents, notes, photos and recordings that can be found in the game to
the page `/documents`, linked from the Library: the list, with the full texts, to
`public/data/documents.json` (the types are in `src/lib/documents.ts`) and the pictures to
`public/art/documents/`. Without `--force` it only downloads the pictures that are missing. It
does not need Blender. Entries that the game has not filled in are left out. Most documents do
not record where they can be found, and the sound of the recordings is not copied.

## The exhibition hall

The Gallery room shows each collection on a curved wall inside a round colonnade. The hall is
an original low-poly model that is in Git, in `src/assets/gallery/hall.glb`. To change it,
edit `scripts/build-gallery.py` and run it:

```bash
blender --background --factory-startup --python scripts/build-gallery.py
```

It also runs inside an open Blender, where it only makes its own `Solaris_Gallery` scene. The
frames of the pieces are painted in the browser, by `src/three/pieceArt.ts`.

## Add the map

```bash
node scripts/add-map.mjs
node scripts/add-map.mjs --force
```

The script copies the regions, their areas and the two exploration reports of every area into
the Map room: the list, with the full text of the reports, to `public/data/map.json` (the
`WorldMap` type is in `src/lib/map.ts`) and the pictures to `public/art/map/`. Without
`--force` it only downloads the pictures that are missing. It does not need Blender. The API
has a description for some regions only.

## The floating map

The Map room shows the regions as floating islands, one per region, with a beacon for every
area. The islands are original low-poly models, so unlike the other models they are in Git, in
`src/assets/map/islands.glb`, and the build uploads them with the page. To change them, edit
`scripts/build-map.py` and run it:

```bash
blender --background --factory-startup --python scripts/build-map.py
```

It also runs inside an open Blender, where it only makes its own `Solaris_Map` scene. An area
stands on a pin of its island, in the order of `map.json`. A new region needs an island in the
script and an entry in `ISLANDS` in `src/three/WorldScene.tsx`; until then it is only in the
strip under the map.

## Walking in the Map room

The view of the Map room without walking is "Atlas", the floating islands. Walking, every region
is a flat land with one straight road. The areas stand beside it, left and right in turn, in the
order of their numbers, so the way is always forward and the sun always hangs ahead. Every area
has a landmark of its own, chosen from its name, with its picture on an easel. An area that the
visitor stands before is surveyed: a flag goes up, its number and side path turn golden, and a
needle on the ground points to the next one. Flags stay until the page is closed. The walk draws
a line of ink behind the visitor. The day turns to evening toward the far end, where gates lead to
the other regions, as the buttons of the regions do. A dragon circles over Huanglong, survey
drones cross the Black Shores, balloons drift over Rinascita and the northern lights hang over the
Frostlands. The gate behind the place of arrival leads back to the lobby.

The road is laid out in `src/lib/atlas.ts`, for however many areas a region has. The scene is
drawn by `src/three/AtlasScene.tsx`, and the land and the sky by `src/three/AtlasMap.tsx`.

The landmarks are original low-poly work that is in Git, in `src/assets/map/orrery.glb`, with its
layout in `orrery.json` beside it. To change it, edit `scripts/build-orrery.py`, which writes both
files, and run it:

```bash
blender --background --factory-startup --python scripts/build-orrery.py
```

It also runs inside an open Blender, where it only makes its own `Solaris_Orrery` scene. A new
area gets a landmark in `AREAS` in the script; until then it shows a pile of stones. A new region
gets small things for its ground in `scatter` in the script, and colors in `AIRS` in
`src/lib/atlas.ts`; until then it borrows those of the Black Shores.

## Add monsters

```bash
node scripts/add-monster.mjs --bosses
node scripts/add-monster.mjs 340000010 330000110
node scripts/add-monster.mjs --all
```

The arguments are monster ids from `https://api-v2.encore.moe/api/en/monster`; `--bosses` takes
the Overlord and the Calamity Class, and `--all` takes every monster. The script writes the list
of the Bestiary to `public/data/bestiary.json` (the `Monster` type is in
`src/lib/bestiary.ts`), the head pictures to `public/art/bestiary/` and the models to
`public/models/monsters/`, each with an idle clip and, where the API has them, an appearance,
walking, running, up to four attacks and a fall. It needs the same tools as the character
script. Monsters that share a model get one file, which a later run does not convert again
(`--force` does). A monster without a 3D model in the API is listed with its picture only. A
weapon or another part that has a skeleton of its own is left out; the script names it.

## The arena

The Bestiary room shows one monster at a time on a dais among standing stones. The arena is an
original low-poly model that is in Git, in `src/assets/bestiary/arena.glb`. To change it, edit
`scripts/build-bestiary.py` and run it:

```bash
blender --background --factory-startup --python scripts/build-bestiary.py
```

It also runs inside an open Blender, where it only makes its own `Solaris_Bestiary` scene.

## The Wilds: walking in the Bestiary

The view of the Bestiary without walking is "Arena". Walking, the room is not a corridor but an
open map: a camp that floats in the sky, and around it one island for every element, each with a
landmark of its own (a windmill tree, a crown of ice, a storm spire, a torn gate, a volcano, a
temple of light and the skull of a giant). Bridges lead from the camp to every island and from
each island to the next one. Every monster has a den on the island of its element, with the
strongest in the middle; it turns to watch a visitor who is close, and greets one. The buttons
of the elements jump to an island, and the way back to the lobby is the portal at the camp. Only
the nearest monsters are loaded, and the others show as a gem in the color of their rank. A
monster without a 3D model shows its head picture as a medal.

The map is original low-poly work that is in Git, in `src/assets/bestiary/wilds.glb`, with its
layout (what can be walked on, what is in the way and what turns) in `wilds.json` beside it. To
change it, edit `scripts/build-wilds.py`, which writes both files, and run it:

```bash
blender --background --factory-startup --python scripts/build-wilds.py
```

It also runs inside an open Blender, where it only makes its own `Solaris_Wilds` scene. Where the
dens are is in `src/lib/wilds.ts`; the scene is drawn by `src/three/WildsScene.tsx`.

## Add the echoes

```bash
node scripts/add-echo.mjs
node scripts/add-echo.mjs --force
```

The script writes the echoes and the Sonata sets of the Echo room to
`public/data/echo.json` (the `EchoArchive` type is in `src/lib/echoes.ts`) and the pictures
to `public/art/echo/`. Without `--force` it only downloads the pictures that are missing. It
does not need Blender. The API has no 3D model of an echo (its mesh is a placeholder object),
so run it after `add-monster.mjs`: each echo borrows the model of a Bestiary monster. The
`MonsterId` of an echo is its own id, not the id of a monster, so the script matches by name
(a Phantom may take the name without "Phantom: "), else by the folder of the idle clip, else
by the name without "Nightmare: " or "Reminiscence: ", else by the echo of
`ParentMonsterId`. Echoes that find no monster show their picture. The room itself is drawn
in the browser, by `src/three/ChamberScene.tsx`.

## The Spire: walking in the Echo room

The view of the Echo room without walking is "Chamber". Walking, the room is a road of piano
keys that winds inwards and upwards around a resonating trunk, from a record on the ground
floor to a stage with a tuning fork as high as a tower. The key under the walker sinks, shines
and plays a note, higher the further up it is; the sound button silences it too. Every echo of
the open kind (Echo, Phantom or Other modes) has a floating stand beside the road, and the
climb goes from cost 1 to cost 4. An echo that is far away is a crystal, then a picture of
light, and takes its body when the visitor comes close; at its stand, rings of sound climb
around it and the emblems of its Sonata sets circle above. Headphones, waves and bells arch
over the road, and harps, organ pipes, records, metronomes and a staff with its notes float
around it, over a sea of bars that move to a beat.

The model is original low-poly work that is in Git, in `src/assets/echo/spire.glb`, with its
layout (the numbers of the road, the start, the way out and what turns) in `spire.json` beside
it. To change it, edit `scripts/build-spire.py`, which writes both files, and run it:

```bash
blender --background --factory-startup --python scripts/build-spire.py
```

It also runs inside an open Blender, where it only makes its own `Solaris_Spire` scene. Where
the stands are is in `src/lib/spire.ts`; the scene is drawn by `src/three/SpireScene.tsx`, and
the keys by `src/three/Keyboard.tsx`.

## The lobby

The lobby is a corridor that the visitor walks along, with the door of a room at the left or
the right of every bay. The corridor is an original low-poly model that is in Git, in
`src/assets/lobby/corridor.glb`. The page repeats its bay once per room, so a new room only
needs an entry in `src/lib/rooms.ts`; where the doors stand is in `src/lib/corridor.ts`. To
change the model, edit `scripts/build-lobby.py` and run it:

```bash
blender --background --factory-startup --python scripts/build-lobby.py
```

It also runs inside an open Blender, where it only makes its own `Solaris_Lobby` scene.

There are three ways to look around, chosen in the top bar. "Tour" walks from door to door.
"First person" and "Third person" walk freely: WASD or the arrows, Shift to run, a drag to
look around, and a thumb stick on touch screens. A walker enters a room by walking into its
portal or with the key E. In the third-person view the visitor picks the Resonator who walks;
those without a `Walk` clip are listed in `src/lib/roam.ts`, so add a new one there if it
has none. The walking and the collisions are in `src/lib/roam.ts` and `src/three/Roamer.tsx`.
Some Resonators have their upper body, hair or tail in a model file of their own; the import
script joins them. `node scripts/add-character.mjs --models <id>` converts a Resonator again.

A Resonator stands by every door and says hello when the visitor comes near. Who it is and
what they say is set per room in `src/lib/rooms.ts`; the words are our own, not lines of the
game. The guards use light models with only two clips, in `public/models/guards/`, and only
those within two doors are shown. The walk through the Resonator Hall uses the same light
models, one for every Resonator. A light model also leaves out the shapes of the face (its
morph targets) when neither clip moves them, because they take tens of megabytes of graphics
memory and the walk stutters while they load. After adding or converting a Resonator, make the
light models again and upload them:

```bash
node scripts/build-guards.mjs
npm run upload
```

## Walking in the Armory, the Resonator Hall and the Library

The Gallery, the Glossary, the Document Archive and the Messages room can be walked through as
well, and are described further below. The walk of the Map room is described with its floating map above.

These rooms have the same three ways to look around. The one without walking is "List" in the
Armory, with one weapon on the stage, "Stage" in the Resonator Hall and "Ring" in the Library.
When walking, the Armory is a foundry and the Resonator Hall is a train (both described
below). The Library is one aisle between bookcases, with one book for every story:
the book that the visitor looks at comes out of the shelf and shows its cover. The categories
follow each other, each one under a board with its name, and their buttons jump to them. The
key E opens the report of the weapon,
the dossier of the Resonator or the script of the story. Only what is close by is loaded. The
walk through the Library starts at the story that was read last. The aisle is laid out in
`src/lib/shelves.ts` and drawn by `src/three/ShelfScene.tsx`. The address ending `?stage` shows a Resonator on the stage also to a
visitor who walks. The page around every walk is in `src/components/WingWalk.tsx`. All walks
use `src/three/Roamer.tsx`, which takes the floor of a room: its portals, what is in the way,
and where it ends, or for ground of another shape, which points can be stood on and, where it
is not flat, how high they are.

## The Express: walking in the Resonator Hall

Walking, the hall is a train that crosses the sky country, with one carriage for every element:
a frost lounge, a forge diner, a dynamo car, a garden car, a prism parlor and a void car, each
with its own furniture and something that turns below its roof. The Resonators stand beside the
windows, and a carriage is as long as its Resonators need. The way starts on the open deck at
the end of the train, where the portal leads back to the lobby, and ends at the engine. Outside,
the land, the sky and the rings that the train drives through are those of the carriage that the
visitor is in: after a new one is entered, the old land sinks away and the new one rises. A
whale of the sky swims beside the train, and the wheels knock on the rails; the sound button
silences them too. The buttons of the elements jump to a carriage.

The model is original low-poly work that is in Git, in `src/assets/express/express.glb`, with
its layout (the lengths of the parts, where the Resonators stand and what turns) in
`express.json` beside it. To change it, edit `scripts/build-express.py`, which writes both
files, and run it:

```bash
blender --background --factory-startup --python scripts/build-express.py
```

It also runs inside an open Blender, where it only makes its own `Solaris_Express` scene. The
train is put together in `src/lib/express.ts`; the scene is drawn by
`src/three/ExpressScene.tsx`, and the train and the country by `src/three/ExpressMap.tsx`.
A new element needs a carriage in the script and a name in `CAR_NAMES`; until then its
Resonators ride in the parlor.

## The Foundry: walking in the Armory

Walking, the Armory is a cavern with a lake of lava. In its middle a smith as tall as a tower
beats a blade on its anvil: every blow throws sparks, sends a ring of light over the floor and
rings out, the louder the closer the visitor stands. Five bridges lead to five forges, one for
every kind of weapon, with the weapons on a ring of stands around a landmark: the Anvil Yard
(broadblades), the Quenching Spring (swords), the Gunworks (pistols), the Piston Press
(gauntlets) and the Arcane Kiln (rectifiers). The light of a stand has the color of the rarity,
and a shaft of light stands over the best weapons. A sixth bridge leads back to the lobby, and
the buttons of the kinds jump to a forge. Only the weapons of the forge that the visitor is at
are loaded.

The model is original low-poly work that is in Git, in `src/assets/armory/foundry.glb`, with
its layout in `foundry.json` beside it. To change it, edit `scripts/build-foundry.py`, which
writes both files, and run it:

```bash
blender --background --factory-startup --python scripts/build-foundry.py
```

It also runs inside an open Blender, where it only makes its own `Solaris_Foundry` scene. The
stands and the floor are laid out in `src/lib/foundry.ts`; the scene is drawn by
`src/three/FoundryScene.tsx`, and the cavern, the smith and the lava by
`src/three/FoundryMap.tsx`. A new kind of weapon needs a forge in the script and a name in
`FORGE_NAMES`; until then its weapons share the Arcane Kiln.

## The Pop-up Lexicon: walking in the Glossary

The view of the Glossary without walking is "Ring". Walking, the visitor is as small as a
bookmark and walks on a dictionary that lies open on a desk at night. Every spread explains up to
eight terms, printed on its pages and on cards that stand up as the spread opens. For every first
letter a paper scene unfolds from the back of the book: the letter, a landscape and a thing whose
name starts with it. A walk over an outer edge turns the page, which carries the visitor over the
spine to the next spread. The letter buttons and the thumb index at the edges of the book open
the first spread of a letter.

Only one spread is drawn at a time. On the walk the spreads lie far apart along "z", so that a
place says which spread it is on. That layout is in `src/lib/popup.ts`, the turn is in
`src/three/PopupScene.tsx`, the book and the desk are drawn by `src/three/PopupMap.tsx`, and the
print of the pages by `src/three/popupPrint.ts`.

The model is original low-poly work that is in Git, in `src/assets/glossary/popup.glb`, with its
layout in `popup.json` beside it. The bend of the turning page is stored as shape keys. To change
the model, edit `scripts/build-popup.py`, which writes both files:

```bash
blender --background --factory-startup --python scripts/build-popup.py
```

It also runs inside an open Blender, where it only makes its own `Solaris_Popup` scene.

## The Endless Salon: walking in the Gallery

The view of the Gallery without walking is "Wall". Walking, the whole collection hangs on easels
along one ribbon with a half twist, after the strips of M. C. Escher. The namecards, the titles
and the achievement groups follow each other, each collection behind a gilded frame that is
walked through, and their buttons jump to it. After one round the visitor walks on the underside
of where they began, and after two they are home: the way has no end. The floor is a
tessellation that slowly turns from squares into fish and back, small mannequins carry paintings along the rims,
and around the ribbon float a painting mannequin, endless stairs, an impossible triangle,
frames within frames and a sky painted in strokes. Only the pictures close by are painted.

The visitor walks on flat ground, and the page bends the world around them, so
`src/three/Roamer.tsx` needs nothing special. The bending is in `src/lib/mobius.ts`, which also
spreads the pieces over the ribbon, however many there are. The scene is drawn by
`src/three/MobiusScene.tsx`, and the ribbon and the sky by `src/three/MobiusMap.tsx`.

The model is original low-poly work that is in Git, in `src/assets/gallery/mobius.glb`, with its
layout in `mobius.json` beside it. To change it, edit `scripts/build-mobius.py`, which writes
both files, and run it:

```bash
blender --background --factory-startup --python scripts/build-mobius.py
```

It also runs inside an open Blender, where it only makes its own `Solaris_Mobius` scene. The
shape of the ribbon is in both the script (`frame`) and the page (`frameAt`), so change them
together.

## The Drowned Archive: walking in the Document Archive

The view of the Document Archive without walking is "Ring". Walking, the visitor arrives by diving
bell on the floor of the sea. Every kind of document has its own depth, and the buttons of the
kinds lead there: a meadow of bottled letters in the sunlit shallows, a reef where clams keep the
pictures, a grotto of gramophones for the recordings, and an abyss of carved steles for the text of
unknown origin. A path winds through each depth, with one stand for every document and the ribs of
a wreck where the documents of another region begin. A sheet unrolls above the stands that are
near. At the stand of the visitor the cork leaves the bottle, the clam opens, the record turns or
the stones circle faster, with bubbles and a few notes. Schools of paper fish part around the
visitor, a whale, rays and jellyfish pass by, and every path ends at a landmark: an octopus that
reads, a camera as big as a house, the ribs of a whale around a horn, and the head of an unknown
scholar. Only what is close by is drawn.

The model is original low-poly work that is in Git, in `src/assets/documents/trench.glb`, with
its layout in `trench.json` beside it. To change it, edit `scripts/build-trench.py`, which writes
both files, and run it:

```bash
blender --background --factory-startup --python scripts/build-trench.py
```

It also runs inside an open Blender, where it only makes its own `Solaris_Trench` scene. The
stands and the floor are laid out in `src/lib/trench.ts`; the scene is drawn by
`src/three/TrenchScene.tsx`, and the sea around the stands by `src/three/TrenchMap.tsx`. The
winding of the path is in both the script (`center`, `base`) and the page, so change them
together.

## The Night Exchange: walking in the Messages room

The view of the Messages room without walking is "Ring". Walking, the visitor crosses the roofs of
a telephone city at night, from one roof to the next over bridges, while a second city hangs
upside down in the sky: the other end of every line. Every private chat is a telephone booth with
the face of the contact on its screen, eight to a roof, in the order of the names, which the signs
over the gates tell. Every group chat is a round table with a chair for each member. At the booth
of the visitor the telephone rings and comes off the hook, a bubble types and then shows the first
words of the chat, and a line of light climbs from the lamp to the city above. Pigeons fly off
their wires, letters folded into planes pass by, an air ship types along, and two tins as big as
towers talk over a string. The private lines end at a giant operator before a switchboard, the
group lines at a great bell. The key E opens the chat. Only what is close by is drawn.

The model is original low-poly work that is in Git, in `src/assets/messages/exchange.glb`, with
its layout in `exchange.json` beside it. To change it, edit `scripts/build-exchange.py`, which
writes both files:

```bash
blender --background --factory-startup --python scripts/build-exchange.py
```

It also runs inside an open Blender, where it only makes its own `Solaris_Exchange` scene. The
roofs, the stands and the floor are laid out in `src/lib/exchange.ts`; the scene is drawn by
`src/three/ExchangeScene.tsx`, and the two cities around the chats by
`src/three/ExchangeMap.tsx`.

## The Unfinished Road: walking in the Loading Screens room

```bash
node scripts/add-loading.mjs
```

This writes `public/data/loading.json` and `public/art/loading/`: every loading screen of the
game with the tips shown on it. Screens that share a picture become one entry. The pictures are
shrunk to 1280 pixels wide with ffmpeg (set `FFMPEG` to its path when it is not on PATH). Run it
again with `--force` to download every picture again. The wing of a screen comes from the file
name of its picture; a name that matches no part of the journey goes to "Chronicles".

The page is `/loading`. "Ring" shows one wing as a ring of panels. In "First person" and "Third
person" the visitor walks along a road in the sky that is still being built: the tiles fly into
place just ahead, little robots carry the next ones, and each picture sharpens from big blocks as
the visitor comes closer. The card below it turns through its tips. A puzzle at the end gets its
last piece.

The model is original low-poly work that is in Git, in `src/assets/loading/road.glb`, with its
layout in `road.json` beside it. To change it, edit `scripts/build-road.py`, which uses
`scripts/lowpoly.py`, and run:

```bash
blender --background --factory-startup --python scripts/build-road.py
```

The billboards and the floor are laid out in `src/lib/loading.ts`; the scene is drawn by
`src/three/RoadScene.tsx` and `src/three/LoadingMap.tsx`.

## The Spilled Satchel: walking in the Items room

```bash
node scripts/add-items.mjs
```

This writes `public/data/items.json` (the `Item` type is in `src/lib/items.ts`) and
`public/art/items/`: every item of the game that has a name, with what it does, its story and
its icon. Entries that the source lists twice appear once. The icons are shrunk to 192 pixels
with ffmpeg (set `FFMPEG` to its path when it is not on PATH). Without `--force` it only
downloads what is new. It does not need Blender.

The page is `/items`. "Ring" shows one wing as a ring of panels. In "First person" and "Third
person" the visitor, as small as a thimble, walks along a measuring tape over a giant's table
where a satchel has spilled. Every item stands on a spool, a pile of buttons, a stack of
matchboxes or a pile of books, with a ring in the color of its rarity; it hops up when the
visitor comes to it. Jars, a ticking watch, a music box and other great things lie around, which
differ from wing to wing, wind-up beetles run along the table, and at the end the satchel lifts
its flap.

The model is original low-poly work that is in Git, in `src/assets/items/satchel.glb`, with its
layout in `satchel.json` beside it. To change it, edit `scripts/build-satchel.py`, which uses
`scripts/lowpoly.py`, and run:

```bash
blender --background --factory-startup --python scripts/build-satchel.py
```

The stands and the floor are laid out in `src/lib/items.ts`; the scene is drawn by
`src/three/SatchelScene.tsx` and `src/three/SatchelMap.tsx`.

## The Chatter Market: walking in the Dialogues room

```bash
node scripts/add-dialogues.mjs
```

This writes `public/data/dialogues.json` (the `Dialogue` type is in `src/lib/dialogues.ts`) and
one file for every group in `public/data/dialogues/`: the NPC dialogues of the game, the talk
that is overheard in its streets. The source names its groups only in Chinese, so a group is
titled by who speaks in it, and its region is read from the words and the version number in that
name. Groups without lines, test groups and groups that repeat another one are left out. Without
`--force` it only downloads what is new. It needs neither ffmpeg nor Blender.

The page is `/dialogues`. "Ring" shows one region as a ring of panels. In "First person" and
"Third person" the visitor walks up a market street, one for every region. The townsfolk of each
group stand before a stall; when the visitor comes to them, a speech balloon plays their talks
line by line and the one who speaks hops. Pigeons take wing, bunting sways, cats wag their
tails, and the bell of the tower at the end of the street rings.

The model is original low-poly work that is in Git, in `src/assets/dialogues/chatter.glb`, with
its layout in `chatter.json` beside it. To change it, edit `scripts/build-chatter.py`, which
uses `scripts/lowpoly.py`, and run:

```bash
blender --background --factory-startup --python scripts/build-chatter.py
```

The groups and the floor are laid out in `src/lib/dialogues.ts`; the scene is drawn by
`src/three/ChatterScene.tsx`, `src/three/ChatterMap.tsx` and `src/three/balloon.ts`.

## Cube Island

```bash
node scripts/add-cubes.mjs
```

The script downloads the cubes of the Cubie Derby from the 3D viewer of encore.moe, converts
them to `public/models/cubes/` and writes `public/data/cubes.json` and `public/art/cubes/`.
Name some cubes (`node scripts/add-cubes.mjs jinhsi suisui`) to import only those. It needs
the same tools as `add-character.mjs`. The list of the API names some animation files that are
not on its server; a cube without a hop clip is lifted by the page instead.

"Cube Island" at `/cubes` is a big island in the sea where all cubes hop about. A cube stops
and greets a walker who comes near; seen from above, a click on a cube flies the camera to it.
`scripts/build-cubes.py` models the island:

```bash
blender --background --factory-startup --python scripts/build-cubes.py
```

It writes `src/assets/cubes/island.glb` and `island.json`. Every mesh of the island gets a
small bevel and a Subdivision Surface of level 2, applied before the export, and is shaded
smooth. The cube models of the game are only shaded smooth: subdividing thirty of them would
cost millions of triangles and tear them open along their texture seams. The height of the
ground is computed twice, in the script and in `src/lib/cubes.ts`, so keep the two alike.

## The search box

One search box covers the Resonators, weapons, monsters, echoes, stories and documents. The
search button of every room opens it, as do Ctrl+K and `/`. It reads the lists in
`public/data/` when it is first opened, so there is no index to build. Of the stories it
searches the names and summaries, not the scripts in `public/data/story/`. The code is in
`src/lib/search.ts` and `src/components/GlobalSearch.tsx`.

## The memory of a visit

The museum remembers, in the `localStorage` of the browser: the favorites (Resonators,
weapons, monsters, echoes, stories and documents), the stories and documents that are marked
as read, and the page where each story was left. The lists show a sign on these entries, the
Library opens at the story that was read last, the lobby offers to continue it, and the search
box can show the favorites only. Nothing is sent to a server, and another browser or device
starts empty. The code is in `src/lib/visits.ts`.

## The sound of the rooms

Every room has its own quiet music, air and small sounds. Web Audio makes them while they
play, so there are no audio files to upload. A browser only allows sound after the visitor has
pressed something, so it starts with the first click or key. The button beside the search
button turns it off, and the browser remembers that. The sound gets quieter while a voice line
plays and stops while the tab is hidden. The rooms are described in `src/lib/soundscapes.ts`
and played by `src/lib/ambience.ts`.

## Deploy to shared hosting

Manual: run `npm run build`, then upload the **contents** of `dist/` (including `.htaccess`)
to the web folder, usually `public_html/`.

Automatic: add the repository secrets `FTP_SERVER`, `FTP_USERNAME` and `FTP_PASSWORD`.
Pushing to `main` then builds and uploads the site over FTPS. `models/`, `data/`, `art/` and
`audio/` are not in Git, so upload them from your computer with the script below.

### Upload the assets

Put the same three values in `.env.local`, which Git ignores:

```
FTP_SERVER=ftp.example.com
FTP_USERNAME=name
FTP_PASSWORD=secret
```

```bash
npm run upload -- --check
npm run upload -- --dry-run
npm run upload
```

`--check` only looks for files that the data names but that are not in `public/`, and needs
no server. `--dry-run` lists what would be uploaded. Without an option the script uploads the
new and changed files, the lists in `data/` last, and then checks that every file is on the
server with the right size. It never deletes a file on the server. Run it again after a lost
connection to continue.

`FTP_DIR` is the web folder (default `public_html`; use `./` if the account starts there) and
`FTP_PORT` is only needed for an unusual port. The script remembers the uploaded files in
`work/upload-assets.json`. A file that it has no record of, and that has the right size on the
server, counts as uploaded, except for the data files, which it sends again.

### Link previews

The host needs PHP (7.4 or newer). `public/share.php` answers every page address with
`index.html` plus the title and the Open Graph tags of that page, so a shared link shows a
preview in Discord and elsewhere. It reads `data/` and `art/` on the server. `npm run dev` and
`npm run preview` do not run it; there only the tab titles change. A new room needs its name in
`ROOMS` in that file.

If the site lives in a subfolder, change `base` in `vite.config.ts`, `RewriteBase` in
`public/.htaccess`, and `server-dir` in `.github/workflows/deploy.yml`.
