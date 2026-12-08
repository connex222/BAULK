# BAULK: Master Game, Graphics and Sound Bible

**One document, three builders.** Claude owns code, physics and rules. Creative Claw (or ChatGPT) owns the portraits, sounds and announcer voice. If something here changes, update this file first.

---

## 1. The game in one paragraph

BAULK (rhymes with "fork": the line you break from) is a TV + phone party pool game. The TV is the table, seen from directly above under warm pool-hall lamps. Each player's phone is their cue: touch to aim, set spin on the cue-ball dial, then pull down and let go to shoot. There are **twenty differently shaped tables** with **1 to 10 pockets**, some with islands and pinball bumpers in the middle. The server plays every shot with real physics (sliding, rolling, follow, screw-back, side spin off the cushions, rattling jaws), and the TV replays it with ray-traced 3D balls and modelled sounds. Eight modes: 8-Ball (teams when there are more than two players), Killer, Pot Luck, 9-Ball, Cut-Throat, Trick Shots, Speed Pool and Free Play. 1 to 8 players.

## 2. The twenty tables

| # | Table | Shape | Pockets | Cloth | Personality |
|---|---|---|---|---|---|
| 1 | The Local | Rectangle | 6 | Green | A proper pub table |
| 2 | Round Table | Circle | 5 | Blue | No corners to hide in |
| 3 | Honeycomb | Hexagon | 6 | Burgundy | Angles everywhere |
| 4 | Three Corners | Triangle | 3 | Purple | Every pocket counts |
| 5 | Dog-Leg | L-shape | 7 | Teal | A corner you cannot see round |
| 6 | The Peanut | Figure of eight | 4 | Burnt orange | Mind the waist |
| 7 | Crossroads | Plus sign | 8 | Dark green | Four dead ends |
| 8 | The Diamond | Rhombus | 4 | Charcoal | Tight pockets, wild angles |
| 9 | Bow Tie | Pinched hexagon | 6 | Red | Pockets at each pinch |
| 10 | Swiss Cheese | Rectangle + 4 drop holes | 10 | Mustard | Holes in the middle of the cloth |
| 11 | Five Star | Five-point star | 5 | Terracotta | A pocket on every point |
| 12 | Stop Sign | Octagon | 8 | Red | Nowhere is safe |
| 13 | Racetrack | Stadium + centre barrier | 8 | Grass green | Go the long way round |
| 14 | Bumper Bar | Rectangle + 4 pinball bumpers | 6 | Royal blue | Bumpers kick the ball back faster |
| 15 | The Doughnut | Circle + round island | 6 | Pink | The hole is not a pocket |
| 16 | Sweetheart | Heart | 6 (2 are drop holes) | Raspberry | All curves |
| 17 | Zig-Zag | Two offset rectangles | 6 | Petrol | Corners in odd places |
| 18 | The Big One | Long rectangle (3.1 m) | 6 | Dark green | Snooker-sized |
| 19 | Last Orders | Rectangle + 1 big drop hole | 1 | Brown | One pocket, roll them in gently |
| 20 | Horseshoe | U-shape | 6 | Olive | Lucky for some |

**Obstacles:** islands are wooden blocks with a cushion all round (they bounce like a rail); bumpers are red pinball posts with a chrome cap that add a kick to a firm hit. Neither is a pocket. Each table's cloth colour lives in `lib/tables.js`.

**Hard rule: never draw the playing table or the balls as images.** The code draws them so every pixel matches the physics. Art supplies everything *around* the table.

## 3. Avatars (portraits)

12 characters. Same quality and style as the OCHE cast: **HQ cartoon caricature, full body, painterly detail, warm rim light, dark vignette background, 1024 × 1536 PNG**. Each one holds or leans on a pool cue. **Done:** the 12 portraits are in the game. The 1024 × 1536 PNG originals were shrunk to `public/assets/img/avatars/avatar_NN_name.jpg` (640 × 960, full body, used on win screens) plus `face_NN_name.jpg` (360 × 480 head-and-shoulders crops, used in the small player boxes). To replace one, make a new PNG with the prompt below and ask Claude to process it. If a file is missing the game draws a stand-in from the colours in `lib/avatars.js`.

