/*
 * BAULK announcer: every line the compere can say, one MP3 per line in /assets/vo/<key>.mp3.
 * Shared by the TV (served at /shared/announcer.js), the prompt generator and the tests, so the
 * file names in the Creative Claw prompt always match what the game asks for.
 * Players are announced by their character's name: everyone picks a different character.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./avatars').AVATARS, require('./tables').TABLES);
  else root.BaulkAnnouncer = factory([], []); // the TV only needs forCallout; file keys are built from ids
}(typeof self !== 'undefined' ? self : this, function (AVATARS, TABLES) {
  'use strict';
  // Call-outs, matched to the big on-screen text from the rules.
  const CALLS = [
    ['double', 'Double!', t => t === 'DOUBLE!'],
    ['treble', 'Treble!', t => t === 'TREBLE!'],
    ['what_a_shot', 'What a shot!', t => t === 'WHAT A SHOT!'],
    ['bank_shot', 'Bank shot!', t => t === 'BANK SHOT!'],
    ['plant', 'What a plant!', t => t === 'PLANT!'],
    ['rattled', 'Ooh, rattled the jaws.', t => t === 'RATTLED THE JAWS'],
    ['killed', 'Killed!', t => t === 'KILLED!'],
    ['life_lost', 'That\'s a life gone.', t => /LIFE LOST/.test(t)],
    ['foul', 'Foul!', t => /^FOUL/.test(t)],
    ['in_off', 'In-off!', t => t === 'IN-OFF' || t === 'IN-OFF ON THE BLACK'],
    ['game_shot', 'Game shot!', t => t === 'GAME SHOT!'],
    ['on_the_black', 'On the black.', t => t === 'ON THE BLACK'],
    ['on_solids', 'Solids it is.', t => t === 'ON SOLIDS'],
    ['on_stripes', 'Stripes it is.', t => t === 'ON STRIPES'],
    ['black_on_break', 'Black on the break! Back on the spot.', t => /^BLACK ON THE BREAK/.test(t)],
    ['black_too_early', 'Oh no! The black\'s gone down too early!', t => t === 'BLACK TOO EARLY!'],
    ['extra_life', 'The black! Extra life!', t => /EXTRA LIFE/.test(t)],
    ['last_one_standing', 'Last one standing!', t => t === 'LAST ONE STANDING!'],
    ['golden_pocket', 'Golden pocket! Double points!', t => /^GOLDEN POCKET/.test(t)],
    ['table_cleared', 'Table cleared!', t => /^TABLE CLEARED/.test(t)],
    ['rerack', 'Re-rack!', t => t === 'RE-RACK!'],
    ['time', 'Time! That\'s the last round.', t => /^TIME!/.test(t)],
    ['nine_back', 'Nine goes back on the spot.', t => t === 'NINE BACK ON THE SPOT'],
    ['knocked_out', 'Knocked out!', t => t === 'KNOCKED OUT!'],
    ['nailed_it', 'Nailed it!', t => t === 'NAILED IT!'],
    ['out_of_tries', 'Out of tries. Unlucky.', t => t === 'OUT OF TRIES'],
    ['next_trick', 'Next trick!', t => t === 'NEXT TRICK'],
    ['tricks_done', 'That\'s all the tricks!', t => t === 'TRICKS DONE!'],
    ['times_up', 'Time\'s up!', t => t === 'TIME\'S UP!']
  ];
  const LINES = [];
  for (const [key, text] of CALLS) LINES.push({ key, text, group: 'Call-outs' });
  for (const t of TABLES) LINES.push({ key: 'table_' + t.id, text: 'Tonight\'s table... ' + t.name + '!', group: 'Table names (frame intro)' });
  for (const a of AVATARS) LINES.push({ key: 'break_' + a.id, text: a.nickname + ' to break.', group: 'Whose break' });
  for (const a of AVATARS) LINES.push({ key: 'play_' + a.id, text: a.nickname + ' to play.', group: 'Whose turn' });
  for (const a of AVATARS) LINES.push({ key: 'frame_' + a.id, text: 'And that\'s the frame to ' + a.nickname + '!', group: 'Frame won' });
  for (const a of AVATARS) LINES.push({ key: 'wins_' + a.id, text: a.nickname + ' wins the match!', group: 'Match won' });
  LINES.push({ key: 'team_wins', text: 'And the winning team takes it!', group: 'Match won' });
  LINES.push({ key: 'draw', text: 'It\'s a draw! Honours even.', group: 'Match won' });

  /** Which line goes with a call-out's on-screen text, or null. */
  function forCallout(text) { for (const [key, , test] of CALLS) if (test(String(text || ''))) return key; return null; }
  return { LINES, forCallout };
}));
