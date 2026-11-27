const assert = require('node:assert/strict');
const test = require('node:test');
const song = require('./song.js');

test('a lyric edit anchors the chord to the original character', () => {
  const line = { text: 'aaaa', chords: [{ ...song.namedChord('F#m11/C#'), at: 1 }] };
  const inserted = song.editLine(line, 'aaaaa', { start: 0, end: 0, type: 'insertText' });
  assert.equal(inserted.chords[0].at, 2);

  const deleted = song.editLine(inserted, 'aaaa', { start: 1, end: 1, type: 'deleteContentBackward' });
  assert.deepEqual(deleted, line);
  const parts = song.insertLines(line, 1, 1, ['', '']);
  assert.equal(parts[1].chords[0].at, 0);
  assert.deepEqual(song.joinLines(...parts), line);
});

test('ChordDrop and ChordPro keep exact positions across a round trip', () => {
  const original = song.readChordPro('{title: Example}\n[C7(b9,#11)/E]sol   [N.C.]lua\n');
  original.layout.chordGap = 12;
  original.layout.lyricSize = 21;
  original.library.push(song.namedChord('Bmaj9'));
  assert.deepEqual(song.readProject(song.projectText(original)), original);
  assert.deepEqual(song.readChordPro(song.writeChordPro(original)).lines, original.lines);

  const old = JSON.parse(song.projectText(original));
  delete old.library;
  delete old.layout;
  const imported = song.readProject(JSON.stringify(old));
  assert.equal(imported.library.length, 2);
  assert.deepEqual(imported.layout, song.empty().layout);
});

test('the library deduplicates repeated chords and keeps unused chords', () => {
  const original = song.readChordPro('[Am7]one [Am7]two [N.C.]three');
  assert.deepEqual(original.library.map(song.chordName), ['Am7', 'N.C.']);

  const updated = song.rememberChords({ ...original, lines: [song.blankLine()] });
  assert.deepEqual(updated.library, original.library);
  assert.deepEqual(song.transpose(updated, 1).library.map(song.chordName), ['Bbm7', 'N.C.']);
});

test('plain text keeps overlapping chords in their original columns', () => {
  const original = song.readChordPro('[Cmaj9]x[Dm11]y\t[G]z');
  assert.equal(song.writePlain(original), 'Cmaj9\n Dm11\n    G\nxy  z');
});

test('bulk editing keeps chords on changed lines after an insertion, and retains deleted chord rows', () => {
  const original = song.readChordPro('leve a [C]luz  na janela\nouve [F]o vento\nfica aqui');
  const edited = song.editLyrics(original, 'nova introducao\nmais leve a luz  na janela\nfica aqui');
  assert.deepEqual(edited.lines.map((line) => [line.text, line.chords.map((chord) => chord.at)]), [
    ['nova introducao', []],
    ['mais leve a luz  na janela', [12]],
    ['', [5]],
    ['fica aqui', []]
  ]);
});

test('a chord group preserves line breaks and relative offsets when pasted or moved', () => {
  const original = song.readChordPro('  [G]one [Dm]two\nthree\n   [C]four\nfive');
  const selection = [{ line: 0, index: 0 }, { line: 0, index: 1 }, { line: 2, index: 0 }];
  const block = song.chordBlock(original, selection);
  const copied = song.pasteBlock(original, block, 3, 4);
  assert.deepEqual(copied.lines.slice(3).map((line) => line.chords.map((chord) => chord.at)), [[4, 8], [], [5]]);
  const moved = song.pasteBlock(song.removeChordGroup(original, selection), block, 3, 4);
  assert.deepEqual(moved.lines.slice(0, 3).map((line) => line.chords.length), [0, 0, 0]);
  const withPattern = { ...moved, patterns: [{ name: 'Verse', rows: block }] };
  assert.deepEqual(song.readProject(song.projectText(withPattern)), withPattern);
});

test('page options survive a project round trip and invalid values fall back', () => {
  const original = song.empty();
  original.layout = { ...original.layout, titleSize: 30, titleAlign: 'center', pageNumbers: true };
  assert.deepEqual(song.readProject(song.projectText(original)).layout, original.layout);

  const broken = JSON.parse(song.projectText(original));
  broken.layout = { ...broken.layout, titleSize: 99, titleAlign: 'right', pageNumbers: 'yes' };
  assert.deepEqual(song.readProject(JSON.stringify(broken)).layout, song.empty().layout);
});

test('a repeat box follows its chords through edits, removal, transposition and saving', () => {
  let sheet = song.readChordPro('[Am]um [G]dois [F]três [E]quatro');
  sheet = song.setRepeat(sheet, [{ line: 0, index: 1 }, { line: 0, index: 2 }], 3);
  const members = (data) => song.repeatGroups(data.lines[0]).map((group) => [group.times, group.chords.map((index) => song.chordName(data.lines[0].chords[index]))]);
  assert.deepEqual(members(sheet), [[3, ['G', 'F']]]);

  const edited = { ...sheet, lines: [song.editLine(sheet.lines[0], 'xx' + sheet.lines[0].text, { start: 0, end: 0 })] };
  assert.deepEqual(members(edited), [[3, ['G', 'F']]]);
  assert.deepEqual(members(song.transpose(sheet, 2)), [[3, ['A', 'G']]]);
  assert.deepEqual(members(song.readProject(song.projectText(sheet))), [[3, ['G', 'F']]]);
  assert.deepEqual(sheet.library.map(Object.keys), sheet.library.map((chord) => Object.keys(song.withoutRepeat(chord))));

  assert.deepEqual(members(song.removeChordGroup(sheet, [{ line: 0, index: 1 }])), [[3, ['F']]]);
  assert.deepEqual(members(song.removeChordGroup(sheet, [{ line: 0, index: 1 }, { line: 0, index: 2 }])), []);

  const widened = song.setRepeat(sheet, [{ line: 0, index: 0 }, { line: 0, index: 3 }], 2);
  assert.deepEqual(members(widened), [[2, ['Am', 'G', 'F', 'E']]]);
  assert.deepEqual(members(song.clearRepeat(widened, [{ line: 0, index: 2 }])), []);
  assert.throws(() => song.setRepeat(song.readChordPro('[C]a\n[D]b'), [{ line: 0, index: 0 }, { line: 1, index: 0 }], 2));
});