**Style line to add to every prompt:**
> High-quality cartoon caricature illustration, full body, standing, exaggerated friendly proportions, rich painterly detail, warm pool-hall lighting with a soft rim light, dark brown vignette background, 1024×1536 portrait, no text, no logos, no real people.

| File | Character | Prompt (add the style line) |
|---|---|---|
| `avatar_01_chalky.png` | **Charlie "Chalky" Chalkley**: chalks his cue between every shot, and during | Bald, cheerful man in his 60s with white side-tufts, blue polo shirt covered in blue chalk smudges, grinning while furiously chalking the tip of his cue, a cloud of blue chalk dust round his hands |
| `avatar_02_kiss_kiss_kerry.png` | **Kerry "Kiss Kiss" Kettleborough**: never a clean pot, always a kiss on the way | Confident woman in her 30s with long copper-red hair, pink satin bomber jacket, blowing a kiss, holding a cue over one shoulder, two pool balls touching on her belt buckle |
| `avatar_03_the_breaker.png` | **Bob "The Breaker" Boothroyd**: hits the pack so hard the pub shakes | Huge bearded man with a dark beard and red lumberjack shirt, sleeves rolled up, muscles straining, holding a cue like a lance, a cracked pool ball at his feet |
| `avatar_04_granny_pots.png` | **Edna "Granny Pots" Entwistle**: pots everything, including your pint | Sprightly grandmother with a lavender cardigan and silver bun, cat-eye glasses, sipping someone else's pint while sinking a shot behind her back |
| `avatar_05_the_professor.png` | **Percy "The Professor" Pemberton**: works out every angle, misses anyway | Lanky man in a brown tweed waistcoat and bow tie, grey side parting, protractor and pencil, chalk diagrams on a small blackboard, puzzled expression |
| `avatar_06_screwback_steve.png` | **Steve "Screwback" Scattergood**: so much backspin the white comes home for tea | Wiry young man with spiky black hair and a green tracksuit top, cue tucked low, a cue ball zooming backwards past him leaving speed lines |
| `avatar_07_side_pocket_sal.png` | **Sally "Side Pocket" Sidebottom**: middle-bag specialist, cool as a cucumber | Stylish Black woman with a big natural afro, mustard-yellow shirt, sunglasses pushed up, leaning casually on her cue, totally relaxed |
| `avatar_08_rack_attack_raj.png` | **Raj "Rack Attack" Rathore**: racks them, cracks them, clears them | Energetic South Asian man with a sharp black quiff and sky-blue shirt, holding a wooden triangle rack in one hand and cue in the other, big grin |
| `avatar_09_in_off_ian.png` | **Ian "In-Off" Inglethorpe**: has potted the white more than any other ball | Sheepish man with a sandy mop of hair, white shirt, staring in horror at a cue ball dropping into a pocket next to him |
| `avatar_10_cushion_carol.png` | **Carol "Cushions" Cushworth**: three cushions minimum, every shot | Bubbly woman with a blonde bob, green blouse, drawing a zigzag bank-shot line in the air with her finger, cue under her arm |
| `avatar_11_lucky_len.png` | **Len "Lucky" Lightfoot**: never meant it, never cares | Scruffy grinning man in a red baseball cap and red T-shirt, horseshoe pendant, four-leaf clover in his cap, shrugging while balls fall behind him |
| `avatar_12_the_duchess.png` | **Davina "The Duchess" Dorrington-Smythe**: plays in pearls, wins in pearls | Elegant older woman in a navy velvet gown and pearl necklace, dark hair in an updo, holding a gold-trimmed cue like a sceptre, one eyebrow raised |

## 4. Sound (Creative Claw)

