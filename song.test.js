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

test('credits round trip through ChordPro and projects and appear in the text export', () => {
  const sheet = song.readChordPro('{title: Canção do Mar}\n{artist: Dulce Pontes}\n{composer: Ferrer Trindade}\n{lyricist: Frederico de Brito}\n[Am]Fui bailar');
  assert.deepEqual(sheet.credits, { artist: 'Dulce Pontes', composer: 'Ferrer Trindade', lyricist: 'Frederico de Brito' });
  assert.deepEqual(song.readChordPro(song.writeChordPro(sheet)).credits, sheet.credits);
  assert.deepEqual(song.readProject(song.projectText(sheet)).credits, sheet.credits);
  assert.equal(song.writePlain(sheet).split('\n').slice(0, 3).join('\n'),
    'Canção do Mar\nDulce Pontes\nMúsica: Ferrer Trindade · Letra: Frederico de Brito');
  assert.deepEqual(song.creditLines({ artist: '', composer: 'Zeca', lyricist: 'Zeca' }), ['Letra e música: Zeca']);

  const old = JSON.parse(song.projectText(sheet));
  delete old.credits;
  assert.deepEqual(song.readProject(JSON.stringify(old)).credits, song.empty().credits);
});

test('lyrics that look like ChordPro comments or directives survive a round trip', () => {
  const sheet = { ...song.empty(), lines: [
    { text: '#1 hit', chords: [] },
    { text: '{refrão}', chords: [] },
    { text: '  # com espaços', chords: [] },
    { text: 'tem # e { no meio', chords: [] },
    { text: '#', chords: [{ root: 'C', quality: '', bass: '', at: 1 }] }
  ] };
  const text = song.writeChordPro(sheet);
  assert.deepEqual(song.readChordPro(text).lines, sheet.lines);
  assert.match(text, /^\\#1 hit$/m);
  assert.deepEqual(song.readChordPro('# comentário\n{chorus}\nletra').lines.map((line) => line.text), ['letra']);
});

test('loaded titles and credits are kept to the length of the editor fields', () => {
  const long = 'x'.repeat(500);
  const project = JSON.parse(song.projectText(song.empty()));
  project.title = long;
  project.credits = { artist: long, composer: 'a\nb', lyricist: '' };
  const read = song.readProject(JSON.stringify(project));
  assert.equal(read.title.length, song.titleLength);
  assert.equal(read.credits.artist.length, song.creditLength);
  assert.equal(read.credits.composer, 'a b');
  const pro = song.readChordPro('{title: ' + long + '}\n{artist: ' + long + '}');
  assert.equal(pro.title.length, song.titleLength);
  assert.equal(pro.credits.artist.length, song.creditLength);
});

test('a pasted chord block can be limited in rows', () => {
  const rows = [[{ root: 'C', quality: '', bass: '', at: 0 }], [], []];
  assert.equal(song.readBlock(rows).length, 3);
  assert.equal(song.readBlock(rows, 3).length, 3);
  assert.throws(() => song.readBlock(rows, 2));
});

test('a mark covers a run of lines and follows them through edits', () => {
  const base = song.readChordPro('[C]um\n[G]dois\ntrês\nquatro');
  const marked = song.setMark(base, 1, 2, { text: '  Repetir duas vezes,\na primeira lenta ', shape: 'brace' });
  assert.deepEqual(song.markRuns(marked), [{ id: 0, text: 'Repetir duas vezes, a primeira lenta', shape: 'brace', place: 'top', size: null, bold: true, italic: true, color: null, dx: 0, dy: 0, angle: 0, flip: false, from: 1, to: 2 }]);
  assert.deepEqual(song.markRuns(song.setMark(base, 2, 0)), [{ id: 0, text: '', shape: 'line', place: 'top', size: null, bold: true, italic: true, color: null, dx: 0, dy: 0, angle: 0, flip: false, from: 0, to: 2 }]);
  assert.throws(() => song.setMark(base, 0, 9, { text: 'x' }));
  assert.throws(() => song.setMark(base, 0, 1, { shape: 'star' }));
  assert.throws(() => song.setMark(base, 0, 1, { place: 'middle' }));

  // Splitting, joining and editing the lyrics keep the lines inside the mark.
  const split = song.insertLines(marked.lines[1], 2, 2, ['', '']);
  assert.ok(split.every((line) => line.mark?.id === 0));
  assert.equal(song.joinLines(marked.lines[0], marked.lines[1]).mark.id, 0);
  assert.equal(song.editLine(marked.lines[1], 'dois!').mark.id, 0);
  const edited = song.editLyrics(marked, 'um\ndois\nnovo\ntrês\nquatro');
  assert.deepEqual(song.markRuns(edited).map(({ from, to }) => [from, to]), [[1, 3]]);
  assert.equal(song.transpose(marked, 2).lines[1].mark.id, 0);

  // A mark placed inside another cuts it in two, and moving or removing works by id.
  const outer = song.setMark(base, 0, 3, { text: 'A' });
  const inner = song.setMark(outer, 1, 1, { text: 'B', shape: 'arrow-down' });
  assert.deepEqual(song.markRuns(inner).map(({ text, shape, from, to }) => [text, shape, from, to]),
    [['A', 'line', 0, 0], ['B', 'arrow-down', 1, 1], ['A', 'line', 2, 3]]);
  const moved = song.setMark(marked, 3, 3, { text: 'Só no fim', shape: 'arrow-up', place: 'left' }, 0);
  assert.deepEqual(song.markRuns(moved), [{ id: 0, text: 'Só no fim', shape: 'arrow-up', place: 'left', size: null, bold: true, italic: true, color: null, dx: 0, dy: 0, angle: 0, flip: false, from: 3, to: 3 }]);
  assert.deepEqual(song.markRuns(song.removeMark(marked, 0)), []);
});

test('every mark shape has an outline that stays inside its box', () => {
  for (const shape of song.markShapes) {
    const points = song.markPath(shape, 10, 60).flatMap(({ start, segments }) => [start, ...segments.map((point) => point.slice(-2))]);
    assert.ok(points.length >= 2, shape);
    assert.ok(points.every(([x, y]) => x >= 0 && x <= 10 && y >= 0 && y <= 60), shape);
  }
});

test('marks round trip through projects and ChordPro and show in the text export', () => {
  const sheet = song.readChordPro('[C]um\n[G]dois\ntrês\nquatro');
  const marked = song.setMark(song.setMark(sheet, 1, 2, { text: 'Lento', shape: 'bracket' }), 3, 3, { shape: 'arrow-up' });
  assert.deepEqual(song.markRuns(song.readProject(song.projectText(marked))), song.markRuns(marked));
  const pro = song.writeChordPro(marked);
  assert.equal(pro, '[C]um\n{start_of_mark_bracket: Lento}\n[G]dois\ntrês\n{end_of_mark_bracket}\n{start_of_mark_arrow_up}\nquatro\n{end_of_mark_arrow_up}');
  assert.deepEqual(song.readChordPro(pro).lines, marked.lines);
  assert.equal(song.readChordPro('{start_of_mark: Lento}\nlinha\n{end_of_mark}').lines[0].mark.shape, 'line');
  assert.equal(song.writePlain(marked), 'C\num\n| Lento\n| G\n| dois\n| três\n| quatro');

  // Projects saved before marks had shapes open as plain lines.
  const old = JSON.parse(song.projectText(marked));
  delete old.lines[1].mark.shape;
  delete old.lines[2].mark.shape;
  assert.equal(song.readProject(JSON.stringify(old)).lines[1].mark.shape, 'line');
  const broken = JSON.parse(song.projectText(marked));
  broken.lines[1].mark = { id: 'x', text: 'Lento' };
  assert.throws(() => song.readProject(JSON.stringify(broken)));
  broken.lines[1].mark = { id: 0, text: 'Lento', shape: 'circle' };
  assert.throws(() => song.readProject(JSON.stringify(broken)));
});

test('the layout allows two columns and tighter spacing', () => {
  const project = JSON.parse(song.projectText(song.empty()));
  Object.assign(project.layout, { columns: 2, lineGap: -2, chordGap: -4, lineHeight: 90 });
  const layout = song.readProject(JSON.stringify(project)).layout;
  assert.deepEqual([layout.columns, layout.lineGap, layout.chordGap, layout.lineHeight], [2, -2, -4, 90]);
  Object.assign(project.layout, { columns: 3, lineGap: -3 });
  const fallback = song.readProject(JSON.stringify(project)).layout;
  assert.deepEqual([fallback.columns, fallback.lineGap], [1, 2]);
});

test('a mark note can sit above, below or beside its lines', () => {
  const sheet = song.readChordPro('um\ndois\ntrês');
  const below = song.setMark(sheet, 0, 1, { text: 'Lento', shape: 'brace', place: 'bottom' });
  assert.equal(song.writePlain(below), '| um\n| dois\n| Lento\ntrês');
  const pro = song.writeChordPro(below);
  assert.equal(pro, '{start_of_mark_brace_bottom: Lento}\num\ndois\n{end_of_mark_brace_bottom}\ntrês');
  assert.deepEqual(song.readChordPro(pro).lines, below.lines);
  for (const place of song.notePlaces) {
    const marked = song.setMark(sheet, 1, 2, { text: '2×', place });
    assert.deepEqual(song.readChordPro(song.writeChordPro(marked)).lines, marked.lines, place);
    assert.equal(song.readProject(song.projectText(marked)).lines[1].mark.place, place);
  }
  assert.equal(song.writeChordPro(song.setMark(sheet, 0, 0, { text: 'x', place: 'right' })), '{start_of_mark_right: x}\num\n{end_of_mark_right}\ndois\ntrês');
});

test('a mirrored mark shape faces right', () => {
  const [brace] = song.markPath('brace', 10, 60);
  const [mirrored] = song.markPath('brace', 10, 60, true);
  // The brace's point is its leftmost spot, and once mirrored its rightmost.
  const xs = (path) => [path.start, ...path.segments.map((point) => point.slice(-2))].map(([x]) => x);
  assert.equal(Math.min(...xs(brace)), 1);
  assert.equal(Math.max(...xs(mirrored)), 9);
  assert.deepEqual(xs(mirrored), xs(brace).map((x) => 10 - x));
  assert.equal(song.markPath('bracket', 10, 60, true)[0].start[0], 10 - song.markPath('bracket', 10, 60)[0].start[0]);
});

test('each mark note keeps its own size, weight, slant and colour', () => {
  const sheet = song.readChordPro('um\ndois\ntrês');
  const styled = song.setMark(sheet, 0, 1, { text: 'Forte', size: 20, bold: false, italic: true, color: '#C0392B' });
  assert.deepEqual(song.markRuns(styled)[0], { id: 0, text: 'Forte', shape: 'line', place: 'top', size: 20, bold: false, italic: true, color: '#c0392b', dx: 0, dy: 0, angle: 0, flip: false, from: 0, to: 1 });
  assert.deepEqual(song.readProject(song.projectText(styled)).lines, styled.lines);
  // Another mark beside it keeps its default look, and the two stay apart.
  const both = song.setMark(styled, 2, 2, { text: 'Normal' });
  assert.deepEqual(song.markRuns(both).map(({ size, bold, color }) => [size, bold, color]), [[20, false, '#c0392b'], [null, true, null]]);
  for (const bad of [{ size: 7 }, { size: 41 }, { size: 12.5 }, { bold: 'yes' }, { color: 'red' }]) {
    assert.throws(() => song.setMark(sheet, 0, 0, { text: 'x', ...bad }), JSON.stringify(bad));
  }
  const broken = JSON.parse(song.projectText(styled));
  broken.lines[0].mark.color = 'javascript:alert(1)';
  assert.throws(() => song.readProject(JSON.stringify(broken)));
});

test('a mark note can be moved and turned, and its shape flipped', () => {
  const sheet = song.readChordPro('um\ndois\ntrês');
  const placed = song.setMark(sheet, 0, 1, { text: 'Refrão', shape: 'bracket', dx: -24, dy: 12, angle: -90, flip: true });
  const [run] = song.markRuns(placed);
  assert.deepEqual([run.dx, run.dy, run.angle, run.flip], [-24, 12, -90, true]);
  assert.deepEqual(song.readProject(song.projectText(placed)).lines, placed.lines);
  // Saved before notes could move: the note stays where its position puts it.
  const old = JSON.parse(song.projectText(placed));
  for (const line of old.lines) if (line.mark) for (const key of ['dx', 'dy', 'angle', 'flip']) delete line.mark[key];
  assert.deepEqual(song.markRuns(song.readProject(JSON.stringify(old))).map(({ dx, dy, angle, flip }) => [dx, dy, angle, flip]), [[0, 0, 0, false]]);
  for (const bad of [{ dx: 401 }, { dy: -401 }, { dx: 1.5 }, { angle: 91 }, { angle: -91 }, { flip: 1 }]) {
    assert.throws(() => song.setMark(sheet, 0, 0, { text: 'x', ...bad }), JSON.stringify(bad));
  }
  // Moving a note is a change to the same mark, which keeps its lines.
  const moved = song.setMark(placed, run.from, run.to, { ...run, dx: 0, dy: 0 }, run.id);
  assert.deepEqual(song.markRuns(moved).map(({ id, from, to, dx, dy, angle }) => [id, from, to, dx, dy, angle]), [[0, 0, 1, 0, 0, -90]]);
});
