# BAULK

TV + phone party pool on **twenty crazy tables**. The TV is the table. Each player's phone is their cue: touch the table to aim, set spin on the cue-ball dial, then **pull down and let go** to shoot.

- **Twenty tables, 1 to 10 pockets:** The Local, Round Table, Honeycomb, Three Corners, Dog-Leg, The Peanut, Crossroads, The Diamond, Bow Tie, Swiss Cheese, Five Star, Stop Sign, Racetrack (centre barrier), Bumper Bar (pinball bumpers), The Doughnut (round island), Sweetheart, Zig-Zag, The Big One, Last Orders (one pocket) and Horseshoe.
- **Real physics:** balls slide then roll, follow and screw-back, side spin off the cushions, cloth friction, rattling jaws. The server plays every shot, so all screens agree.
- **Real-looking balls:** each ball is drawn as a lit 3D sphere. The numbers and stripes turn as it rolls.
- **Real sounds:** ball clicks, cushion thuds, pocket drops and rolling cloth are modelled from the physics. Creative Claw recordings replace them when present.
- **Announcer:** a recorded pub compere calls the table, the turns, the big shots and the winner. Lines come from `ANNOUNCER_PROMPT.txt` (Creative Claw) and drop into `public/assets/vo/`; until then the game is simply quiet.
- **Modes:** 8-Ball (teams for 3+ players), Killer, Pot Luck (golden ×2 pocket), 9-Ball, Cut-Throat (3-5 players), Trick Shots (great solo), Speed Pool (60-second visits), Free Play. 1 to 8 players, 1 / best of 3 / best of 5 frames.
- **Play the computer:** on your own (or short of players), the captain adds up to 3 computer players from the phone lobby: **Easy**, **Pub** or **Pro**. They take their shots on the TV with the same real physics.
- **Tables per frame:** Roulette (random, with a spinning reel on the TV), Grand Tour (all twenty in turn) or one chosen table.
- **Aiming help per player:** Easy, Normal or Pro.

---

## Files

| File | What it does |
|---|---|
| `server.js` | The referee. Hosts the pages, runs rooms, plays every shot, applies the rules |
| `lib/tables.js` | The twenty table shapes, obstacles, pockets, racks and the aim guide (shared with the browser) |
| `lib/physics.js` | Ball physics: friction, spin, collisions, cushions, pockets |
| `lib/rules.js` | 8-Ball, Killer, Pot Luck, 9-Ball, Cut-Throat, Trick Shots, Speed Pool, Free Play |
| `lib/tricks.js` | Builds and proves the trick-shot challenges |
| `lib/avatars.js` | The 12-character cast |
| `public/tv.html` | The TV: table, 3D balls, cue, call-outs, scoreboard, table roulette |
| `public/phone.html` | The phone cue: join, lobby, aim, spin, pull-back power |
| `public/assets/js/balls.js` | Ray-traced pool balls |
| `public/assets/js/sound.js` | Modelled sounds, or recordings when present |
| `public/assets/js/avatar-art.js` | Portraits, with drawn stand-ins until the art arrives |
| `test/` | Physics, rules and full multiplayer tests |
| `BAULK_BIBLE.md` | Art and sound brief for Creative Claw |
| `ANNOUNCER_PROMPT.txt` | One-paste Creative Claw prompt for the 82 announcer lines |
| `lib/announcer.js` | Announcer line list and call-out matching |

---

## Put it online (Render), step by step

**1. Make a GitHub repository**
1. Go to github.com, sign in, click **New repository**.
2. Name it `BAULK`. Leave everything else as it is. Click **Create repository**.
3. Click **uploading an existing file**.
4. Unzip `baulk.zip`. Drag **everything inside the `baulk` folder** (not the folder itself) into the upload box. Skip `node_modules` if it is there.
5. Click **Commit changes**.

**2. Create the Render service**
1. Go to render.com, sign in, click **New +** then **Web Service**.
2. Pick the `BAULK` repository.
3. Fill in:
   - **Runtime:** Node
   - **Build Command:** `npm install`
   - **Start Command:** `node server.js`
   - **Instance type:** Free
4. Click **Create Web Service**. Wait for the log to say `BAULK running on port ...`.

(Or choose **Docker** as the runtime: the `Dockerfile` runs the physics and rules tests before going live.)

**3. Play**
1. On the TV or laptop, open `https://<your-render-name>.onrender.com/tv` and press **OK** (this switches the sound on).
2. Everyone scans the QR code on the TV, or opens `/phone` and types the 4-letter code.
3. The first person to join is the **captain**. They pick the game and tables, then press **Start**.

> **Free Render note:** the free service sleeps after 15 minutes unused. The first visit after that takes up to a minute. Open the TV page a minute before people arrive.

---

## Test on your own computer first (optional)

1. Install Node.js (the LTS version) from nodejs.org.
2. Open a terminal in the `baulk` folder.
3. Run `npm install`, then `npm test` (should end with `party: OK`).
4. Run `npm start` and open `http://localhost:3000/tv`.
5. Phones on the same Wi-Fi can join at `http://<your-computer's-IP>:3000/phone`.

---

## How to play (phone)

1. **Aim:** touch or drag on the table. The dotted line shows where the white goes.
2. **Fine-tune:** drag left or right on the striped strip for tiny turns.
3. **Spin:** touch the white ball dial. Top = follow through, bottom = screw back, sides = side spin off the cushions.
4. **Shoot:** put your thumb on **Pull down, let go**, drag down for power, then let go. Slide back up before letting go to cancel.
5. **Ball in hand:** tap **Move the white**, then touch where you want it.

**TV keys:** `F` full screen, `M` mute.
**Captain menu (☰):** skip an absent player, re-rack (Free Play), end the game.