**Done:** the sounds are in `public/assets/sfx/`. The impact sounds were cleaned up (hiss and hum tails cut so each is a crisp hit; `cue_strike_2` and `cushion_2` were unusable and were rebuilt from the good takes). Put replacement files there as **MP3**. Every file is optional: anything missing uses the built-in modelled sound. Keep files **dry, close-mic'd, no music, no reverb tails**, trimmed tight to the start of the sound (the game syncs them to the physics to the millisecond).

| File | Length | What it is | Creative Claw prompt |
|---|---|---|---|
| `ball_click_1.mp3` … `ball_click_4.mp3` | 0.1–0.3 s | Two pool balls colliding | "Single sharp click of two phenolic resin pool balls colliding, medium strength, close mic, dry room, no reverb" (make 4 variations) |
| `cushion_1.mp3`, `cushion_2.mp3` | 0.2–0.4 s | Ball hitting a cushion | "A pool ball thudding into the rubber cushion of a slate pool table, dull muffled thump with slight wood resonance, close mic, dry" |
| `pocket_drop_1.mp3`, `pocket_drop_2.mp3` | 1–1.5 s | Ball dropping into a pocket and rolling down the return | "A pool ball dropping into a corner pocket then rolling down the internal ball-return gully and knocking against other balls, close mic, dry" |
| `cue_strike_1.mp3`, `cue_strike_2.mp3` | 0.1–0.2 s | Leather cue tip on the cue ball | "Leather cue tip striking a pool cue ball, crisp short tock, close mic, dry" |
| ~~`break_1.mp3`~~ | n/a | Not used | Removed: a recorded break had its own clicks baked in that did not match the balls on screen. The break is now made of the real collision sounds, each timed by the physics. |
| `rolling_loop.mp3` | 2–4 s, seamless loop | Balls rolling over cloth | "Seamless loop of pool balls rolling softly over baize cloth, low rumble, no clicks" |
| `crowd_cheer.mp3` | 2–3 s | Pub crowd cheer | "Small friendly pub crowd cheering a great pool shot, British, warm" |
| `crowd_roar.mp3` | 3–4 s | Big roar | "Packed pub erupting in a huge roar and applause after an incredible trick shot" |
| `crowd_groan.mp3` | 1.5–2 s | Groan | "Pub crowd groaning sympathetically at a missed pool shot" |
| `crowd_ooh.mp3` | 1–2 s | Ooh | "Pub crowd going 'ooooh' as a pool ball rattles in the jaws and stays out" |
| `crowd_applause.mp3` | 3–5 s | Winner applause | "Warm pub applause and whistles for the winner of a pool match" |
| `sting_win.mp3` | 2–3 s | Win sting | "Short triumphant brass-and-guitar sting for winning a pub pool match, retro British TV game show" |
| `sting_foul.mp3` | 0.5–1 s | Foul | "Short comedic 'wah-wah' muted trombone for a foul in a pool game" |
| `ui_join.mp3` | 0.3–0.6 s | Player joins | "Bright two-note chime, a new player joining a party game" |
| `ui_turn.mp3` | 0.2–0.4 s | Your turn | "Soft single wooden knock chime, your turn" |
| `ambience_hall.mp3` | 30–60 s, loop | Room tone | "Seamless loop of a quiet British pool hall at night: distant murmur, glasses clinking, no music" |
| `music_lobby.mp3` | 60–90 s, loop | Lobby music | "Laid-back cool jazz-funk loop for a pool hall lobby screen, walking bass, brushed drums, loopable, no vocals" |

### Getting Creative Claw files into the game

Either drop the MP3/PNG files straight into `public/assets/...`, **or** list their Creative Claw links in `deployment/media.json` and the Docker build downloads them:

```json
{
  "public/assets/sfx/ball_click_1.mp3": "https://cdn.creativeclaw.co/...",
  "public/assets/img/avatars/avatar_01_chalky.png": "https://cdn.creativeclaw.co/..."
}
```

