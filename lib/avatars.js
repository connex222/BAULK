'use strict';
// The BAULK cast. Portrait files are optional: until they exist the TV and phones draw a stand-in.
// skin / hair / shirt colours drive the drawn stand-in so each character is recognisable.
const AVATARS = Object.freeze([
  { id: 'chalky', name: 'Charlie Chalkley', nickname: 'Chalky', tagline: 'Chalks his cue between every shot. And during.', file: 'avatar_01_chalky.jpg', face: 'face_01_chalky.jpg', look: { skin: '#E8B992', hair: '#D9D4C7', shirt: '#2E6FB7', style: 'bald' } },
  { id: 'kiss_kiss_kerry', name: 'Kerry Kettleborough', nickname: 'Kiss Kiss', tagline: 'Never a clean pot. Always a kiss on the way.', file: 'avatar_02_kiss_kiss_kerry.jpg', face: 'face_02_kiss_kiss_kerry.jpg', look: { skin: '#F1C7A5', hair: '#C2412D', shirt: '#E04F8C', style: 'long' } },
  { id: 'the_breaker', name: 'Bob Boothroyd', nickname: 'The Breaker', tagline: 'Hits the pack so hard the pub shakes.', file: 'avatar_03_the_breaker.jpg', face: 'face_03_the_breaker.jpg', look: { skin: '#D69B74', hair: '#2B1D14', shirt: '#B3261E', style: 'beard' } },
  { id: 'granny_pots', name: 'Edna Entwistle', nickname: 'Granny Pots', tagline: 'Pots everything. Including your pint.', file: 'avatar_04_granny_pots.jpg', face: 'face_04_granny_pots.jpg', look: { skin: '#EFC9AE', hair: '#E9E6F2', shirt: '#7B4FA6', style: 'bun' } },
  { id: 'the_professor', name: 'Percy Pemberton', nickname: 'The Professor', tagline: 'Works out every angle. Misses anyway.', file: 'avatar_05_the_professor.jpg', face: 'face_05_the_professor.jpg', look: { skin: '#E6B896', hair: '#6B6B6B', shirt: '#5C4A32', style: 'side' } },
  { id: 'screwback_steve', name: 'Steve Scattergood', nickname: 'Screwback', tagline: 'So much backspin the white comes home for tea.', file: 'avatar_06_screwback_steve.jpg', face: 'face_06_screwback_steve.jpg', look: { skin: '#C98E63', hair: '#111111', shirt: '#1F8A5B', style: 'spiky' } },
  { id: 'side_pocket_sal', name: 'Sally Sidebottom', nickname: 'Side Pocket', tagline: 'Middle bag specialist. Cool as a cucumber.', file: 'avatar_07_side_pocket_sal.jpg', face: 'face_07_side_pocket_sal.jpg', look: { skin: '#8D5A3B', hair: '#1A1110', shirt: '#F2B632', style: 'afro' } },
  { id: 'rack_attack_raj', name: 'Raj Rathore', nickname: 'Rack Attack', tagline: 'Racks them, cracks them, clears them.', file: 'avatar_08_rack_attack_raj.jpg', face: 'face_08_rack_attack_raj.jpg', look: { skin: '#B07A52', hair: '#0E0B0A', shirt: '#2A9FD6', style: 'quiff' } },
  { id: 'in_off_ian', name: 'Ian Inglethorpe', nickname: 'In-Off', tagline: 'Has potted the white more than any other ball.', file: 'avatar_09_in_off_ian.jpg', face: 'face_09_in_off_ian.jpg', look: { skin: '#F0C4A0', hair: '#B5832F', shirt: '#E2E2E2', style: 'mop' } },
  { id: 'cushion_carol', name: 'Carol Cushworth', nickname: 'Cushions', tagline: 'Three cushions minimum. Every shot.', file: 'avatar_10_cushion_carol.jpg', face: 'face_10_cushion_carol.jpg', look: { skin: '#E9BC9A', hair: '#E0B84A', shirt: '#127A3E', style: 'bob' } },
  { id: 'lucky_len', name: 'Len Lightfoot', nickname: 'Lucky', tagline: 'Never meant it. Never cares.', file: 'avatar_11_lucky_len.jpg', face: 'face_11_lucky_len.jpg', look: { skin: '#E2AE88', hair: '#7A4A26', shirt: '#E8443A', style: 'cap' } },
  { id: 'the_duchess', name: 'Davina Dorrington-Smythe', nickname: 'The Duchess', tagline: 'Plays in pearls. Wins in pearls.', file: 'avatar_12_the_duchess.jpg', face: 'face_12_the_duchess.jpg', look: { skin: '#F3D0B8', hair: '#3B2416', shirt: '#1E2747', style: 'updo' } }
].map(a => Object.freeze(a)));
const BY_ID = Object.freeze(Object.fromEntries(AVATARS.map(a => [a.id, a])));
function freeAvatars(players) {
  const used = new Set(players.map(p => p.avatarId).filter(Boolean));
  return AVATARS.filter(a => !used.has(a.id));
}
module.exports = { AVATARS, BY_ID, freeAvatars };
