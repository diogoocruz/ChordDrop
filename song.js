const ChordSheet = (() => {
  const roots = ['C', 'C#', 'Db', 'D', 'D#', 'Eb', 'E', 'F', 'F#', 'Gb', 'G', 'G#', 'Ab', 'A', 'A#', 'Bb', 'B'];
  const qualities = [
    ['', 'Maior'], ['m', 'Menor'], ['5', '5'], ['6', '6'], ['m6', 'm6'], ['6/9', '6/9'],
    ['7', '7'], ['maj7', 'maj7'], ['m7', 'm7'], ['m(maj7)', 'm(maj7)'],
    ['dim', 'dim'], ['dim7', 'dim7'], ['m7b5', 'm7b5'], ['aug', 'aug'],
    ['sus2', 'sus2'], ['sus4', 'sus4'], ['7sus4', '7sus4'], ['add9', 'add9'], ['m(add9)', 'm(add9)'],
    ['9', '9'], ['maj9', 'maj9'], ['m9', 'm9'], ['11', '11'], ['maj11', 'maj11'], ['m11', 'm11'],
    ['13', '13'], ['maj13', 'maj13'], ['m13', 'm13'], ['7b5', '7b5'], ['7#5', '7#5'],
    ['7b9', '7b9'], ['7#9', '7#9'], ['7#11', '7#11'], ['7b13', '7b13']
  ];
  const fonts = ['mono', 'sans', 'serif'];
  const layoutFields = {
    lyricSize: { min: 12, max: 32, initial: 16 },
    chordSize: { min: 10, max: 28, initial: 14 },
    lineHeight: { min: 100, max: 200, initial: 125 },
    lineGap: { min: 0, max: 40, initial: 2 },
    chordGap: { min: 0, max: 24, initial: 0 },
    paperPadding: { min: 8, max: 64, initial: 24 },
    pageMargin: { min: 6, max: 32, initial: 14 },
    titleSize: { min: 14, max: 48, initial: 22 }
  };
  const colorFields = { lyricColor: '#1a1a1f', chordColor: '#2f4fd8', paperColor: '#ffffff' };
  const choiceFields = { titleAlign: ['left', 'center'], pageNumbers: [false, true] };
  const chromatic = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
  const sharps = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const flats = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
  const naturalPitch = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const chordPattern = /^([A-G][#b]?)(?<quality>(?:(?:maj|min|dim|aug|sus|add|alt|omit|no|[mMΔ°ºø+\-()/,#b\d])+)?)(?:\/(?<bass>[A-G][#b]?))?$/;
  const cleanLines = (text) => text.replaceAll('\r\n', '\n').replaceAll('\r', '\n').split('\n');
  const blankLine = (text = '') => ({ text, chords: [] });
  const defaultLayout = () => ({ ...Object.fromEntries(Object.entries(layoutFields).map(([key, field]) => [key, field.initial])), ...colorFields,
    ...Object.fromEntries(Object.entries(choiceFields).map(([key, [initial]]) => [key, initial])) });
  const empty = () => ({ title: '', font: 'mono', layout: defaultLayout(), lines: [blankLine()], library: [], patterns: [] });

  function parseChord(text) {
    const match = text.trim().replaceAll('♯', '#').replaceAll('♭', 'b').match(chordPattern);
    return match ? { root: match[1], quality: match.groups.quality, bass: match.groups.bass || '' } : null;
  }

  function namedChord(text) {
    const label = text.trim();
    if (!label || /[\x00-\x1f\x7f]/.test(label)) return null;
    return parseChord(label) || { label };
  }

  function chordName({ root, quality, bass, label }) {
    return label ?? (root + quality + (bass ? '/' + bass : ''));
  }

  function transposeNote(note, steps) {
    const accidental = note[1];
    const pitch = naturalPitch[note[0]] + (accidental === '#' ? 1 : accidental === 'b' ? -1 : 0);
    const names = accidental === '#' ? sharps : accidental === 'b' ? flats : chromatic;
    return names[((pitch + steps) % 12 + 12) % 12];
  }

  function rememberChords(song) {
    const library = new Map(song.library.map((chord) => [chordName(chord), chord]));
    for (const line of song.lines) {
      for (const { at, repeatStart, repeatTimes, ...chord } of line.chords) {
        const name = chordName(chord);
        if (!library.has(name)) library.set(name, chord);
      }
    }
    return library.size === song.library.length ? song : { ...song, library: [...library.values()] };
  }

  function transpose(song, steps) {
    const shift = (chord) => chord.label ? chord : ({
      ...chord,
      root: transposeNote(chord.root, steps),
      bass: chord.bass ? transposeNote(chord.bass, steps) : ''
    });
    const library = new Map(song.library.map(shift).map((chord) => [chordName(chord), chord]));
    return {
      ...song,
      lines: song.lines.map((line) => ({
        ...line,
        chords: line.chords.map(shift)
      })),
      library: [...library.values()],
      patterns: song.patterns.map((pattern) => ({
        ...pattern,
        rows: pattern.rows.map((row) => row.map(shift))
      }))
    };
  }

  function editLine(line, text, selection, keepUnmatched = false) {
    if (line.text === text) return line;
    const delta = text.length - line.text.length;
    let { start, end, type } = selection || {};
    if (start === end && delta < 0) {
      if (type?.endsWith('Backward')) start += delta;
      else end -= delta;
    }

    if (!Number.isInteger(start) || start < 0 || end + delta < start ||
        line.text.slice(0, start) !== text.slice(0, start) || line.text.slice(end) !== text.slice(end + delta)) {
      start = 0;
      while (start < line.text.length && line.text[start] === text[start]) start++;
      end = line.text.length;
      while (end > start && end + delta > start && line.text[end - 1] === text[end + delta - 1]) end--;
    }

    const chords = line.chords.map((chord) => {
      if (chord.at < start || (!line.text && chord.at === 0)) return chord;
      if (keepUnmatched && start !== end && (chord.at < end || end === line.text.length)) return chord;
      const at = chord.at >= end ? chord.at + delta : Math.min(chord.at, end + delta);
      return { ...chord, at };
    });
    return { text, chords };
  }

  function insertLines(line, start, end, parts) {
    const remainder = editLine(line, line.text.slice(0, start) + line.text.slice(end), { start, end });
    const first = blankLine(remainder.text.slice(0, start) + parts[0]);
    const tail = parts.at(-1);
    const last = blankLine(tail + remainder.text.slice(start));
    for (const chord of remainder.chords) {
      if (chord.at < start || (!line.text && chord.at === 0 && parts[0])) first.chords.push(chord);
      else last.chords.push({ ...chord, at: tail.length + chord.at - start });
    }
    return [first, ...parts.slice(1, -1).map(blankLine), last];
  }

  function joinLines(first, last) {
    return {
      text: first.text + last.text,
      chords: [...first.chords, ...last.chords.map((chord) => ({ ...chord, at: chord.at + first.text.length }))]
    };
  }

  function editLyrics(song, lyrics) {
    const before = song.lines;
    const after = cleanLines(lyrics);
    const lines = [];
    let oldIndex = 0;
    let newIndex = 0;

    function similarity(first, second) {
      if (first === second) return 4;
      const limit = Math.min(first.length, second.length);
      let prefix = 0;
      let suffix = 0;
      while (prefix < limit && first[prefix] === second[prefix]) prefix++;
      while (suffix < limit - prefix && first.at(-suffix - 1) === second.at(-suffix - 1)) suffix++;
      const shared = prefix + suffix;
      const ratio = shared / Math.max(first.length, second.length, 1);
      return shared >= 3 && ratio >= .25 ? ratio : 0;
    }

    function keepChords(line) {
      if (line.chords.length) lines.push({ ...line, text: '' });
    }

    function matchRun(oldEnd, newEnd) {
      while (oldIndex < oldEnd && newIndex < newEnd) {
        lines.push(editLine(before[oldIndex++], after[newIndex++], undefined, true));
      }
      while (oldIndex < oldEnd) keepChords(before[oldIndex++]);
      while (newIndex < newEnd) lines.push(blankLine(after[newIndex++]));
    }

    while (oldIndex < before.length && newIndex < after.length && before[oldIndex].text === after[newIndex]) {
      lines.push(before[oldIndex++]);
      newIndex++;
    }
    let oldEnd = before.length;
    let newEnd = after.length;
    while (oldEnd > oldIndex && newEnd > newIndex && before[oldEnd - 1].text === after[newEnd - 1]) {
      oldEnd--;
      newEnd--;
    }

    const oldCount = oldEnd - oldIndex;
    const newCount = newEnd - newIndex;
    if (oldCount && newCount && oldCount * newCount <= 2000000) {
      const width = newCount + 1;
      const matches = new Float64Array((oldCount + 1) * width);
      const oldStart = oldIndex;
      const newStart = newIndex;
      for (let i = oldCount - 1; i >= 0; i--) {
        for (let j = newCount - 1; j >= 0; j--) {
          const index = i * width + j;
          const score = similarity(before[oldStart + i].text, after[newStart + j]);
          matches[index] = Math.max(score + matches[index + width + 1], matches[index + width], matches[index + 1]);
        }
      }
      let i = 0;
      let j = 0;
      while (i < oldCount && j < newCount) {
        const index = i * width + j;
        const score = similarity(before[oldStart + i].text, after[newStart + j]);
        if (score && score + matches[index + width + 1] >= Math.max(matches[index + width], matches[index + 1])) {
          matchRun(oldStart + i, newStart + j);
          lines.push(editLine(before[oldIndex++], after[newIndex++], undefined, true));
          i++;
          j++;
        } else if (matches[index + width] >= matches[index + 1]) {
          i++;
        } else {
          j++;
        }
      }
    }
    matchRun(oldEnd, newEnd);
    lines.push(...before.slice(oldEnd));
    return { ...song, lines };
  }

  function chordBlock(song, selection) {
    const entries = selection.map(({ line, index }) => ({ line, chord: song.lines[line]?.chords[index] }))
      .filter((entry) => entry.chord);
    if (!entries.length) return [];
    const first = entries.reduce((min, entry) => Math.min(min, entry.line), Infinity);
    const last = entries.reduce((max, entry) => Math.max(max, entry.line), first);
    const origin = entries.reduce((min, entry) => Math.min(min, entry.chord.at), Infinity);
    const rows = Array.from({ length: last - first + 1 }, () => []);
    for (const { line, chord } of entries) rows[line - first].push({ ...chord, at: chord.at - origin });
    return rows;
  }

  function pasteBlock(song, rows, startLine, startColumn) {
    const lines = [...song.lines];
    for (const [offset, chords] of rows.entries()) {
      const index = startLine + offset;
      const line = lines[index] || blankLine();
      const placed = new Map(line.chords.map((chord) => [chord.at + ':' + chordName(chord), chord]));
      for (const chord of chords) {
        const at = startColumn + chord.at;
        const key = at + ':' + chordName(chord);
        if (!placed.has(key)) placed.set(key, { ...chord, at });
      }
      lines[index] = { ...line, chords: [...placed.values()] };
    }
    return rememberChords({ ...song, lines });
  }

  // A repeat box is stored on its chords: the first one has repeatStart and the
  // last one has repeatTimes. Every chord between them, in reading order, is inside.
  function readingOrder(line) {
    return line.chords.map((chord, index) => index)
      .sort((first, second) => line.chords[first].at - line.chords[second].at || first - second);
  }

  function repeatGroups(line) {
    const groups = [];
    let start = null;
    for (const [position, index] of readingOrder(line).entries()) {
      const chord = line.chords[index];
      if (chord.repeatStart) start = position;
      if (chord.repeatTimes && start !== null) {
        groups.push({ times: chord.repeatTimes, chords: readingOrder(line).slice(start, position + 1) });
        start = null;
      }
    }
    return groups;
  }

  function withoutRepeat({ repeatStart, repeatTimes, ...chord }) {
    return chord;
  }

  // Rebuilds the markers after chords leave a line, so a box keeps the chords that remain.
  function removeChords(line, indices) {
    const removed = new Set(indices);
    const groups = repeatGroups(line).map((group) => ({ ...group, chords: group.chords.filter((index) => !removed.has(index)) }));
    const chords = line.chords.map(withoutRepeat);
    for (const { times, chords: members } of groups) {
      if (!members.length) continue;
      chords[members[0]] = { ...chords[members[0]], repeatStart: true };
      chords[members.at(-1)] = { ...chords[members.at(-1)], repeatTimes: times };
    }
    return { ...line, chords: chords.filter((_, index) => !removed.has(index)) };
  }

  function removeChordGroup(song, selection) {
    const lines = song.lines.map((line, index) => {
      const indices = selection.filter((chord) => chord.line === index).map((chord) => chord.index);
      return indices.length ? removeChords(line, indices) : line;
    });
    return { ...song, lines };
  }

  // Puts the selected chords of one line in a box played `times` times. Boxes
  // that overlap the new one are replaced.
  function setRepeat(song, selection, times) {
    const lineIndex = selection[0]?.line;
    if (selection.some((chord) => chord.line !== lineIndex)) throw new Error('Seleciona acordes de uma só linha.');
    const line = song.lines[lineIndex];
    const order = readingOrder(line);
    const picked = new Set(selection.map((chord) => chord.index));
    const positions = order.map((index, position) => picked.has(index) ? position : -1).filter((position) => position >= 0);
    const [first, last] = [positions[0], positions.at(-1)];
    const chords = [...line.chords];
    for (const group of repeatGroups(line)) {
      const start = order.indexOf(group.chords[0]);
      const end = order.indexOf(group.chords.at(-1));
      if (start > last || end < first) continue;
      chords[group.chords[0]] = withoutRepeat(chords[group.chords[0]]);
      chords[group.chords.at(-1)] = withoutRepeat(chords[group.chords.at(-1)]);
    }
    chords[order[first]] = { ...chords[order[first]], repeatStart: true };
    chords[order[last]] = { ...chords[order[last]], repeatTimes: times };
    return { ...song, lines: song.lines.toSpliced(lineIndex, 1, { ...line, chords }) };
  }

  function clearRepeat(song, selection) {
    const lines = song.lines.map((line, lineIndex) => {
      const picked = new Set(selection.filter((chord) => chord.line === lineIndex).map((chord) => chord.index));
      const groups = repeatGroups(line).filter((group) => group.chords.some((index) => picked.has(index)));
      if (!groups.length) return line;
      const chords = [...line.chords];
      for (const group of groups) {
        chords[group.chords[0]] = withoutRepeat(chords[group.chords[0]]);
        chords[group.chords.at(-1)] = withoutRepeat(chords[group.chords.at(-1)]);
      }
      return { ...line, chords };
    });
    return { ...song, lines };
  }

  function projectText(song) {
    return JSON.stringify({ format: 'ChordDrop', version: 1, ...song }, null, 2);
  }

  function validateChord(chord) {
    if (!chord || typeof chord !== 'object') throw new Error('O projeto contém um acorde inválido.');
    const value = typeof chord.label === 'string'
      ? namedChord(chord.label)
      : parseChord(chordName(chord));
    if (!value || value.label !== chord.label || value.root !== chord.root ||
        value.quality !== chord.quality || value.bass !== chord.bass) {
      throw new Error('O projeto contém um acorde inválido.');
    }
    return value;
  }

  function validatePlacedChord(chord, maxPosition = 100000) {
    if (!chord || !Number.isSafeInteger(chord.at) || chord.at < 0 || chord.at > maxPosition) {
      throw new Error('O projeto contém um acorde inválido.');
    }
    const value = { ...validateChord(chord), at: chord.at };
    if (chord.repeatStart === true) value.repeatStart = true;
    if (Number.isInteger(chord.repeatTimes) && chord.repeatTimes >= 2 && chord.repeatTimes <= 99) {
      value.repeatTimes = chord.repeatTimes;
    }
    return value;
  }

  function readBlock(rows) {
    if (!Array.isArray(rows) || !rows.length || !rows.every(Array.isArray) || !rows.some((row) => row.length)) {
      throw new Error('A seleção de acordes é inválida.');
    }
    return rows.map((row) => row.map((chord) => validatePlacedChord(chord)));
  }

  function readProject(text) {
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      throw new Error('O ficheiro de projeto tem JSON inválido.');
    }
    if (data?.format !== 'ChordDrop' || data.version !== 1 || typeof data.title !== 'string' ||
        !fonts.includes(data.font) || !Array.isArray(data.lines) || !data.lines.length ||
        (data.library !== undefined && !Array.isArray(data.library)) ||
        (data.patterns !== undefined && !Array.isArray(data.patterns))) {
      throw new Error('Este ficheiro não é um projeto ChordDrop compatível.');
    }
    const lines = data.lines.map((line) => {
      if (typeof line?.text !== 'string' || /[\r\n]/.test(line.text) || !Array.isArray(line.chords)) {
        throw new Error('O projeto contém uma linha inválida.');
      }
      const chords = line.chords.map((chord) => validatePlacedChord(chord, Math.max(line.text.length, 100000)));
      return { text: line.text, chords };
    });
    const layout = defaultLayout();
    for (const [key, { min, max }] of Object.entries(layoutFields)) {
      const value = data.layout?.[key];
      if (Number.isInteger(value) && value >= min && value <= max) layout[key] = value;
    }
    for (const key of Object.keys(colorFields)) {
      const value = data.layout?.[key];
      if (typeof value === 'string' && /^#[\da-f]{6}$/i.test(value)) layout[key] = value;
    }
    for (const [key, options] of Object.entries(choiceFields)) {
      if (options.includes(data.layout?.[key])) layout[key] = data.layout[key];
    }
    const library = new Map((data.library || []).map(validateChord).map((chord) => [chordName(chord), chord]));
    const patterns = (data.patterns || []).map((pattern) => {
      if (typeof pattern?.name !== 'string' || !pattern.name.trim()) {
        throw new Error('O projeto contém um padrão inválido.');
      }
      return { name: cleanLines(pattern.name).join(' ').trim(), rows: readBlock(pattern.rows) };
    });
    return rememberChords({ title: cleanLines(data.title).join(' '), font: data.font, layout, lines, library: [...library.values()], patterns });
  }

  function readChordPro(source) {
    const song = empty();
    song.lines = [];
    for (const raw of cleanLines(source)) {
      const title = raw.match(/^\s*\{(?:title|t):\s*(.*?)\s*\}\s*$/i);
      if (title) {
        song.title = title[1];
        continue;
      }
      if (/^\s*(?:\{[^}]+\}|#.*)\s*$/.test(raw)) continue;
      const line = blankLine();
      let offset = 0;
      for (const match of raw.matchAll(/\\([\\[\]])|\[((?:\\.|[^\\\]])+)\]/g)) {
        line.text += raw.slice(offset, match.index);
        const chord = match[2] && namedChord(match[2].replace(/\\([\\[\]])/g, '$1'));
        if (chord) line.chords.push({ ...chord, at: line.text.length });
        else line.text += match[1] || match[0];
        offset = match.index + match[0].length;
      }
      line.text += raw.slice(offset);
      song.lines.push(line);
    }
    if (!song.lines.length) song.lines.push(blankLine());
    return rememberChords(song);
  }

  function sortedChords(line) {
    return line.chords.toSorted((first, second) => first.at - second.at);
  }

  function writeChordPro(song) {
    const escape = (text) => text.replace(/[\\[\]]/g, '\\$&');
    const lines = song.lines.map((line) => {
      let text = '';
      let offset = 0;
      for (const chord of sortedChords(line)) {
        const at = Math.min(chord.at, line.text.length);
        text += escape(line.text.slice(offset, at)) + ' '.repeat(Math.max(0, chord.at - Math.max(offset, line.text.length)));
        text += '[' + escape(chordName(chord)) + ']';
        offset = chord.at;
      }
      return text + escape(line.text.slice(offset));
    });
    return [...(song.title ? ['{title: ' + song.title + '}'] : []), ...lines].join('\n');
  }

  function writePlain(song) {
    const lines = song.lines.flatMap((line) => {
      function expandTabs(text) {
        let result = '';
        let column = 0;
        for (const character of text) {
          const width = character === '\t' ? 4 - column % 4 : 1;
          result += character === '\t' ? ' '.repeat(width) : character;
          column += width;
        }
        return [result, column];
      }

      const tracks = [];
      for (const chord of sortedChords(line)) {
        const [, prefixWidth] = expandTabs(line.text.slice(0, chord.at));
        const at = prefixWidth + Math.max(0, chord.at - line.text.length);
        const name = chordName(chord);
        let track = tracks.find((item) => item.end < at);
        if (!track) {
          track = { text: '', end: 0 };
          tracks.push(track);
        }
        track.text += ' '.repeat(at - track.end) + name;
        track.end = at + Array.from(name).length;
      }
      return [...tracks.map((track) => track.text), expandTabs(line.text)[0]];
    });
    return [...(song.title ? [song.title, ''] : []), ...lines].join('\n');
  }

  return { roots, qualities, layoutFields, colorFields, choiceFields, empty, blankLine, cleanLines, parseChord, namedChord, chordName, rememberChords, transpose, editLine, insertLines, joinLines, editLyrics, chordBlock, pasteBlock, removeChordGroup, repeatGroups, removeChords, setRepeat, clearRepeat, withoutRepeat, readBlock, projectText, readProject, readChordPro, writeChordPro, writePlain };
})();

if (typeof module !== 'undefined') module.exports = ChordSheet;