## 5. The caller

A recorded announcer: a warm Northern pub compere (an original voice, not an impression of anyone real). The browser's built-in robot voice is gone for good.

- **Lines:** 82 MP3s in `public/assets/vo/`, named `vo_<key>.mp3`. The list lives in `lib/announcer.js`; `ANNOUNCER_PROMPT.txt` is generated from it with `node tools/announcer-prompt.js` (the tests fail if they drift apart).
- **When it speaks (TV only):** the table name and who breaks at each frame intro; the big call-outs (DOUBLE!, FOUL, GAME SHOT! ...); "X to play" when the turn passes; the frame and match winner. SAFE and NO POT stay quiet because they happen all the time.
- **Players by character:** lines use the character's nickname ("Granny Pots to break"), never typed names, so every line can be pre-recorded.
- **Recorded:** all 99 lines are in (82 first session, 17 top-up for the new tables and modes) (MP3 mono 44.1 kHz 128k, peaks -1 dB). The test checks none go missing.
- **No pile-ups:** the frame intro says only the table name; "X to break" plays when the frame starts. When the voice is on it replaces the turn ding and the intro cheer, and the crowd plays at half volume.
- **Optional:** if `vo_double.mp3` is missing the announcer is off for the session (one request, no errors). Lines queue; stale ones (over 4 s late) are dropped; music ducks under the voice.

## 6. Rules summary

- **8-Ball:** break from behind the line. Table is open until someone pots after the break. Hit your own group first. Foul (in-off, missed everything, wrong ball first) gives the other side ball in hand anywhere. Black on the break goes back on the spot. Black before your group is cleared, or with a foul, loses the frame. More than two players: two teams, alternating shooters.
- **Killer:** one shot each. Pot any ball or lose a life. A foul also loses a life. Pot the black for an extra life. Table re-racks when it is nearly empty. Last player standing wins.
- **Pot Luck:** every ball scores its number. One pocket glows gold and doubles the score; it moves after every pot. Pot and you go again. Foul costs 5 points. Highest score after 8 rounds, or when the table is clear, wins.
- **9-Ball:** balls 1 to 9 in a diamond. Always hit the lowest ball first. Pot something and go again. Whoever pots the 9 legally wins, even on a combination or the break. A 9 potted on a foul goes back on the spot.
- **Cut-Throat (3 to 5 players):** the 15 balls are shared out in runs (three players: 1-5, 6-10, 11-15). Pot someone else's ball and you go again. When all your balls are gone you are knocked out. Last player with a ball left wins.
- **Trick Shots:** five challenges per frame: a pot, a plant, threading between two blockers, a bank, and a long pot. Each is built for the table being played and checked by the physics, including with a slightly-off aim, before it is used. Three tries each: 3 points first time, 2, then 1. Everyone plays the same layout. Most points wins.
- **Speed Pool:** one minute per visit on a fresh rack, timed by the server (the TV and phones show the clock). A ball in the pocket is a point; an in-off just costs time. The table re-racks if you clear it. Most balls wins.
- **Drop holes** (Swiss Cheese, Sweetheart, Last Orders): a fast ball skims straight across; a slow one drops in.
- **Free Play:** no rules, take turns, learn the tables. The captain can re-rack.
- **Computer players:** the captain adds up to 3 from the phone lobby (COMPUTER PLAYERS) and can change their skill or remove them. A bot lists the pots it can see, test-plays the best ones through the real physics and rules, then shoots with a human-sized wobble. Easy pots about 1 in 3, Pub about half, Pro about 2 in 3 and plays position and safeties. Bots pause if every human leaves.
- **Frames:** 1, best of 3 or best of 5. **Tables:** Roulette (random each frame), Grand Tour (all twenty in order) or one chosen table.
- **Aiming help** per player: Easy (long guide with ghost ball and both paths), Normal (guide to the first ball, short paths), Pro (short line only).
