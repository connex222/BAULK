#!/usr/bin/env node
'use strict';
// Writes ANNOUNCER_PROMPT.txt from lib/announcer.js, so the file names asked for always match the game.
// Run: node tools/announcer-prompt.js
const fs = require('fs'), path = require('path');
const { LINES } = require('../lib/announcer');
const groups = {};
for (const l of LINES) (groups[l.group] = groups[l.group] || []).push(l);
const DELIVERY = {
  'Call-outs': 'Punchy and excited, like reacting to the shot live. "Foul!" and "In-off!" a bit cheeky, "Black too early" a groan.',
  'Table names (frame intro)': 'Build-up drama: slight pause after "Tonight\'s table...", then land the name big.',
  'Whose break': 'Clear and confident, an MC introducing the break.',
  'Whose turn': 'Quick and friendly, conversational. These play a lot, so keep them short and light.',
  'Frame won': 'Celebratory, rising at the end.',
  'Match won': 'The biggest read of all: full champion announcement.'
};
let out = `BAULK - ANNOUNCER VOICE PROMPT (paste all of this into ChatGPT with Creative Claw)
=====================================================================================

Use Creative Claw's voiceover / text-to-speech tool to record ${LINES.length} short voice lines for a pub pool party game called BAULK, then give me ONE zip file.

THE VOICE (use the SAME voice and settings for every single line)
- A warm, cheeky Northern English pub compere, aged about 45. Friendly, a bit of a showman, quick wit.
- Think "local pub quiz host who loves the pool league", not a TV sports commentator.
- An ORIGINAL voice: do not imitate, clone or name any real person, celebrity or commentator.
- British English pronunciation. Natural, not robotic. Energetic but never shouting or distorted.

TECHNICAL
- Format: MP3, mono, 44.1 kHz, 128 kbps.
- Trim silence: no more than 0.05 s before the first word and 0.2 s after the last.
- Loudness: peak about -1 dB, every line at the same loudness.
- No music, no sound effects, no crowd, no reverb or echo. Just the voice, clean and dry.
- Each line is a separate file named EXACTLY as listed below (lowercase, underscores, .mp3).
- Say the text exactly as written. Character names are nicknames - read them naturally:
  "In-Off" = "in off", "Kiss Kiss" = "kiss kiss", "The Duchess" = "the duchess".

DELIVERY
`;
for (const g of Object.keys(groups)) out += `- ${g}: ${DELIVERY[g] || 'Natural and lively.'}\n`;
out += `\nTHE LINES (file name  ->  what to say)\n`;
for (const [g, list] of Object.entries(groups)) {
  out += `\n--- ${g} (${list.length}) ---\n`;
  for (const l of list) out += `vo_${l.key}.mp3  ->  ${l.text}\n`;
}
out += `
DELIVERABLE
- One zip file called baulk_vo.zip containing a folder called vo with all ${LINES.length} MP3 files inside.
- Before you send it, check: ${LINES.length} files, every name matches the list exactly, same voice throughout.
- If you cannot do all ${LINES.length} in one go, do them in batches by section and keep the same voice and settings.
`;
fs.writeFileSync(path.join(__dirname, '..', 'ANNOUNCER_PROMPT.txt'), out);
console.log('ANNOUNCER_PROMPT.txt:', LINES.length, 'lines');

// Lines added since the last recording session, as a short top-up prompt in the same voice.
const voDir = path.join(__dirname, '..', 'public', 'assets', 'vo');
const missing = fs.existsSync(voDir) ? LINES.filter(l => !fs.existsSync(path.join(voDir, 'vo_' + l.key + '.mp3'))) : [];
const extraFile = path.join(__dirname, '..', 'ANNOUNCER_PROMPT_NEW_LINES.txt');
if (missing.length) {
  let x = `BAULK - ANNOUNCER TOP-UP: ${missing.length} NEW LINES (paste into ChatGPT with Creative Claw)
=====================================================================================

I already have the BAULK announcer recorded. I need ${missing.length} more lines in EXACTLY the same voice.

SAME VOICE AS BEFORE
- If you still have the voice and settings from the first BAULK session, use them unchanged.
- If not, I will attach one of the original files (vo_table_round.mp3). Use Creative Claw's voice
  cloning on that file and record everything below with the cloned voice. It is our own
  game's announcer voice, made earlier with Creative Claw.
- A warm, cheeky Northern English pub compere, about 45. Original voice: not any real person.

TECHNICAL (same as before)
- MP3, mono, 44.1 kHz, 128 kbps. Peak about -1 dB, same loudness as the originals.
- Trim silence: at most 0.05 s before the first word, 0.2 s after the last.
- No music, effects, crowd, reverb or echo. Say the text exactly as written.
- File names EXACTLY as listed (lowercase, underscores, .mp3).

DELIVERY
`;
  for (const g of new Set(missing.map(l => l.group))) x += `- ${g}: ${DELIVERY[g] || 'Natural and lively.'}\n`;
  x += `\nTHE LINES (file name  ->  what to say)\n`;
  for (const g of new Set(missing.map(l => l.group))) {
    x += `\n--- ${g} ---\n`;
    for (const l of missing.filter(m => m.group === g)) x += `vo_${l.key}.mp3  ->  ${l.text}\n`;
  }
  x += `\nDELIVERABLE\n- One zip called baulk_vo_new.zip with a folder called vo holding all ${missing.length} MP3 files.\n- Check: ${missing.length} files, names exactly as listed, same voice as the originals.\n`;
  fs.writeFileSync(extraFile, x);
  console.log('ANNOUNCER_PROMPT_NEW_LINES.txt:', missing.length, 'lines');
} else if (fs.existsSync(extraFile)) fs.unlinkSync(extraFile);
