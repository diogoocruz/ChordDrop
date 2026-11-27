(() => {
  const model = ChordSheet;
  const byId = (id) => document.getElementById(id);
  const lines = byId('song-lines');
  const template = byId('line-template');
  const title = byId('song-title');
  const printTitle = byId('print-title');
  const font = byId('song-font');
  const root = byId('chord-root');
  const quality = byId('chord-quality');
  const bass = byId('chord-bass');
  const custom = byId('chord-custom');
  const place = byId('place-chord');
  const library = byId('chord-library');
  const help = byId('placement-help');
  const placementBanner = byId('placement-banner');
  const placementChord = byId('placement-chord');
  const cancelPlacement = byId('cancel-placement');
  const status = byId('editor-status');
  const fileInput = byId('file-input');
  const exportMenu = byId('export-menu');
  const formatMenu = byId('format-menu');
  const formatPanel = byId('format-panel');
  const patternMenu = byId('pattern-menu');
  const patternList = byId('pattern-list');
  const lyricsEditor = byId('lyrics-editor');
  const bulkLyrics = byId('bulk-lyrics');
  const menus = [exportMenu, formatMenu, patternMenu];
  const formatInputs = formatPanel.querySelectorAll('[data-layout]');
  const colorInputs = formatPanel.querySelectorAll('[data-color]');
  const choiceControls = formatPanel.querySelectorAll('[data-choice]');
  const swatches = byId('theme-swatches');
  const chordPreview = byId('chord-preview');
  const themes = [
    ['Clássico', '#1a1a1f', '#2f4fd8', '#ffffff'],
    ['Tinta', '#111111', '#111111', '#ffffff'],
    ['Ameixa', '#29232b', '#673855', '#ffffff'],
    ['Floresta', '#1f2a22', '#2c7a4b', '#ffffff'],
    ['Sépia', '#3b2f25', '#a14b1c', '#f6efe0'],
    ['Noite', '#ece8f1', '#f2b65e', '#1e1c23']
  ];
  const pdfFonts = { mono: 'courier', sans: 'helvetica', serif: 'times' };
  const chordFont = 'Arial, Helvetica, sans-serif';
  const boxPadding = 6;
  const labelGap = 4;
  // Room on the left of marked lines for the mark's shape, as in .song-line[data-mark].
  const markIndent = 16;
  const markWidth = 10;
  // Room for a note on the left of a mark, as in .song-line[data-mark-place="left"].
  const sideNoteWidth = 104;
  const sideNoteGap = 6;
  const markShapeNames = { line: 'Linha', bracket: 'Parêntese reto', brace: 'Chaveta', 'arrow-down': 'Seta para baixo', 'arrow-up': 'Seta para cima' };
  const svgNs = 'http://www.w3.org/2000/svg';
  const repeatLabel = (times) => '×' + times;
  const pdfPreview = byId('pdf-preview');
  const pdfSettings = byId('pdf-settings');
  const pdfViewport = byId('pdf-viewport');
  const pdfPages = byId('pdf-pages');
  const tools = document.querySelector('.tools');
  const narrowLayout = matchMedia('(max-width: 760px)');
  const storageKey = 'chorddrop.draft.v1';
  const blockMime = 'application/x-chorddrop-chords';
  const range = document.createRange();
  const chordMeasure = document.createElement('canvas').getContext('2d');
  const undo = [];
  const redo = [];
  let song = model.empty();
  let selected = null;
  let placement = null;
  let dragging = null;
  let touchDrag = null;
  let dragLane = null;
  let suppressClick = false;
  let libraryShown;
  let selectionBeforeInput;
  let lastGroup;
  let lastChange = 0;
  let openId = 0;
  let selectionMode = false;
  let eraseMode = false;
  let groupSelection = [];
  let chordClipboard = null;
  let blockPaste = null;
  let insertionPoint = { line: 0, column: 0 };
  let marquee = null;
  let patternsShown;
  let savedScroll = 0;
  let pdfZoom = null;
  let jsPdfLoading = null;
  let editingLine = null;
  let pointerHeld = false;
  let pendingCaret = null;

  function message(text, error = false) {
    status.textContent = text;
    status.toggleAttribute('data-error', error);
  }

  function populate(select, options) {
    for (const [value, label] of options) select.add(new Option(label, value));
  }

  populate(root, model.roots.map((note) => [note, note]));
  populate(quality, model.qualities);
  populate(bass, [['', 'Nenhum'], ...model.roots.map((note) => [note, note])]);
  for (const input of formatInputs) {
    const { min, max } = model.layoutFields[input.dataset.layout];
    input.min = min;
    input.max = max;
    input.step = 1;
  }
  for (const [name, lyricColor, chordColor, paperColor] of themes) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'theme-swatch';
    button.title = name;
    button.setAttribute('aria-label', 'Tema ' + name);
    button.dataset.theme = JSON.stringify({ lyricColor, chordColor, paperColor });
    button.style.setProperty('--swatch-ink', lyricColor);
    button.style.setProperty('--swatch-chord', chordColor);
    button.style.setProperty('--swatch-paper', paperColor);
    button.innerHTML = '<b>C</b><span>Aa</span>';
    swatches.append(button);
  }

  try {
    const saved = localStorage.getItem(storageKey);
    if (saved) {
      song = model.readProject(saved);
      message('Rascunho recuperado.');
    }
  } catch {
    message('Não foi possível recuperar o rascunho local.', true);
  }

  function saveDraft() {
    try {
      localStorage.setItem(storageKey, model.projectText(song));
      return true;
    } catch {
      message('O rascunho local não foi guardado. Usa Guardar para descarregar a cifra.', true);
      return false;
    }
  }

  function updateHistory() {
    byId('undo').disabled = undo.length === 0;
    byId('redo').disabled = redo.length === 0;
    const canTranspose = song.library.some((chord) => chord.root);
    for (const button of document.querySelectorAll('[data-transpose]')) {
      button.disabled = !canTranspose;
    }
  }

  function change(next, { group, repaint = true, feedback } = {}) {
    if (next === song) return;
    const now = performance.now();
    if (!group || lastGroup !== group || now - lastChange > 750) {
      undo.push(song);
      if (undo.length > 80) undo.shift();
    }
    song = next;
    redo.length = 0;
    lastGroup = group;
    lastChange = now;
    if (repaint) render();
    updateHistory();
    if (saveDraft() && feedback) message(feedback);
  }

  function moveHistory(from, to) {
    if (!from.length) return;
    const input = document.activeElement.closest('.lyric-input');
    const focus = input && { line: lineIndex(input), column: input.selectionStart };
    to.push(song);
    song = from.pop();
    lastGroup = null;
    clearSelection();
    render();
    updateHistory();
    if (saveDraft()) message(from === undo ? 'Alteração anulada.' : 'Alteração refeita.');
    if (focus) focusLyric(Math.min(focus.line, song.lines.length - 1), focus.column);
  }

  function setPicker(select, value) {
    select.querySelector('[data-temporary]')?.remove();
    if (!Array.from(select.options).some((option) => option.value === value)) {
      const option = new Option(value, value);
      option.dataset.temporary = '';
      select.add(option);
    }
    select.value = value;
  }

  function pickChord(chord) {
    custom.value = chord.label || '';
    if (chord.root) {
      setPicker(root, chord.root);
      setPicker(quality, chord.quality);
      setPicker(bass, chord.bass);
    }
  }

  function currentChord() {
    return custom.value.trim()
      ? model.namedChord(custom.value)
      : { root: root.value, quality: quality.value, bass: bass.value };
  }

  function updateChordPreview() {
    const chord = placement?.chord || currentChord();
    chordPreview.textContent = chord ? model.chordName(chord) : '?';
    chordPreview.toggleAttribute('data-invalid', !chord);
  }

  function updateTools() {
    updateChordPreview();
    if (libraryShown !== song.library) {
      libraryShown = song.library;
      const buttons = song.library.map((chord, index) => {
        const name = model.chordName(chord);
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'library-chord';
        button.draggable = true;
        button.dataset.libraryChord = index;
        button.textContent = name;
        button.setAttribute('aria-label', 'Colocar ' + name);
        return button;
      });
      library.replaceChildren(...buttons);
      byId('library-empty').hidden = Boolean(buttons.length);
    }
    for (const button of library.children) {
      button.setAttribute('aria-pressed', String(placement?.libraryIndex === Number(button.dataset.libraryChord)));
    }
    byId('selection-actions').hidden = !selected;
    place.textContent = selected ? 'Atualizar acorde' : 'Colocar acorde';
    place.setAttribute('aria-pressed', String(placement?.kind === 'add'));
    byId('move-chord').setAttribute('aria-pressed', String(placement?.kind === 'move'));
    const placing = Boolean(placement);
    lines.toggleAttribute('data-mode', placing);
    placementBanner.hidden = !placing;
    help.hidden = placing;
    if (placement) {
      const action = placement.kind === 'move' ? 'Mover ' : 'Colocar ';
      placementChord.textContent = action + model.chordName(placement.chord);
    } else {
      help.textContent = selected
        ? 'Edita o acorde selecionado, move-o ou remove-o.'
        : 'Clica por cima da letra ou usa Ctrl+Enter.';
    }
    updateSelectionTools();
  }

  function selectedChords() {
    return selected ? [selected] : groupSelection;
  }

  function isSelected(line, index) {
    return selectedChords().some((chord) => chord.line === line && chord.index === index);
  }

  function chordRef(button) {
    return { line: lineIndex(button), index: Number(button.dataset.chord) };
  }

  function updateSelectionTools() {
    const count = selectedChords().length;
    byId('select-chords').setAttribute('aria-pressed', String(selectionMode));
    lines.toggleAttribute('data-selecting', selectionMode);
    lines.toggleAttribute('data-erasing', eraseMode);
    byId('erase-chords').setAttribute('aria-pressed', String(eraseMode));
    byId('copy-chords').disabled = !count;
    const paste = byId('paste-chords');
    paste.disabled = !chordClipboard;
    paste.draggable = Boolean(chordClipboard);
    byId('save-pattern').disabled = !count;
    updateRepeatTools();
    byId('selection-count').textContent = count ? count + (count === 1 ? ' selecionado' : ' selecionados') : '';
    byId('paste-preview-tools').hidden = !blockPaste;
    byId('apply-paste').disabled = !blockPaste?.target;
    lines.toggleAttribute('data-block', Boolean(blockPaste));
    if (blockPaste) {
      byId('paste-help').textContent = blockPaste.target
        ? 'Pré-visualização a partir da linha ' + (blockPaste.target.line + 1) + '.'
        : 'Clica na folha onde queres colocar os acordes.';
    }
  }

  // Boxes that contain at least one of the selected chords.
  function selectedRepeats() {
    const chosen = selectedChords();
    return [...new Set(chosen.map((chord) => chord.line))].flatMap((line) =>
      model.repeatGroups(song.lines[line] || model.blankLine())
        .filter((group) => group.chords.some((index) => isSelected(line, index))));
  }

  function repeatTimes() {
    const value = byId('repeat-times').valueAsNumber;
    return Number.isInteger(value) ? Math.min(99, Math.max(2, value)) : 2;
  }

  function updateRepeatTools() {
    const count = selectedChords().length;
    const tools = byId('repeat-tools');
    const wasHidden = tools.hidden;
    tools.hidden = !count || Boolean(blockPaste);
    if (tools.hidden) return;
    const existing = selectedRepeats();
    // Showing the tools for a new selection starts from the box it is already in.
    if (wasHidden && existing.length) byId('repeat-times').value = existing[0].times;
    byId('clear-repeat').hidden = !existing.length;
    byId('apply-repeat').textContent = (existing.length ? 'Atualizar ×' : 'Repetir ×') + repeatTimes();
  }

  function applyRepeat() {
    try {
      const times = repeatTimes();
      const next = model.setRepeat(song, selectedChords(), times);
      byId('repeat-times').value = times;
      change(next, { feedback: 'Os acordes repetem ' + times + ' vezes.' });
      // The box is done, so the chords are let go.
      clearSelection();
    } catch (error) {
      message(error.message, true);
    }
  }

  function paintSelection() {
    for (const button of lines.querySelectorAll('.placed-chord')) {
      const { line, index } = chordRef(button);
      button.setAttribute('aria-pressed', String(isSelected(line, index)));
    }
    updateSelectionTools();
  }

  function renderPatterns() {
    if (patternsShown === song.patterns) return;
    patternsShown = song.patterns;
    const items = song.patterns.map((pattern, index) => {
      const item = document.createElement('div');
      item.className = 'pattern-item';
      const apply = document.createElement('button');
      apply.type = 'button';
      apply.draggable = true;
      apply.textContent = pattern.name;
      apply.setAttribute('aria-label', 'Aplicar ' + pattern.name);
      apply.dataset.applyPattern = index;
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'danger';
      remove.textContent = 'Remover';
      remove.setAttribute('aria-label', 'Remover padrão ' + pattern.name);
      remove.dataset.removePattern = index;
      item.append(apply, remove);
      return item;
    });
    patternList.replaceChildren(...items);
    byId('pattern-help').textContent = items.length
      ? 'Clica num padrão para o aplicar a partir do cursor na letra.'
      : 'Seleciona acordes na folha e guarda-os como padrão.';
  }

  function clearSelection() {
    const hadPreview = Boolean(blockPaste?.target);
    blockPaste = null;
    selected = null;
    placement = null;
    groupSelection = [];
    selectionMode = false;
    eraseMode = false;
    // Picking lines ends too. The lines of a mark being edited stay selected,
    // and a new mark that was only being drafted leaves the sheet.
    const hadDraft = drawn.draft !== null;
    lineMode = false;
    lineDrag = null;
    if (editingMark === null) lineSelection = null;
    paintLineSelection();
    endMarquee();
    endDrag();
    if (hadPreview || (hadDraft && !lineSelection)) render();
    else updateTools();
    for (const button of lines.querySelectorAll('.placed-chord[aria-pressed="true"]')) {
      button.setAttribute('aria-pressed', 'false');
    }
  }

  function lineIndex(element) {
    return Number(element.closest('.song-line').dataset.line);
  }

  function focusLyric(index, column = 0) {
    const input = lines.children[index].querySelector('.lyric-input');
    input.focus();
    input.setSelectionRange(column, column);
    rememberCursor(input);
  }

  function measureText(row, at) {
    const node = row.querySelector('.lyric-measure').firstChild;
    const space = song.layout.lyricSize * .6;
    let gaps = 0;
    for (const gap of row.gaps || []) if (gap.at <= at) gaps += gap.size;
    if (!node) return at * space + gaps;
    const index = Math.min(at, node.length);
    range.setStart(node, index);
    range.collapse(true);
    const left = range.getBoundingClientRect().left - node.parentElement.getBoundingClientRect().left;
    return left + Math.max(0, at - index) * space + gaps;
  }

  function chordHeight() {
    return Math.max(28, Math.ceil(song.layout.chordSize * 1.25 + 6));
  }

  // Minimum distance between the end of one chord name and the start of the next.
  function chordSpace() {
    return Math.round(song.layout.chordSize * .6) + 6;
  }

  // Shows the lyric with the gaps that make room for the chords. A gap inside
  // a word gets a dash, as in songbooks, so the syllables still read as one word.
  function renderStretchedLyric(row, text) {
    const view = row.querySelector('.print-lyric');
    const parts = [];
    let offset = 0;
    for (const { at, size } of row.gaps) {
      if (at >= text.length) break;
      parts.push(text.slice(offset, at));
      const gap = document.createElement('span');
      gap.className = 'lyric-gap';
      gap.style.width = size + 'px';
      if (/[\p{L}\p{N}]/u.test(text[at - 1] || '') && /[\p{L}\p{N}]/u.test(text[at])) gap.textContent = '-';
      parts.push(gap);
      offset = at;
    }
    parts.push(text.slice(offset));
    view.replaceChildren(...parts);
  }

  function markSvg(shape, width, height, mirrored = false) {
    const svg = document.createElementNS(svgNs, 'svg');
    svg.setAttribute('viewBox', '0 0 ' + width + ' ' + height);
    svg.setAttribute('width', width);
    svg.setAttribute('height', height);
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(svgNs, 'path');
    path.setAttribute('d', model.markPath(shape, width, height, mirrored).map(({ start, segments }) =>
      'M' + start.join(' ') + segments.map((point) => (point.length === 2 ? 'L' : 'C') + point.join(' ')).join('')).join(''));
    svg.append(path);
    return svg;
  }

  // A note in its own size, weight, slant and colour. What it leaves out
  // follows the chords, as set in .mark-note.
  function styleNote(note, { size, bold, italic, color }) {
    note.style.fontSize = size ? size + 'px' : '';
    note.style.fontWeight = bold ? '700' : '400';
    note.style.fontStyle = italic ? 'italic' : 'normal';
    note.style.color = color || '';
  }

  // Moves and turns a note from where its position puts it. A turned note
  // keeps to one line, so the PDF can draw it as one turned line of text.
  function placeNote(note, { dx, dy, angle }) {
    note.style.translate = dx || dy ? dx + 'px ' + dy + 'px' : '';
    note.style.rotate = angle ? angle + 'deg' : '';
    note.toggleAttribute('data-rotated', Boolean(angle));
  }

  function markNote(mark) {
    const note = document.createElement('span');
    note.className = 'mark-note';
    note.dataset.editMark = mark.id;
    note.title = 'Arrasta para mover · clica para editar';
    note.textContent = mark.text;
    note.classList.toggle('is-draft', mark.id === drawn.draft);
    styleNote(note, mark);
    placeNote(note, mark);
    return note;
  }

  // The marks as drawn. While a mark is being made or changed, the sheet
  // shows it as it will be, from the lines picked and the look in the panel,
  // before it is confirmed. draft is the id of that mark. The PDF never shows
  // a draft.
  let drawn = { song: null, draft: null };
  let printing = false;
  function draftMarks() {
    const range = lineSelection && selectedLineRange();
    if (!range || printing || byId('mark-body').hidden || !pdfPreview.hidden) return { song, draft: null };
    try {
      const next = model.setMark(song, range.from, range.to, markLook(), editingMark ?? undefined);
      return { song: next, draft: next.lines[range.from].mark.id };
    } catch {
      return { song, draft: null };
    }
  }

  function shownLines() {
    return drawn.song?.lines.length === song.lines.length ? drawn.song.lines : song.lines;
  }

  function shownMark(index) {
    return shownLines()[index]?.mark;
  }

  // Printing the editor from the browser shows the song without a draft.
  window.addEventListener('beforeprint', () => {
    printing = true;
    if (drawn.draft !== null) render();
  });
  window.addEventListener('afterprint', () => {
    printing = false;
    if (lineSelection) render();
  });

  // Redraws the sheet once the panel settles, so the draft follows each change.
  let draftFrame = 0;
  function showDraft() {
    paintLineSelection();
    cancelAnimationFrame(draftFrame);
    draftFrame = requestAnimationFrame(render);
  }

  // Draws one shape beside each run of marked rows in the container. The shape
  // spans the rows' chords and lyrics. A note at the side is centred on the
  // run, with the shape between it and the lyrics: on the left the shape
  // points left to it, and on the right the shape goes after the widest line
  // and is mirrored to point right. A run that goes on in another column
  // carries its note only where it starts.
  function drawMarks(container) {
    for (const old of container.querySelectorAll(':scope > .mark-shape, :scope > .mark-side-note')) old.remove();
    const runs = [];
    for (const row of container.children) {
      if (!row.matches('.song-line')) continue;
      const id = row.dataset.mark;
      const last = runs.at(-1);
      if (id === undefined) continue;
      if (last?.id === id && last.last.nextElementSibling === row) last.last = row;
      else runs.push({ id, first: row, last: row });
    }
    for (const { first, last } of runs) {
      const mark = shownMark(Number(first.dataset.line));
      if (!mark) continue;
      const { shape, place } = mark;
      // Only the run's first line carries the note, so a run continued in another column has none.
      const text = first.dataset.markText;
      const firstBody = first.querySelector('.line-body');
      const lastBody = last.querySelector('.line-body');
      const top = first.offsetTop + firstBody.offsetTop;
      const height = Math.max(8, last.offsetTop + lastBody.offsetTop + lastBody.offsetHeight - top);
      const onRight = place === 'right';
      let shapeLeft = first.offsetLeft + 3 + (place === 'left' ? sideNoteWidth : 0);
      if (onRight) {
        let widest = 0;
        for (let row = first; row; row = row === last ? null : row.nextElementSibling) {
          widest = Math.max(widest, Number(row.dataset.contentWidth) || 0);
        }
        shapeLeft = first.offsetLeft + widest + sideNoteGap;
      }
      const element = document.createElement('span');
      element.className = 'mark-shape';
      element.dataset.shape = shape;
      // A shape faces its note on the right, unless it is flipped.
      element.toggleAttribute('data-mirrored', onRight !== mark.flip);
      element.classList.toggle('is-draft', mark.id === drawn.draft);
      element.style.color = mark.color || '';
      element.style.top = top + 'px';
      element.style.left = shapeLeft + 'px';
      element.append(markSvg(shape, markWidth, height, onRight !== mark.flip));
      container.append(element);
      if (!text || (place !== 'left' && !onRight)) continue;
      const note = markNote(mark);
      note.classList.add('mark-side-note');
      note.dataset.place = place;
      if (onRight) {
        const left = shapeLeft + markWidth + sideNoteGap;
        note.style.left = left + 'px';
        note.style.maxWidth = Math.max(sideNoteWidth, container.clientWidth - left) + 'px';
      } else {
        note.style.left = first.offsetLeft + 'px';
        note.style.width = sideNoteWidth - sideNoteGap + 'px';
      }
      container.append(note);
      note.style.top = Math.max(top, top + (height - note.offsetHeight) / 2) + 'px';
    }
  }

  let marksFrame = 0;
  function scheduleMarks() {
    cancelAnimationFrame(marksFrame);
    marksFrame = requestAnimationFrame(() => drawMarks(lines));
  }

  function layoutLine(index) {
    const row = lines.children[index];
    const line = song.lines[index] || model.blankLine();
    const measure = row.querySelector('.lyric-measure');
    const output = row.querySelector('.placed-chords');
    const fragment = document.createDocumentFragment();
    const editing = index === editingLine;
    const space = chordSpace();
    measure.textContent = line.text;
    row.gaps = [];
    const trackEnds = [];

    chordMeasure.font = '700 ' + song.layout.chordSize + 'px ' + chordFont;
    const items = line.chords.map((chord, chordIndex) => ({ chord, chordIndex, at: chord.at }));
    if (blockPaste?.target) {
      const { line: start, column } = blockPaste.target;
      for (const chord of blockPaste.rows[index - start] || []) {
        items.push({ chord, at: column + chord.at, preview: true });
      }
    }
    items.sort((first, second) => first.at - second.at);
    // Repeat boxes need room for their left edge before the first chord and
    // for the edge and the ×N label after the last one.
    const groups = model.repeatGroups(line);
    const boxStarts = new Set(groups.map((group) => group.chords[0]));
    const boxEnds = new Map(groups.map((group) => [group.chords.at(-1), group.times]));
    // Chords sharing a position sit side by side. When a chord would collide
    // with the previous one, the lyric opens a gap before its character, so
    // every chord stays on one row directly above its syllable. The line being
    // typed in keeps its plain text and stacks colliding chords instead.
    let end = -Infinity;
    let previousAt = null;
    for (const item of items) {
      item.name = model.chordName(item.chord);
      item.width = chordMeasure.measureText(item.name).width;
      item.lead = !item.preview && boxStarts.has(item.chordIndex) ? boxPadding : 0;
      const times = !item.preview && boxEnds.get(item.chordIndex);
      item.tail = times ? boxPadding + labelGap + chordMeasure.measureText(repeatLabel(times)).width : 0;
      let x = item.at === previousAt ? end + item.lead : measureText(row, item.at);
      if (!editing && item.at !== previousAt && x - item.lead < end) {
        row.gaps.push({ at: item.at, size: Math.ceil(end - x + item.lead) });
        x = measureText(row, item.at);
      }
      item.x = x;
      end = x + item.width + item.tail + space;
      previousAt = item.at;
    }
    const gapWidth = row.gaps.reduce((sum, gap) => sum + gap.size, 0);
    let width = measure.getBoundingClientRect().width + gapWidth + 8;
    row.toggleAttribute('data-stretched', row.gaps.some((gap) => gap.at < line.text.length));
    renderStretchedLyric(row, line.text);

    const placed = new Map();
    for (const item of items.toSorted((first, second) => first.x - second.x)) {
      const { chord, chordIndex, x, preview, name, width: nameWidth, lead, tail } = item;
      const end = x + nameWidth + tail + space;
      let track = trackEnds.findIndex((previousEnd) => previousEnd <= x - lead + .5);
      if (track < 0) track = trackEnds.length;
      trackEnds[track] = end;
      item.track = track;
      if (!preview) placed.set(chordIndex, item);
      width = Math.max(width, end);
      const button = document.createElement(preview ? 'span' : 'button');
      button.className = preview ? 'preview-chord' : 'placed-chord';
      button.textContent = name;
      if (preview) {
        button.setAttribute('aria-hidden', 'true');
      } else {
        button.type = 'button';
        button.draggable = true;
        button.dataset.chord = chordIndex;
        button.setAttribute('aria-label', name + ', linha ' + (index + 1) + ', posição ' + (chord.at + 1));
        button.setAttribute('aria-pressed', String(isSelected(index, chordIndex)));
      }
      button.style.left = x + 'px';
      button.dataset.track = track;
      fragment.append(button);
    }
    // While a line is being typed in, a box is drawn only if its chords share a row.
    for (const group of groups) {
      const members = group.chords.map((chordIndex) => placed.get(chordIndex));
      if (members.some((item) => !item || item.track !== members[0].track)) continue;
      const first = members.reduce((min, item) => item.x < min.x ? item : min);
      const last = members.reduce((max, item) => item.x + item.width > max.x + max.width ? item : max);
      const left = first.x - boxPadding;
      const right = last.x + last.width + boxPadding;
      const box = document.createElement('span');
      box.className = 'repeat-box';
      box.setAttribute('aria-hidden', 'true');
      box.style.left = left + 'px';
      box.style.width = (right - left) + 'px';
      box.dataset.track = members[0].track;
      box.dataset.shift = -2;
      const label = document.createElement('span');
      label.className = 'repeat-label';
      label.textContent = repeatLabel(group.times);
      label.setAttribute('aria-label', 'repetir ' + group.times + ' vezes');
      label.style.left = (right + labelGap) + 'px';
      label.dataset.track = members[0].track;
      fragment.append(box, label);
    }
    const step = chordHeight() + 3;
    for (const element of fragment.children) {
      const bottom = (trackEnds.length - 1 - Number(element.dataset.track)) * step + Number(element.dataset.shift || 0);
      element.style.bottom = bottom + 'px';
    }
    // A mark takes room on the left of the line, or after it when it faces a note on the right.
    const mark = shownMark(index);
    const place = mark?.place;
    const indent = !mark ? 0 : place === 'right' ? sideNoteGap + markWidth : markIndent + (place === 'left' ? sideNoteWidth : 0);
    row.dataset.contentWidth = Math.ceil(width);
    row.style.setProperty('--line-width', Math.ceil(width + indent) + 'px');
    // A row that changes height moves the marks below it.
    if (mark || lines.querySelector('.mark-shape')) scheduleMarks();
    row.style.setProperty('--track-height', (trackEnds.length ? trackEnds.length * step - 3 : 18) + 'px');
    output.replaceChildren(fragment);
  }

  function renderFormat() {
    for (const button of font.querySelectorAll('[data-font]')) {
      button.setAttribute('aria-checked', String(button.dataset.font === song.font));
    }
    for (const input of formatInputs) {
      const value = song.layout[input.dataset.layout];
      input.value = value;
      const output = input.previousElementSibling;
      output.textContent = value + output.dataset.unit;
    }
    for (const input of colorInputs) input.value = song.layout[input.dataset.color];
    for (const control of choiceControls) {
      const value = song.layout[control.dataset.choice];
      if (control.type === 'checkbox') control.checked = value;
      else control.setAttribute('aria-checked', String(control.dataset.value === String(value)));
    }
    for (const button of swatches.children) {
      const theme = JSON.parse(button.dataset.theme);
      const active = Object.entries(theme).every(([key, color]) => song.layout[key].toLowerCase() === color);
      button.setAttribute('aria-pressed', String(active));
    }
  }

  function render() {
    cancelAnimationFrame(draftFrame);
    drawn = draftMarks();
    editingLine = null;
    if (title.value !== song.title) title.value = song.title;
    for (const input of byId('song-credits').querySelectorAll('[data-credit]')) {
      if (input.value !== song.credits[input.dataset.credit]) input.value = song.credits[input.dataset.credit];
    }
    printTitle.textContent = song.title;
    renderPrintCredits();
    lines.dataset.font = song.font;
    lines.style.setProperty('--lyric-size', song.layout.lyricSize + 'px');
    lines.style.setProperty('--lyric-height', song.layout.lineHeight / 100);
    lines.style.setProperty('--chord-size', song.layout.chordSize + 'px');
    lines.style.setProperty('--line-gap', song.layout.lineGap + 'px');
    lines.style.setProperty('--chord-gap', song.layout.chordGap + 'px');
    lines.style.setProperty('--chord-height', chordHeight() + 'px');
    lines.style.setProperty('--sheet-chord', song.layout.chordColor);
    const paper = byId('paper');
    paper.style.setProperty('--paper-padding', song.layout.paperPadding + 'px');
    paper.style.setProperty('--sheet-ink', song.layout.lyricColor);
    paper.style.setProperty('--sheet-paper', song.layout.paperColor);
    paper.style.setProperty('--title-size', song.layout.titleSize + 'px');
    paper.dataset.titleAlign = song.layout.titleAlign;
    updatePrintFormat();
    renderFormat();
    const fragment = document.createDocumentFragment();
    const previewEnd = blockPaste?.target && (blockPaste.target.line + blockPaste.rows.length);
    const count = Math.max(song.lines.length, previewEnd || 0);
    for (let index = 0; index < count; index++) {
      const line = song.lines[index];
      const row = template.content.firstElementChild.cloneNode(true);
      row.dataset.line = index;
      const input = row.querySelector('.lyric-input');
      input.value = line?.text || '';
      input.setAttribute('aria-label', 'Letra, linha ' + (index + 1));
      if (index === 0 && song.lines.length === 1) input.placeholder = 'Escreve ou cola a letra aqui';
      const lane = row.querySelector('.chord-lane');
      lane.setAttribute('aria-label', 'Colocar acorde na linha ' + (index + 1));
      const mark = line && shownMark(index);
      if (mark) {
        const { id, text, shape, place } = mark;
        row.dataset.mark = id;
        row.dataset.markShape = shape;
        row.dataset.markPlace = place;
        const first = shownMark(index - 1)?.id !== id;
        const last = shownMark(index + 1)?.id !== id;
        // A note above or below sits in the first or last line. A note at the
        // side is drawn with the shape, which needs its text on the first line.
        if (first) row.dataset.markText = text;
        if (text && ((place === 'top' && first) || (place === 'bottom' && last))) {
          const note = markNote(mark);
          if (place === 'top') row.prepend(note);
          else row.append(note);
        }
      }
      if (!line) {
        row.classList.add('preview-line');
        row.inert = true;
      }
      fragment.append(row);
    }
    lines.replaceChildren(fragment);
    for (let index = 0; index < count; index++) layoutLine(index);
    drawMarks(lines);
    paintLineSelection();
    renderPatterns();
    renderMarks();
    updateLineAction();
    updateTools();
    if (!pdfPreview.hidden) renderPdf();
  }

  // Printing the editor shows the credits as text, as it does the title.
  function renderPrintCredits() {
    byId('print-credits').replaceChildren(...model.creditLines(song.credits).map((text, index) => {
      const line = document.createElement('p');
      line.classList.toggle('is-artist', index === 0 && Boolean(song.credits.artist.trim()));
      line.textContent = text;
      return line;
    }));
  }

  function updatePrintFormat() {
    byId('print-format').textContent = '@page { size: A4; margin: ' +
      (pdfPreview.hidden ? song.layout.pageMargin + 'mm' : '0') + '; }';
  }

  function fitScale() {
    const page = pdfPages.firstElementChild;
    return page ? Math.min(1, (pdfViewport.clientWidth - 32) / page.offsetWidth) : 1;
  }

  function scalePdf() {
    if (!pdfPages.firstElementChild) return;
    const scale = pdfZoom ?? fitScale();
    pdfPages.style.setProperty('--preview-scale', scale);
    byId('zoom-fit').textContent = Math.round(scale * 100) + '%';
    byId('zoom-out').disabled = scale <= .3;
    byId('zoom-in').disabled = scale >= 2;
  }

  function zoomPdf(step) {
    const current = pdfZoom ?? fitScale();
    pdfZoom = Math.min(2, Math.max(.3, Math.round((current + step) * 10) / 10));
    scalePdf();
  }

  // The editor makes chord rows tall enough to click. On paper a chord row is
  // only as tall as its text, and a line without chords has no chord row.
  function pdfChordHeight() {
    return Math.ceil(song.layout.chordSize * 1.2);
  }

  function compactRow(row) {
    const step = pdfChordHeight() + 2;
    const items = Array.from(row.querySelectorAll('.placed-chords > [data-track]'));
    const tracks = items.reduce((count, item) => Math.max(count, Number(item.dataset.track) + 1), 0);
    for (const item of items) {
      item.style.bottom = (tracks - 1 - Number(item.dataset.track)) * step + Number(item.dataset.shift || 0) + 'px';
    }
    row.style.setProperty('--track-height', (tracks ? tracks * step - 2 : 0) + 'px');
    row.toggleAttribute('data-chordless', !tracks);
  }

  function renderPdf() {
    pdfPages.replaceChildren();
    pdfPages.style.setProperty('--preview-scale', 1);
    let pageNumber = 0;
    let tooWide = false;
    function newPage() {
      const page = document.createElement('article');
      page.className = 'pdf-paper';
      page.setAttribute('aria-label', 'Página ' + ++pageNumber);
      page.style.setProperty('--pdf-margin', song.layout.pageMargin + 'mm');
      page.style.setProperty('--sheet-ink', song.layout.lyricColor);
      page.style.setProperty('--sheet-paper', song.layout.paperColor);
      page.style.setProperty('--title-size', song.layout.titleSize + 'px');
      const content = document.createElement('div');
      content.className = 'pdf-sheet song-lines';
      content.dataset.font = song.font;
      content.style.cssText = lines.style.cssText;
      content.style.setProperty('--chord-height', pdfChordHeight() + 'px');
      const credits = model.creditLines(song.credits);
      if (pageNumber === 1 && (song.title.trim() || credits.length)) {
        const block = document.createElement('header');
        block.className = 'pdf-heading-block';
        if (song.title.trim()) {
          const heading = document.createElement('h3');
          heading.className = 'pdf-title';
          heading.dataset.align = song.layout.titleAlign;
          heading.textContent = song.title;
          block.append(heading);
        }
        for (const [index, text] of credits.entries()) {
          const line = document.createElement('p');
          const artist = index === 0 && Boolean(song.credits.artist.trim());
          line.className = 'pdf-credit' + (artist ? ' is-artist' : '');
          line.dataset.align = song.layout.titleAlign;
          line.style.color = artist ? song.layout.lyricColor : mixColor(song.layout.lyricColor, song.layout.paperColor, .7);
          line.textContent = text;
          block.append(line);
        }
        content.append(block);
      }
      const grid = document.createElement('div');
      grid.className = 'pdf-columns';
      grid.style.setProperty('--columns', song.layout.columns);
      const columns = Array.from({ length: song.layout.columns }, () => {
        const column = document.createElement('div');
        column.className = 'pdf-column';
        return column;
      });
      grid.append(...columns);
      content.append(grid);
      page.append(content);
      pdfPages.append(page);
      return { page, content, columns };
    }
    let { page, content, columns } = newPage();
    let column = 0;
    let rowsInColumn = 0;
    for (const source of lines.querySelectorAll(':scope > .song-line')) {
      const row = source.cloneNode(true);
      row.removeAttribute('data-line-selected');
      for (const control of row.querySelectorAll('input, .lyric-measure, .chord-lane')) control.remove();
      for (const chord of row.querySelectorAll('.placed-chord')) {
        const printed = document.createElement('span');
        printed.className = 'placed-chord';
        printed.style.cssText = chord.style.cssText;
        printed.dataset.track = chord.dataset.track;
        printed.textContent = chord.textContent;
        chord.replaceWith(printed);
      }
      compactRow(row);
      const inset = Number.parseFloat(getComputedStyle(page).paddingTop) * 2;
      columns[column].append(row);
      // A full column moves on to the next one, and the last column to a new page.
      if (rowsInColumn && content.offsetHeight > page.clientHeight - inset) {
        row.remove();
        if (++column === columns.length) {
          ({ page, content, columns } = newPage());
          column = 0;
        }
        columns[column].append(row);
        rowsInColumn = 0;
      }
      rowsInColumn++;
      tooWide ||= Number.parseFloat(row.style.getPropertyValue('--line-width')) > columns[column].clientWidth;
    }
    // A mark that runs into the next column or page is drawn again there.
    for (const container of pdfPages.querySelectorAll('.pdf-column')) drawMarks(container);
    if (song.layout.pageNumbers) {
      for (const [index, page] of Array.from(pdfPages.children).entries()) {
        const number = document.createElement('div');
        number.className = 'pdf-page-number';
        number.style.color = mixColor(song.layout.lyricColor, song.layout.paperColor, .6);
        number.textContent = (index + 1) + ' / ' + pageNumber;
        page.append(number);
      }
    }
    byId('preview-page-count').textContent = pageNumber + (pageNumber === 1 ? ' página' : ' páginas') + ' · A4';
    byId('pdf-warning').hidden = !tooWide;
    byId('pdf-warning').textContent = song.layout.columns > 1
      ? 'Há linhas mais largas do que a coluna. Usa uma coluna, reduz o tamanho da letra ou a margem, ou divide essas linhas.'
      : 'Há linhas mais largas do que a folha. Reduz o tamanho da letra ou a margem, ou divide essas linhas.';
    scalePdf();
  }

  function setPdfMode(active) {
    if (active) {
      savedScroll = window.scrollY;
      clearSelection();
    }
    pdfPreview.hidden = !active;
    byId('paper').inert = active;
    document.body.toggleAttribute('data-preview-pdf', active);
    if (active) {
      formatMenu.open = false;
      pdfSettings.open = !narrowLayout.matches;
      pdfSettings.append(formatPanel);
      render();
      window.scrollTo(0, 0);
      byId('close-pdf').focus({ preventScroll: true });
    } else {
      formatMenu.append(formatPanel);
      pdfPages.replaceChildren();
      render();
      window.scrollTo(0, savedScroll);
      byId('open-pdf').focus({ preventScroll: true });
    }
  }

  function loadJsPdf() {
    if (window.jspdf) return Promise.resolve(window.jspdf);
    jsPdfLoading ||= new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'vendor/jspdf.umd.min.js';
      script.onload = () => resolve(window.jspdf);
      script.onerror = () => {
        jsPdfLoading = null;
        script.remove();
        reject(new Error('Não foi possível carregar o gerador de PDF.'));
      };
      document.head.append(script);
    });
    return jsPdfLoading;
  }

  function mixColor(first, second, weight) {
    const channels = (hex) => [1, 3, 5].map((start) => Number.parseInt(hex.slice(start, start + 2), 16));
    const [a, b] = [channels(first), channels(second)];
    return 'rgb(' + a.map((value, index) => Math.round(value * weight + b[index] * (1 - weight))).join(', ') + ')';
  }

  // The standard PDF fonts cover Latin-1 and common punctuation only.
  function pdfText(text) {
    return text.replaceAll('♯', '#').replaceAll('♭', 'b')
      .replace(/[^\x20-\x7e\xa0-\xff–—‘’“”…€]/gu, '?');
  }

  function rgb(color) {
    return color.match(/[\d.]+/g).slice(0, 3).map(Number);
  }

  // Tab widths depend on the font, so each segment between tabs starts where the preview drew it.
  // The same applies to the gaps that make room for chords.
  function textSegments(element) {
    const segments = [];
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      let start = 0;
      for (const part of node.data.split('\t')) {
        range.setStart(node, start);
        range.collapse(true);
        if (part) segments.push({ text: part, left: range.getBoundingClientRect().left });
        start += part.length + 1;
      }
    }
    return segments;
  }

  // Draws the preview pages as vector text, so the file matches the preview
  // and carries none of the URL or date that the browser adds when printing.
  function buildPdf(jsPDF) {
    const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
    const { artist, composer, lyricist } = song.credits;
    const author = [...new Set([artist, composer, lyricist].map((name) => name.trim()).filter(Boolean))].join(', ');
    doc.setProperties({ title: song.title.trim() || 'Cifra', creator: 'ChordDrop', ...(author && { author }) });
    const probe = document.createElement('span');
    probe.className = 'pdf-probe';
    for (const [pageIndex, page] of Array.from(pdfPages.children).entries()) {
      if (pageIndex) doc.addPage();
      const bounds = page.getBoundingClientRect();
      const scale = 210 / bounds.width;
      doc.setFillColor(...rgb(getComputedStyle(page).backgroundColor));
      doc.rect(0, 0, 210, 297, 'F');
      for (const box of page.querySelectorAll('.repeat-box')) {
        const style = getComputedStyle(box);
        const rect = box.getBoundingClientRect();
        const line = Number.parseFloat(style.borderTopWidth) * 25.4 / 96;
        const radius = Number.parseFloat(style.borderTopLeftRadius) * 25.4 / 96;
        doc.setDrawColor(...rgb(style.borderTopColor));
        doc.setLineWidth(line);
        doc.roundedRect((rect.left - bounds.left) * scale + line / 2, (rect.top - bounds.top) * scale + line / 2,
          rect.width * scale - line, rect.height * scale - line, radius, radius, 'S');
      }
      // jsPDF takes each segment relative to where the previous one ended.
      for (const shape of page.querySelectorAll('.mark-shape')) {
        const rect = shape.getBoundingClientRect();
        const style = getComputedStyle(shape.querySelector('path'));
        const [x, y] = [(rect.left - bounds.left) * scale, (rect.top - bounds.top) * scale];
        doc.setDrawColor(...rgb(style.stroke));
        doc.setLineWidth(Number.parseFloat(style.strokeWidth) * 25.4 / 96);
        doc.setLineCap('round');
        doc.setLineJoin('round');
        for (const { start, segments } of model.markPath(shape.dataset.shape, rect.width * scale, rect.height * scale, shape.hasAttribute('data-mirrored'))) {
          let current = start;
          const relative = segments.map((point) => {
            const moved = point.map((value, index) => value - current[index % 2]);
            current = point.slice(-2);
            return moved;
          });
          doc.lines(relative, x + start[0], y + start[1], [1, 1], 'S', false);
        }
      }
      for (const element of page.querySelectorAll('.pdf-title, .pdf-credit, .mark-note, .print-lyric, .placed-chord, .repeat-label, .pdf-page-number')) {
        if (!element.textContent.trim()) continue;
        const style = getComputedStyle(element);
        const segments = textSegments(element);
        element.prepend(probe);
        const baseline = (probe.getBoundingClientRect().bottom - bounds.top) * scale;
        probe.remove();
        const lyric = element.matches('.print-lyric');
        const title = element.matches('.pdf-title, .pdf-credit, .mark-note');
        const bold = Number(style.fontWeight) >= 600;
        const italic = style.fontStyle === 'italic';
        doc.setFont(lyric ? pdfFonts[song.font] : (title && song.font === 'serif' ? 'times' : 'helvetica'),
          bold && italic ? 'bolditalic' : bold ? 'bold' : italic ? 'italic' : 'normal');
        doc.setFontSize(Number.parseFloat(style.fontSize) * .75);
        doc.setTextColor(...rgb(style.color));
        // A turned note is measured unturned, then its first baseline point is
        // turned around the note's centre, as the page turns it.
        const angle = Number.parseFloat(element.style.rotate) || 0;
        if (angle) {
          element.style.rotate = '';
          const box = element.getBoundingClientRect();
          element.prepend(probe);
          const start = probe.getBoundingClientRect();
          probe.remove();
          element.style.rotate = angle + 'deg';
          const [centerX, centerY] = [(box.left + box.right) / 2, (box.top + box.bottom) / 2];
          const [fromX, fromY] = [start.left - centerX, start.bottom - centerY];
          const turn = angle * Math.PI / 180;
          const x = centerX + fromX * Math.cos(turn) - fromY * Math.sin(turn);
          const y = centerY + fromX * Math.sin(turn) + fromY * Math.cos(turn);
          doc.text(pdfText(element.textContent), (x - bounds.left) * scale, (y - bounds.top) * scale, { angle: -angle });
          continue;
        }
        if (title) {
          const box = element.getBoundingClientRect();
          const align = ['center', 'right'].includes(style.textAlign) ? style.textAlign : 'left';
          const anchor = { left: box.left, center: (box.left + box.right) / 2, right: box.right }[align];
          doc.text(pdfText(element.textContent), (anchor - bounds.left) * scale, baseline, {
            align, maxWidth: box.width * scale, lineHeightFactor: Number.parseFloat(style.lineHeight) / Number.parseFloat(style.fontSize) || 1.2
          });
          continue;
        }
        for (const { text, left } of segments) doc.text(pdfText(text), (left - bounds.left) * scale, baseline);
      }
    }
    return doc;
  }

  async function downloadPdf() {
    const button = byId('download-pdf');
    button.disabled = true;
    message('A preparar o PDF…');
    try {
      const { jsPDF } = await loadJsPdf();
      if (pdfPreview.hidden) return;
      buildPdf(jsPDF).save(fileName('pdf'));
      message('PDF descarregado.');
    } catch (error) {
      message(error.message || 'Não foi possível criar o PDF. Usa Imprimir como alternativa.', true);
    } finally {
      button.disabled = false;
    }
  }

  new ResizeObserver(scalePdf).observe(pdfViewport);
  narrowLayout.addEventListener('change', () => {
    if (!pdfPreview.hidden) pdfSettings.open = !narrowLayout.matches;
  });
  byId('close-pdf').addEventListener('click', () => setPdfMode(false));
  byId('open-pdf').addEventListener('click', () => setPdfMode(true));
  byId('download-pdf').addEventListener('click', downloadPdf);
  byId('print-pdf').addEventListener('click', () => window.print());
  byId('zoom-in').addEventListener('click', () => zoomPdf(.1));
  byId('zoom-out').addEventListener('click', () => zoomPdf(-.1));
  byId('zoom-fit').addEventListener('click', () => {
    pdfZoom = null;
    scalePdf();
  });

  function replaceLine(index, ...replacement) {
    return { ...song, lines: song.lines.toSpliced(index, 1, ...replacement) };
  }

  function placeAt(index, at) {
    const pending = placement || { kind: 'add', chord: currentChord() };
    if (!pending.chord) {
      message('Escreve um símbolo de acorde válido.', true);
      return;
    }
    const next = { ...song, lines: song.lines.map((line) => ({ ...line, chords: [...line.chords] })) };
    let chord = { ...model.withoutRepeat(pending.chord), at };
    if (pending.kind === 'update') {
      // A renamed chord keeps its place in a repeat box.
      const { repeatStart, repeatTimes } = song.lines[pending.from.line].chords[pending.from.index];
      chord = { ...chord, ...(repeatStart && { repeatStart }), ...(repeatTimes && { repeatTimes }) };
      next.lines[pending.from.line].chords.splice(pending.from.index, 1);
    } else if (pending.kind === 'move') {
      // A chord with a box of its own takes the box along. A chord leaving a
      // larger box hands the box edge to its neighbour.
      const from = next.lines[pending.from.line];
      if (pending.chord.repeatStart && pending.chord.repeatTimes) {
        chord = { ...pending.chord, at };
        from.chords.splice(pending.from.index, 1);
      } else {
        next.lines[pending.from.line] = model.removeChords(from, [pending.from.index]);
      }
    }
    const chords = next.lines[index].chords;
    const chordIndex = pending.kind === 'update' ? pending.from.index : chords.length;
    chords.splice(chordIndex, 0, chord);
    const keepSelected = pending.kind === 'update';
    clearSelection();
    if (keepSelected) selected = { line: index, index: chordIndex };
    change(model.rememberChords(next), { repaint: false, feedback: pending.kind === 'move' ? 'Acorde movido.' : 'Acorde ' + (keepSelected ? 'atualizado.' : 'colocado.') });
    if (pending.from && pending.from.line !== index) layoutLine(pending.from.line);
    layoutLine(index);
    updateTools();
    if (keepSelected) lines.children[index].querySelector('[data-chord="' + chordIndex + '"]').focus();
  }

  function pointerColumn(row, x) {
    const index = lineIndex(row);
    const text = song.lines[index]?.text || '';
    const start = row.querySelector('.lyric-measure').getBoundingClientRect().left;
    let low = 0;
    let high = text.length;
    while (low < high) {
      const mid = Math.floor((low + high) / 2);
      const boundary = (measureText(row, mid) + measureText(row, mid + 1)) / 2;
      if (x - start < boundary) high = mid;
      else low = mid + 1;
    }
    if (low > 0 && /[\uDC00-\uDFFF]/.test(text[low] || '')) return low - 1;
    return low;
  }

  function showPlacement(lane, clientX) {
    const row = lane.closest('.song-line');
    const at = pointerColumn(row, clientX);
    lane.style.setProperty('--placement-offset', measureText(row, at) + 'px');
    lane.dataset.preview = '';
  }

  function endDrag() {
    dragging = null;
    if (touchDrag) {
      cancelAnimationFrame(touchDrag.frame);
      touchDrag.preview?.remove();
      touchDrag = null;
    }
    dragTarget(null);
  }

  function dragData(button) {
    if (button.id === 'paste-chords') {
      return { kind: 'block', label: 'Acordes copiados', rows: chordClipboard, feedback: 'Acordes colados.' };
    }
    if ('applyPattern' in button.dataset) {
      const pattern = song.patterns[Number(button.dataset.applyPattern)];
      return { kind: 'block', label: pattern.name, rows: pattern.rows, feedback: 'Padrão aplicado.' };
    }
    if (button.matches('.library-chord')) {
      return { kind: 'add', chord: song.library[Number(button.dataset.libraryChord)] };
    }
    const from = chordRef(button);
    if (groupSelection.length > 1 && isSelected(from.line, from.index)) {
      return { kind: 'block', label: 'Seleção de acordes', rows: model.chordBlock(song, groupSelection), from: groupSelection, feedback: 'Seleção movida.' };
    }
    return { kind: 'move', chord: song.lines[from.line].chords[from.index], from };
  }

  function dragTarget(row, clientX) {
    const lane = row?.querySelector('.chord-lane') || null;
    if (dragLane && dragLane !== lane) {
      dragLane.classList.remove('is-drop-target');
      dragLane.removeAttribute('data-preview');
    }
    dragLane = lane;
    if (lane) {
      lane.classList.add('is-drop-target');
      showPlacement(lane, clientX);
    }
  }

  function dropOn(row, clientX) {
    const line = lineIndex(row);
    const column = pointerColumn(row, clientX);
    if (dragging.kind === 'block') {
      const block = dragging;
      startBlock(block);
      setBlockTarget(line, column);
      return;
    }
    placement = dragging;
    placeAt(line, column);
  }

  function removeChord({ line, index }, repeat = false) {
    const previous = song.lines[line];
    clearSelection();
    eraseMode = repeat;
    change(replaceLine(line, model.removeChords(previous, [index])), {
      repaint: false, feedback: 'Acorde removido.'
    });
    layoutLine(line);
    updateTools();
    if (!repeat) focusLyric(line, previous.chords[index].at);
  }

  function replaceWithLines(input, parts) {
    const index = lineIndex(input);
    const start = input.selectionStart;
    const end = input.selectionEnd;
    const nextLines = model.insertLines(song.lines[index], start, end, parts);
    clearSelection();
    change(replaceLine(index, ...nextLines));
    focusLyric(index + parts.length - 1, parts.at(-1).length);
  }

  function joinWithPrevious(input) {
    const index = lineIndex(input);
    if (!index) return false;
    const previous = song.lines[index - 1];
    const joined = model.joinLines(previous, song.lines[index]);
    clearSelection();
    change({ ...song, lines: song.lines.toSpliced(index - 1, 2, joined) });
    focusLyric(index - 1, previous.text.length);
    return true;
  }

  function addLine() {
    clearSelection();
    change({ ...song, lines: [...song.lines, model.blankLine()] });
    focusLyric(song.lines.length - 1);
  }

  function rememberCursor(input) {
    insertionPoint = { line: lineIndex(input), column: input.selectionStart };
    updateLineAction();
  }

  function updateLineAction() {
    const line = Math.min(insertionPoint.line, song.lines.length - 1);
    const button = byId('remove-line');
    button.textContent = 'Remover linha ' + (line + 1);
    button.disabled = song.lines.length === 1 && !song.lines[0].text && !song.lines[0].chords.length;
  }

  function startBlock(block) {
    clearSelection();
    blockPaste = { ...block, target: null };
    updateSelectionTools();
  }

  function setBlockTarget(line, column) {
    blockPaste.target = { line, column };
    render();
  }

  function previewAtCursor(rows, feedback) {
    const input = document.activeElement.closest('.lyric-input');
    if (input) rememberCursor(input);
    const line = Math.min(insertionPoint.line, song.lines.length - 1);
    const column = Math.min(insertionPoint.column, song.lines[line].text.length);
    startBlock({ rows, feedback });
    setBlockTarget(line, column);
    focusLyric(line, column);
  }

  function applyBlock() {
    if (!blockPaste?.target) return;
    const { target: { line, column }, rows, from, feedback } = blockPaste;
    const base = from ? model.removeChordGroup(song, from) : song;
    clearSelection();
    change(model.pasteBlock(base, rows, line, column), { feedback });
    focusLyric(line, column);
  }

  function copyChords() {
    const rows = model.chordBlock(song, selectedChords());
    if (!rows.length) return null;
    chordClipboard = rows;
    selectionMode = false;
    updateSelectionTools();
    message('Acordes copiados. Posiciona o cursor na letra e usa Colar.');
    return rows;
  }

  function endMarquee() {
    marquee?.box.remove();
    marquee = null;
  }

  function updateMarquee(x, y) {
    if (!marquee.started && Math.hypot(x - marquee.x, y - marquee.y) < 5) return;
    marquee.started = true;
    const left = Math.min(x, marquee.x);
    const top = Math.min(y, marquee.y);
    const right = Math.max(x, marquee.x);
    const bottom = Math.max(y, marquee.y);
    Object.assign(marquee.box.style, { left: left + 'px', top: top + 'px', width: (right - left) + 'px', height: (bottom - top) + 'px' });
    const buttons = lines.querySelectorAll('.placed-chord');
    groupSelection = Array.from(buttons).filter((button) => {
      const bounds = button.getBoundingClientRect();
      return bounds.right >= left && bounds.left <= right && bounds.bottom >= top && bounds.top <= bottom;
    }).map(chordRef);
    paintSelection();
  }

  byId('select-chords').addEventListener('click', () => {
    const active = selectionMode;
    clearSelection();
    selectionMode = !active;
    updateSelectionTools();
    if (selectionMode) message('Arrasta na folha para selecionar vários acordes ou clica nos acordes.');
  });
  byId('copy-chords').addEventListener('click', copyChords);
  byId('apply-repeat').addEventListener('click', applyRepeat);
  byId('clear-repeat').addEventListener('click', () => {
    change(model.clearRepeat(song, selectedChords()), { feedback: 'Caixa de repetição removida.' });
  });
  for (const [id, step] of [['repeat-less', -1], ['repeat-more', 1]]) {
    byId(id).addEventListener('click', () => {
      byId('repeat-times').value = Math.min(99, Math.max(2, repeatTimes() + step));
      updateRepeatTools();
    });
  }
  byId('repeat-times').addEventListener('input', updateRepeatTools);
  byId('repeat-times').addEventListener('keydown', (event) => {
    if (event.key === 'Enter') applyRepeat();
  });
  byId('paste-chords').addEventListener('click', () => startBlock({ rows: chordClipboard, feedback: 'Acordes colados.' }));
  byId('apply-paste').addEventListener('click', applyBlock);
  byId('cancel-paste').addEventListener('click', clearSelection);
  byId('erase-chords').addEventListener('click', () => {
    const active = eraseMode;
    clearSelection();
    eraseMode = !active;
    updateSelectionTools();
    if (eraseMode) message('Clica nos acordes para os apagar. Usa Anular para os recuperar.');
  });

  byId('pattern-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const nameInput = byId('pattern-name');
    const name = nameInput.value.trim();
    if (!name) { nameInput.focus(); return; }
    const rows = model.chordBlock(song, selectedChords());
    if (!rows.length) return;
    const existing = song.patterns.findIndex((pattern) => pattern.name.toLocaleLowerCase() === name.toLocaleLowerCase());
    const patterns = existing < 0
      ? [...song.patterns, { name, rows }]
      : song.patterns.toSpliced(existing, 1, { name, rows });
    nameInput.value = '';
    selectionMode = false;
    change({ ...song, patterns }, { feedback: 'Padrão guardado.' });
  });
  patternList.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    if ('applyPattern' in button.dataset) {
      const pattern = song.patterns[Number(button.dataset.applyPattern)];
      patternMenu.open = false;
      startBlock({ rows: pattern.rows, feedback: 'Padrão aplicado.' });
    } else {
      const patterns = song.patterns.toSpliced(Number(button.dataset.removePattern), 1);
      change({ ...song, patterns }, { feedback: 'Padrão removido.' });
      byId('pattern-name').focus();
    }
  });

  const markForm = byId('mark-form');
  const markText = byId('mark-text');
  const markShapes = byId('mark-shapes');
  const selectLines = byId('select-lines');
  let editingMark = null;
  let markShape = 'line';
  let markPlace = 'top';
  // The note's own style. A size or colour of null follows the chords. The
  // note can be moved and turned, and the shape flipped.
  const plainPlacement = { dx: 0, dy: 0, angle: 0, flip: false };
  let markStyle = { size: null, bold: true, italic: true, color: null, ...plainPlacement };
  const markPlaces = byId('mark-places');
  // Lines picked on the sheet for a mark, from where the selection started to where it ends.
  let lineMode = false;
  let lineSelection = null;
  let lineDrag = null;

  for (const shape of model.markShapes) {
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('role', 'radio');
    button.dataset.shape = shape;
    button.title = markShapeNames[shape];
    button.setAttribute('aria-label', markShapeNames[shape]);
    button.append(markSvg(shape, markWidth, 20));
    markShapes.append(button);
  }

  function markLook() {
    return { text: markText.value, shape: markShape, place: markPlace, ...markStyle };
  }

  function selectedLineRange() {
    if (!lineSelection) return null;
    const last = song.lines.length - 1;
    return {
      from: Math.min(last, lineSelection.anchor, lineSelection.focus),
      to: Math.min(last, Math.max(lineSelection.anchor, lineSelection.focus))
    };
  }

  function rangeLabel({ from, to }) {
    return from === to ? 'Linha ' + (from + 1) : 'Linhas ' + (from + 1) + '–' + (to + 1);
  }

  function paintLineSelection() {
    const range = selectedLineRange();
    for (const row of lines.querySelectorAll(':scope > .song-line')) {
      const index = Number(row.dataset.line);
      row.toggleAttribute('data-line-selected', Boolean(range) && index >= range.from && index <= range.to);
    }
    lines.toggleAttribute('data-line-mode', lineMode);
    selectLines.setAttribute('aria-pressed', String(lineMode));
    byId('mark-range').textContent = range ? rangeLabel(range) : 'Nenhuma linha selecionada';
    for (const button of markShapes.children) {
      button.setAttribute('aria-checked', String(button.dataset.shape === markShape));
    }
    for (const button of markPlaces.children) {
      button.setAttribute('aria-checked', String(button.dataset.place === markPlace));
    }
    paintMarkStyle();
  }

  // Marks open on request. On wide screens the open panel takes two columns,
  // so it stays closed until it is needed.
  const marksKey = 'chorddrop.marks-open';
  function setMarksOpen(open) {
    byId('mark-body').hidden = !open;
    byId('toggle-marks').setAttribute('aria-expanded', String(open));
    document.body.toggleAttribute('data-marks-open', open);
    try { localStorage.setItem(marksKey, open ? '1' : ''); } catch {}
  }
  byId('toggle-marks').addEventListener('click', () => {
    const open = byId('mark-body').hidden;
    // Closing the marks stops picking lines and editing a mark.
    if (!open) resetMarkForm();
    setMarksOpen(open);
  });
  try {
    if (localStorage.getItem(marksKey)) setMarksOpen(true);
  } catch {}

  function renderMarks() {
    const runs = model.markRuns(song);
    byId('mark-count').textContent = runs.length || '';
    byId('mark-list').replaceChildren(...runs.map((run) => {
      const item = document.createElement('div');
      item.className = 'mark-item';
      const edit = document.createElement('button');
      edit.type = 'button';
      edit.dataset.editMark = run.id;
      edit.setAttribute('aria-pressed', String(editingMark === run.id));
      const range = document.createElement('small');
      range.textContent = rangeLabel(run);
      const label = document.createElement('span');
      label.textContent = run.text || markShapeNames[run.shape];
      edit.append(markSvg(run.shape, markWidth, 20), range, label);
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'danger';
      remove.dataset.removeMark = run.id;
      remove.textContent = 'Remover';
      remove.setAttribute('aria-label', 'Remover marca, ' + rangeLabel(run));
      item.append(edit, remove);
      return item;
    }));
  }

  function resetMarkForm() {
    editingMark = null;
    lineMode = false;
    lineSelection = null;
    lineDrag = null;
    markText.value = '';
    // The next mark keeps the font style, but starts in its own place.
    markStyle = { ...markStyle, ...plainPlacement };
    byId('mark-submit').textContent = 'Marcar linhas';
    byId('mark-cancel').hidden = true;
    renderMarks();
    showDraft();
  }

  // Editing a mark selects its lines, so they can be picked again on the sheet.
  function editMark(id) {
    const run = model.markRuns(song).find((item) => item.id === id);
    if (!run) return;
    clearSelection();
    setMarksOpen(true);
    editingMark = id;
    markText.value = run.text;
    markShape = run.shape;
    markPlace = run.place;
    const { size, bold, italic, color, dx, dy, angle, flip } = run;
    markStyle = { size, bold, italic, color, dx, dy, angle, flip };
    byId('mark-size').value = size ?? '';
    lineMode = true;
    lineSelection = { anchor: run.from, focus: run.to };
    byId('mark-submit').textContent = 'Atualizar marca';
    byId('mark-cancel').hidden = false;
    renderMarks();
    showDraft();
    if (narrowLayout.matches) expandMobileTools(true);
    markText.focus({ preventScroll: true });
  }

  // Picking starts from the line with the cursor, or from the lines already picked.
  function startLineMode(hint) {
    const kept = lineSelection;
    clearSelection();
    const line = Math.min(insertionPoint.line, song.lines.length - 1);
    lineMode = true;
    lineSelection = kept || { anchor: line, focus: line };
    showDraft();
    message(hint);
  }

  selectLines.addEventListener('click', () => {
    if (lineMode) {
      lineMode = false;
      paintLineSelection();
      return;
    }
    startLineMode('Clica numa linha, arrasta por várias ou usa Shift + clique. As setas também mudam a seleção.');
  });
  markShapes.addEventListener('click', (event) => {
    const button = event.target.closest('[data-shape]');
    if (!button) return;
    markShape = button.dataset.shape;
    showDraft();
  });
  // Shows the style buttons and a sample of the note as it will look.
  function paintMarkStyle() {
    byId('mark-bold').setAttribute('aria-pressed', String(markStyle.bold));
    byId('mark-italic').setAttribute('aria-pressed', String(markStyle.italic));
    byId('mark-color').value = markStyle.color || song.layout.chordColor;
    byId('mark-color-reset').setAttribute('aria-pressed', String(!markStyle.color));
    const preview = byId('mark-preview');
    preview.textContent = markText.value.trim() || 'Nota';
    preview.style.setProperty('--chord-size', song.layout.chordSize + 'px');
    preview.style.setProperty('--sheet-chord', song.layout.chordColor);
    preview.style.setProperty('--sheet-paper', song.layout.paperColor);
    styleNote(preview, markStyle);
    byId('mark-angle').value = markStyle.angle;
    byId('mark-angle-value').textContent = markStyle.angle + '°';
    byId('mark-flip').setAttribute('aria-pressed', String(markStyle.flip));
    byId('mark-reset-offset').disabled = !markStyle.dx && !markStyle.dy && !markStyle.angle;
  }

  function setMarkStyle(patch) {
    markStyle = { ...markStyle, ...patch };
    showDraft();
  }

  byId('mark-bold').addEventListener('click', () => setMarkStyle({ bold: !markStyle.bold }));
  byId('mark-italic').addEventListener('click', () => setMarkStyle({ italic: !markStyle.italic }));
  byId('mark-size').addEventListener('input', (event) => {
    const value = event.target.valueAsNumber;
    const { min, max } = model.noteSize;
    setMarkStyle({ size: Number.isInteger(value) && value >= min && value <= max ? value : null });
  });
  byId('mark-color').addEventListener('input', (event) => setMarkStyle({ color: event.target.value }));
  byId('mark-color-reset').addEventListener('click', () => setMarkStyle({ color: null }));
  markText.addEventListener('input', showDraft);
  byId('mark-angle').addEventListener('input', (event) => setMarkStyle({ angle: Number(event.target.value) }));
  byId('mark-flip').addEventListener('click', () => setMarkStyle({ flip: !markStyle.flip }));
  byId('mark-reset-offset').addEventListener('click', () => setMarkStyle({ dx: 0, dy: 0, angle: 0 }));

  markPlaces.addEventListener('click', (event) => {
    const button = event.target.closest('[data-place]');
    if (!button) return;
    markPlace = button.dataset.place;
    showDraft();
  });
  markForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const range = selectedLineRange();
    // Without lines picked yet, the button starts picking them.
    if (!range) {
      startLineMode('Escolhe as linhas na folha (clica ou arrasta) e carrega outra vez em Marcar linhas.');
      return;
    }
    try {
      const next = model.setMark(song, range.from, range.to, markLook(), editingMark ?? undefined);
      const feedback = editingMark === null ? 'Marca adicionada.' : 'Marca atualizada.';
      resetMarkForm();
      change(next, { feedback });
    } catch (error) {
      message(error.message, true);
    }
  });
  byId('mark-cancel').addEventListener('click', resetMarkForm);
  byId('mark-list').addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    if ('editMark' in button.dataset) {
      editMark(Number(button.dataset.editMark));
    } else {
      const id = Number(button.dataset.removeMark);
      if (editingMark === id) resetMarkForm();
      change(model.removeMark(song, id), { feedback: 'Marca removida.' });
    }
  });

  // While picking lines, the sheet only selects: a click picks a line, Shift
  // extends the selection and a drag runs over several lines.
  function lineAt(x, y) {
    const row = document.elementFromPoint(x, y)?.closest('#song-lines > .song-line');
    return row && !row.inert ? Number(row.dataset.line) : null;
  }
  lines.addEventListener('pointerdown', (event) => {
    if (!lineMode || event.button !== 0 || event.target.closest('.mark-note')) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const index = lineAt(event.clientX, event.clientY);
    if (index === null) return;
    lineSelection = event.shiftKey && lineSelection ? { ...lineSelection, focus: index } : { anchor: index, focus: index };
    lineDrag = event.pointerId;
    lines.setPointerCapture(event.pointerId);
    showDraft();
  }, true);
  lines.addEventListener('pointermove', (event) => {
    if (lineDrag !== event.pointerId) return;
    const index = lineAt(event.clientX, event.clientY);
    if (index === null || index === lineSelection.focus) return;
    lineSelection = { ...lineSelection, focus: index };
    showDraft();
  });
  for (const eventType of ['pointerup', 'pointercancel']) {
    lines.addEventListener(eventType, (event) => {
      if (lineDrag === event.pointerId) lineDrag = null;
    });
  }
  for (const eventType of ['click', 'dragstart']) {
    lines.addEventListener(eventType, (event) => {
      if (!lineMode) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    }, true);
  }
  document.addEventListener('keydown', (event) => {
    if (!lineMode || !['ArrowUp', 'ArrowDown'].includes(event.key) ||
        document.activeElement.matches('input, textarea, select')) return;
    event.preventDefault();
    const focus = Math.min(song.lines.length - 1, Math.max(0, (lineSelection?.focus ?? 0) + (event.key === 'ArrowUp' ? -1 : 1)));
    lineSelection = event.shiftKey && lineSelection ? { ...lineSelection, focus } : { anchor: focus, focus };
    showDraft();
    lines.children[focus].scrollIntoView({ block: 'nearest' });
  });

  // Dragging a note moves it. The note of the mark being drafted moves with
  // the rest of the draft; the note of a saved mark moves at once, as a
  // change that Anular can undo. A press without a drag still opens the mark.
  let noteDrag = null;
  let noteDragged = false;
  lines.addEventListener('pointerdown', (event) => {
    const note = event.target.closest('.mark-note');
    if (!note || event.button !== 0) return;
    const id = Number(note.dataset.editMark);
    const mark = shownLines().find((line) => line.mark?.id === id)?.mark;
    if (!mark) return;
    event.preventDefault();
    event.stopPropagation();
    noteDrag = { id, note, pointerId: event.pointerId, x: event.clientX, y: event.clientY, dx: mark.dx, dy: mark.dy, moved: false };
    note.setPointerCapture(event.pointerId);
  }, true);
  lines.addEventListener('pointermove', (event) => {
    if (noteDrag?.pointerId !== event.pointerId) return;
    const [moveX, moveY] = [event.clientX - noteDrag.x, event.clientY - noteDrag.y];
    if (!noteDrag.moved && Math.hypot(moveX, moveY) < 4) return;
    noteDrag.moved = true;
    noteDrag.note.style.translate = noteDrag.dx + moveX + 'px ' + (noteDrag.dy + moveY) + 'px';
  });
  function endNoteDrag(event, cancelled) {
    if (noteDrag?.pointerId !== event.pointerId) return;
    const { id, moved, dx, dy, x, y } = noteDrag;
    noteDrag = null;
    if (!moved) return;
    noteDragged = true;
    setTimeout(() => { noteDragged = false; });
    if (cancelled) {
      render();
      return;
    }
    const { min, max } = model.noteOffset;
    const clamp = (value) => Math.min(max, Math.max(min, Math.round(value)));
    const offset = { dx: clamp(dx + event.clientX - x), dy: clamp(dy + event.clientY - y) };
    if (id === drawn.draft) {
      setMarkStyle(offset);
      return;
    }
    const run = model.markRuns(song).find((item) => item.id === id);
    if (!run) {
      render();
      return;
    }
    change(model.setMark(song, run.from, run.to, { ...run, ...offset }, id), { feedback: 'Nota movida. Usa Anular para a pôr onde estava.' });
  }
  lines.addEventListener('pointerup', (event) => endNoteDrag(event, false));
  lines.addEventListener('pointercancel', (event) => endNoteDrag(event, true));

  // The line with the text cursor shows its plain text for typing. Switching
  // waits until the pointer is released so the layout never moves under a click.
  function syncEditingLine() {
    if (pointerHeld) return;
    const input = document.activeElement?.closest?.('.lyric-input');
    const index = input && lines.contains(input) ? lineIndex(input) : null;
    if (index !== editingLine) {
      const previous = editingLine;
      editingLine = index;
      for (const line of [previous, index]) {
        if (line !== null && line < lines.children.length) layoutLine(line);
      }
    }
    if (pendingCaret && pendingCaret.line === index) {
      input.setSelectionRange(pendingCaret.column, pendingCaret.column);
      rememberCursor(input);
    }
    pendingCaret = null;
  }
  lines.addEventListener('focusin', () => setTimeout(syncEditingLine));
  lines.addEventListener('focusout', () => setTimeout(syncEditingLine));
  document.addEventListener('pointerdown', (event) => {
    pointerHeld = true;
    const input = event.target.closest?.('.lyric-input');
    const row = input?.closest('.song-line');
    // A click on a line that shows gaps lands on the character under the pointer.
    pendingCaret = row && row.hasAttribute('data-stretched') && lineIndex(row) !== editingLine
      ? { line: lineIndex(row), column: pointerColumn(row, event.clientX) }
      : null;
  }, true);
  for (const eventType of ['pointerup', 'pointercancel', 'dragend']) {
    document.addEventListener(eventType, () => setTimeout(() => {
      pointerHeld = false;
      syncEditingLine();
    }), true);
  }

  for (const eventType of ['focusin', 'focusout', 'select', 'keyup', 'click']) {
    lines.addEventListener(eventType, (event) => {
      if (event.target.matches('.lyric-input')) rememberCursor(event.target);
    });
  }
  lines.addEventListener('pointerdown', (event) => {
    if (blockPaste || event.button !== 0 || event.pointerType === 'touch' ||
        (!selectionMode && !event.shiftKey) || event.target.closest('.placed-chord')) return;
    event.preventDefault();
    clearSelection();
    selectionMode = true;
    const box = document.createElement('div');
    box.className = 'chord-marquee';
    box.setAttribute('aria-hidden', 'true');
    document.body.append(box);
    marquee = { box, x: event.clientX, y: event.clientY, id: event.pointerId };
    lines.setPointerCapture(event.pointerId);
    updateSelectionTools();
  });
  lines.addEventListener('pointermove', (event) => {
    if (marquee?.id === event.pointerId) updateMarquee(event.clientX, event.clientY);
  });
  lines.addEventListener('pointerup', endMarquee);
  lines.addEventListener('pointercancel', endMarquee);

  document.addEventListener('copy', (event) => {
    const active = document.activeElement;
    if (active.matches('input, textarea') && active.selectionStart !== active.selectionEnd) return;
    const rows = copyChords();
    if (!rows || !event.clipboardData) return;
    event.clipboardData.setData(blockMime, JSON.stringify(rows));
    event.clipboardData.setData('text/plain', rows.map((row) => row.map(model.chordName).join(' ')).join('\n'));
    event.preventDefault();
  });
  document.addEventListener('paste', (event) => {
    const text = event.clipboardData?.getData(blockMime);
    if (!text || !event.target.closest('.editor') || event.target === bulkLyrics) return;
    event.preventDefault();
    event.stopPropagation();
    try {
      chordClipboard = model.readBlock(JSON.parse(text), 500);
      previewAtCursor(chordClipboard, 'Acordes colados.');
    } catch {
      message('Não foi possível colar a seleção de acordes.', true);
    }
  }, true);

  byId('song-credits').addEventListener('input', (event) => {
    const key = event.target.dataset.credit;
    if (!key) return;
    change({ ...song, credits: { ...song.credits, [key]: event.target.value } }, { group: 'credit-' + key, repaint: false });
    renderPrintCredits();
  });
  title.addEventListener('input', () => {
    printTitle.textContent = title.value;
    change({ ...song, title: title.value }, { group: 'title', repaint: false });
  });
  function setLayout(patch, group) {
    if (Object.entries(patch).every(([key, value]) => song.layout[key] === value)) return;
    change({ ...song, layout: { ...song.layout, ...patch } }, { group });
  }
  formatPanel.addEventListener('input', (event) => {
    const target = event.target;
    const color = target.dataset.color;
    const key = target.dataset.layout;
    if (color) {
      if (/^#[\da-f]{6}$/i.test(target.value)) setLayout({ [color]: target.value }, 'color-' + color);
    } else if (key) {
      const { min, max } = model.layoutFields[key];
      const value = target.valueAsNumber;
      if (Number.isInteger(value) && value >= min && value <= max) setLayout({ [key]: value }, 'layout-' + key);
    } else if (target.dataset.choice === 'pageNumbers') {
      setLayout({ pageNumbers: target.checked });
    }
  });
  formatPanel.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.font && button.dataset.font !== song.font) {
      change({ ...song, font: button.dataset.font });
    } else if (button.dataset.choice) {
      const { choice, value } = button.dataset;
      setLayout({ [choice]: model.choiceFields[choice].find((option) => String(option) === value) });
    } else if (button.dataset.theme) {
      setLayout(JSON.parse(button.dataset.theme));
    }
  });
  byId('reset-format').addEventListener('click', () => {
    const { font, layout } = model.empty();
    change({ ...song, font, layout }, { feedback: 'Formatação reposta.' });
  });
  const themeToggle = byId('theme-toggle');
  const prefersDark = matchMedia('(prefers-color-scheme: dark)');
  function colorMode() {
    return document.documentElement.dataset.theme || (prefersDark.matches ? 'dark' : 'light');
  }
  function paintThemeToggle() {
    const dark = colorMode() === 'dark';
    themeToggle.dataset.mode = dark ? 'dark' : 'light';
    themeToggle.title = dark ? 'Usar modo claro' : 'Usar modo escuro';
    themeToggle.setAttribute('aria-label', themeToggle.title);
  }
  themeToggle.addEventListener('click', () => {
    const next = colorMode() === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem('chorddrop.theme', next); } catch {}
    paintThemeToggle();
  });
  prefersDark.addEventListener('change', paintThemeToggle);
  paintThemeToggle();

  function expandMobileTools(active) {
    tools.toggleAttribute('data-expanded', active);
    byId('toggle-tools').setAttribute('aria-expanded', String(active));
  }
  byId('toggle-tools').addEventListener('click', () => expandMobileTools(!tools.hasAttribute('data-expanded')));
  cancelPlacement.addEventListener('click', () => {
    clearSelection();
    const collapsed = narrowLayout.matches && !tools.hasAttribute('data-expanded');
    (collapsed ? byId('toggle-tools') : place).focus({ preventScroll: true });
  });
  byId('add-line').addEventListener('click', addLine);
  byId('remove-line').addEventListener('click', () => {
    const index = Math.min(insertionPoint.line, song.lines.length - 1);
    const remaining = song.lines.toSpliced(index, 1);
    clearSelection();
    change({ ...song, lines: remaining.length ? remaining : [model.blankLine()] }, { feedback: 'Linha removida.' });
    focusLyric(Math.min(index, song.lines.length - 1));
  });
  function setLyricsMode(active) {
    document.body.toggleAttribute('data-editing-lyrics', active);
    byId('paper').hidden = active;
    lyricsEditor.hidden = !active;
    if (active) bulkLyrics.focus();
    else byId('edit-lyrics').focus();
  }
  byId('edit-lyrics').addEventListener('click', () => {
    clearSelection();
    bulkLyrics.value = song.lines.map((line) => line.text).join('\n');
    setLyricsMode(true);
  });
  byId('cancel-lyrics').addEventListener('click', () => setLyricsMode(false));
  lyricsEditor.addEventListener('submit', (event) => {
    event.preventDefault();
    const lyrics = bulkLyrics.value;
    setLyricsMode(false);
    if (lyrics !== song.lines.map((line) => line.text).join('\n')) {
      change(model.editLyrics(song, lyrics), { feedback: 'Letra atualizada.' });
    }
  });
  byId('undo').addEventListener('click', () => moveHistory(undo, redo));
  byId('redo').addEventListener('click', () => moveHistory(redo, undo));

  for (const select of [root, quality, bass]) {
    select.addEventListener('change', () => {
      custom.value = '';
      if (placement?.kind === 'add') {
        placement.chord = currentChord();
        delete placement.libraryIndex;
        updateTools();
      }
      updateChordPreview();
    });
  }

  custom.addEventListener('input', () => {
    if (placement?.kind === 'add') {
      placement.chord = currentChord() || placement.chord;
      delete placement.libraryIndex;
      updateTools();
    }
    updateChordPreview();
  });
  custom.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') place.click();
  });

  place.addEventListener('click', (event) => {
    const chord = currentChord();
    if (!chord) {
      message('Escreve um símbolo de acorde válido.', true);
      return;
    }
    if (selected) {
      const at = song.lines[selected.line].chords[selected.index].at;
      placement = { kind: 'update', chord, from: selected };
      placeAt(selected.line, at);
      return;
    }
    placement = placement?.kind === 'add' ? null : { kind: 'add', chord };
    updateTools();
    if (placement && narrowLayout.matches) {
      expandMobileTools(false);
      if (!event.detail) cancelPlacement.focus({ preventScroll: true });
    }
  });
  byId('move-chord').addEventListener('click', () => {
    if (!selected) return;
    placement = placement?.kind === 'move'
      ? null
      : { kind: 'move', chord: song.lines[selected.line].chords[selected.index], from: selected };
    updateTools();
  });
  byId('remove-chord').addEventListener('click', () => {
    if (selected) removeChord(selected);
  });

  library.addEventListener('click', (event) => {
    const button = event.target.closest('[data-library-chord]');
    if (!button) return;
    const index = Number(button.dataset.libraryChord);
    const isActive = placement?.libraryIndex === index;
    clearSelection();
    if (!isActive) {
      const chord = song.library[index];
      pickChord(chord);
      placement = { kind: 'add', chord, libraryIndex: index };
      updateTools();
    }
  });

  for (const button of document.querySelectorAll('[data-transpose]')) {
    button.addEventListener('click', () => {
      const steps = Number(button.dataset.transpose);
      clearSelection();
      const unpitched = song.lines.some((line) => line.chords.some((chord) => chord.label));
      change(model.transpose(song, steps), {
        feedback: (steps > 0 ? 'Subiu um semitom.' : 'Desceu um semitom.') +
          (unpitched ? ' Os símbolos sem nota reconhecida foram mantidos.' : '')
      });
    });
  }

  // Keyboard placement returns to the lyric. A mouse placement only remembers
  // the position, so the line keeps showing room for its chords.
  function followPlacement(event, index, at) {
    if (!event.detail) {
      focusLyric(index, at);
      return;
    }
    insertionPoint = { line: index, column: at };
    updateLineAction();
  }

  lines.addEventListener('click', (event) => {
    const note = event.target.closest('.mark-note');
    if (note && !blockPaste) {
      // The click that ends a drag only moves the note.
      if (!noteDragged && Number(note.dataset.editMark) !== drawn.draft) editMark(Number(note.dataset.editMark));
      return;
    }
    const row = event.target.closest('.song-line');
    if (blockPaste && row && !row.inert) {
      const input = row.querySelector('.lyric-input');
      const column = event.detail ? pointerColumn(row, event.clientX) : input.selectionStart;
      setBlockTarget(lineIndex(row), column);
      return;
    }
    const button = event.target.closest('button');
    if (!button) return;
    const index = lineIndex(button);
    if (eraseMode) {
      if (button.matches('.placed-chord')) removeChord(chordRef(button), true);
      return;
    }
    if (selectionMode || event.shiftKey) {
      if (!button.matches('.placed-chord')) return;
      if (!selectionMode) {
        groupSelection = selected ? [selected] : [];
        selected = null;
        placement = null;
      }
      selectionMode = true;
      const chord = chordRef(button);
      const existing = groupSelection.findIndex((item) => item.line === chord.line && item.index === chord.index);
      groupSelection = existing < 0 ? [...groupSelection, chord] : groupSelection.toSpliced(existing, 1);
      updateTools();
      paintSelection();
      return;
    }
    if (button.matches('.chord-lane')) {
      const row = lines.children[index];
      const at = event.detail ? pointerColumn(row, event.clientX) : row.querySelector('.lyric-input').selectionStart;
      placeAt(index, at);
      followPlacement(event, index, at);
    } else {
      const chordIndex = Number(button.dataset.chord);
      if (placement?.kind === 'move') {
        const at = song.lines[index].chords[chordIndex].at;
        placeAt(index, at);
        followPlacement(event, index, at);
        return;
      }
      clearSelection();
      selected = { line: index, index: chordIndex };
      pickChord(song.lines[index].chords[chordIndex]);
      button.setAttribute('aria-pressed', 'true');
      button.focus({ preventScroll: true });
      updateTools();
    }
  });

  lines.addEventListener('pointermove', (event) => {
    if ((!placement && !blockPaste) || event.pointerType === 'touch') return;
    const lane = event.target.closest('.chord-lane');
    if (lane) showPlacement(lane, event.clientX);
  });
  lines.addEventListener('pointerout', (event) => {
    event.target.closest('.chord-lane')?.removeAttribute('data-preview');
  });

  lines.addEventListener('beforeinput', (event) => {
    const input = event.target.closest('.lyric-input');
    if (input) selectionBeforeInput = { input, start: input.selectionStart, end: input.selectionEnd, type: event.inputType };
  });
  lines.addEventListener('input', (event) => {
    const input = event.target.closest('.lyric-input');
    if (!input) return;
    const index = lineIndex(input);
    rememberCursor(input);
    const selection = selectionBeforeInput?.input === input ? selectionBeforeInput : null;
    selectionBeforeInput = null;
    change(replaceLine(index, model.editLine(song.lines[index], input.value, selection)), { group: 'line-' + index, repaint: false });
    layoutLine(index);
    updateLineAction();
  });
  lines.addEventListener('paste', (event) => {
    const input = event.target.closest('.lyric-input');
    if (!input || !event.clipboardData) return;
    const parts = model.cleanLines(event.clipboardData.getData('text/plain'));
    if (parts.length < 2) return;
    event.preventDefault();
    replaceWithLines(input, parts);
  });
  lines.addEventListener('keydown', (event) => {
    const input = event.target.closest('.lyric-input');
    if (blockPaste && event.key === 'Enter' && !event.isComposing) {
      const row = event.target.closest('.song-line');
      if (!row) return;
      event.preventDefault();
      if (blockPaste.target && (event.ctrlKey || event.metaKey)) applyBlock();
      else setBlockTarget(lineIndex(row), row.querySelector('.lyric-input').selectionStart);
      return;
    }
    if (event.target.matches('.placed-chord') && ['Backspace', 'Delete'].includes(event.key)) {
      removeChord(chordRef(event.target), eraseMode);
      event.preventDefault();
      return;
    }
    if (!input || event.isComposing) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      if (event.ctrlKey || event.metaKey) {
        const index = lineIndex(input);
        const column = input.selectionStart;
        placeAt(index, column);
        focusLyric(index, column);
      } else {
        replaceWithLines(input, ['', '']);
      }
    } else if (event.key === 'Backspace' && input.selectionStart === 0 && input.selectionEnd === 0 &&
               joinWithPrevious(input)) {
      event.preventDefault();
    }
  });

  document.addEventListener('dragstart', (event) => {
    const button = event.target.closest('.placed-chord, .library-chord, [data-apply-pattern], #paste-chords[draggable="true"]');
    if (!button || !event.dataTransfer) return;
    dragging = dragData(button);
    if (dragging.kind === 'move' && (selectionMode || eraseMode)) {
      dragging = null;
      event.preventDefault();
      return;
    }
    event.dataTransfer.setData('text/plain', dragging.label || button.textContent);
    event.dataTransfer.effectAllowed = dragging.from ? 'move' : 'copy';
  });
  lines.addEventListener('dragover', (event) => {
    const row = event.target.closest('.song-line');
    if (!dragging || !row || row.inert || !event.dataTransfer) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = dragging.from ? 'move' : 'copy';
    dragTarget(row, event.clientX);
  });
  lines.addEventListener('dragleave', (event) => {
    const row = event.target.closest('.song-line');
    if (!row || row.contains(event.relatedTarget)) return;
    if (dragLane?.closest('.song-line') === row) dragTarget(null);
  });
  lines.addEventListener('drop', (event) => {
    const row = event.target.closest('.song-line');
    if (!dragging || !row || row.inert) return;
    event.preventDefault();
    dropOn(row, event.clientX);
  });
  document.addEventListener('dragend', endDrag);

  function touchTarget(x, y) {
    const row = document.elementFromPoint(x, y)?.closest('.song-line');
    return row?.inert ? null : row;
  }

  function scrollTouch() {
    if (!touchDrag?.preview) return;
    const { x, y } = touchDrag;
    const scroll = document.querySelector('.song-scroll');
    const bounds = scroll.getBoundingClientRect();
    if (y >= bounds.top && y <= bounds.bottom && x >= bounds.left && x <= bounds.right) {
      if (x < bounds.left + 24) scroll.scrollLeft -= 8;
      else if (x > bounds.right - 24) scroll.scrollLeft += 8;
    }
    if (y < 45) window.scrollBy(0, -8);
    else if (y > innerHeight - 45) window.scrollBy(0, 8);
    dragTarget(touchTarget(x, y), x);
    touchDrag.frame = requestAnimationFrame(scrollTouch);
  }

  document.addEventListener('pointerdown', (event) => {
    const button = event.target.closest('.placed-chord, .library-chord, [data-apply-pattern], #paste-chords[draggable="true"]');
    if (!button || event.pointerType !== 'touch' || !event.isPrimary) return;
    if (button.matches('.placed-chord') && (selectionMode || eraseMode) && dragData(button).kind === 'move') return;
    touchDrag = { id: event.pointerId, button, x: event.clientX, y: event.clientY };
    button.setPointerCapture(event.pointerId);
  });
  document.addEventListener('pointermove', (event) => {
    if (touchDrag?.id !== event.pointerId) return;
    const { clientX: x, clientY: y } = event;
    if (!touchDrag.preview) {
      if (Math.hypot(x - touchDrag.x, y - touchDrag.y) < 8) return;
      dragging = dragData(touchDrag.button);
      const preview = document.createElement('span');
      preview.className = 'touch-chord';
      preview.setAttribute('aria-hidden', 'true');
      preview.textContent = dragging.label || model.chordName(dragging.chord);
      document.body.append(preview);
      touchDrag.preview = preview;
      touchDrag.frame = requestAnimationFrame(scrollTouch);
    }
    touchDrag.x = x;
    touchDrag.y = y;
    touchDrag.preview.style.transform = 'translate(' + (x + 10) + 'px, ' + (y - 35) + 'px)';
    dragTarget(touchTarget(x, y), x);
  });
  document.addEventListener('pointerup', (event) => {
    if (touchDrag?.id !== event.pointerId) return;
    if (touchDrag.preview) {
      suppressClick = true;
      setTimeout(() => { suppressClick = false; }, 0);
      const target = touchTarget(event.clientX, event.clientY);
      if (target) dropOn(target, event.clientX);
    }
    endDrag();
  });
  document.addEventListener('pointercancel', (event) => {
    if (touchDrag?.id === event.pointerId) endDrag();
  });
  document.addEventListener('click', (event) => {
    if (!suppressClick || !event.isTrusted) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);

  document.addEventListener('keydown', (event) => {
    if (event.isComposing) return;
    if (event.key === 'Escape') {
      if (!lyricsEditor.hidden) { setLyricsMode(false); return; }
      if (!pdfPreview.hidden) { setPdfMode(false); return; }
      if (editingMark !== null) resetMarkForm();
      clearSelection();
      for (const menu of menus) {
        if (!menu.open) continue;
        menu.open = false;
        menu.querySelector('summary').focus();
      }
    }
    if (event.key === 'F2' && lyricsEditor.hidden && pdfPreview.hidden) {
      event.preventDefault();
      byId('edit-lyrics').click();
      return;
    }
    if ((!event.ctrlKey && !event.metaKey) || event.altKey ||
        document.activeElement.matches('#chord-custom, #bulk-lyrics, #pattern-name, #mark-text')) return;
    const key = event.key.toLowerCase();
    if (key === 'z' || key === 'y') {
      event.preventDefault();
      if (key === 'y' || event.shiftKey) moveHistory(redo, undo);
      else moveHistory(undo, redo);
    } else if (key === 's') {
      event.preventDefault();
      byId('save-song').click();
    } else if (key === 'o' && pdfPreview.hidden && lyricsEditor.hidden) {
      event.preventDefault();
      byId('open-song').click();
    } else if (key === 'p' && lyricsEditor.hidden && pdfPreview.hidden) {
      event.preventDefault();
      setPdfMode(true);
    }
  });
  document.addEventListener('click', (event) => {
    for (const menu of menus) {
      if (!menu.contains(event.target)) menu.open = false;
    }
  });

  function readLegacy(html) {
    const template = document.createElement('template');
    template.innerHTML = html;
    const outputs = Array.from(template.content.querySelectorAll('[id="outputImage"]'));
    const output = outputs.reverse().find((item) =>
      Array.from(item.children).some((row) => /^outputContainer\d+$/.test(row.id))
    );
    if (!output) throw new Error('Este ficheiro HTML não contém uma cifra ChordDrop.');
    const oldRoots = ['A', 'Bb', 'B', 'C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab'];
    const family = output.style.fontFamily.toLowerCase();
    const oldFont = family.includes('times') ? 'serif' : family.includes('courier') ? 'mono' : 'sans';
    const legacy = { ...model.empty(), font: oldFont, lines: [] };
    const sheet = output.closest('[id="outputContainer"]');
    legacy.title = model.cleanLines(sheet?.querySelector('[id="titulo"]')?.textContent || '').join(' ');
    for (const row of output.children) {
      if (!/^outputContainer\d+$/.test(row.id)) continue;
      const next = row.nextElementSibling;
      const lyric = next && !/^outputContainer\d+$/.test(next.id) ? next.textContent : '';
      const parts = model.cleanLines(lyric);
      const line = model.blankLine(parts[0]);
      for (const saved of row.querySelectorAll('.draggable')) {
        const note = saved.getAttribute('nota');
        const savedRoot = note !== null && oldRoots[Number(note)];
        const name = savedRoot ? savedRoot + (saved.getAttribute('type') || '') : saved.textContent;
        const chord = model.namedChord(name);
        if (!chord) continue;
        const pixels = Number.parseFloat(saved.style.left);
        const at = Math.min(100000, Math.max(0, Math.round((Number.isFinite(pixels) ? pixels : 0) / 8)));
        line.chords.push({ ...chord, at });
      }
      legacy.lines.push(line, ...parts.slice(1).map(model.blankLine));
    }
    return model.rememberChords(legacy);
  }

  byId('new-song').addEventListener('click', () => {
    openId++;
    insertionPoint = { line: 0, column: 0 };
    clearSelection();
    change(model.empty(), { feedback: 'Cifra nova.' });
    title.focus();
  });
  byId('open-song').addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files[0];
    fileInput.value = '';
    if (!file) return;

    const ticket = ++openId;
    try {
      if (file.size > 2 * 1024 * 1024) throw new Error('Escolhe um ficheiro com menos de 2 MB.');
      const text = (await file.text()).replace(/^\uFEFF/, '');
      if (ticket !== openId) return;
      const extension = file.name.toLowerCase().split('.').at(-1);
      let next;
      if (extension === 'chorddrop' || extension === 'json') {
        next = model.readProject(text);
      } else if (['cho', 'chordpro', 'chopro', 'pro'].includes(extension)) {
        next = model.readChordPro(text);
      } else if (extension === 'txt') {
        next = { ...model.empty(), lines: model.cleanLines(text).map(model.blankLine) };
      } else if (extension === 'html' || extension === 'htm') {
        next = readLegacy(text);
      } else {
        throw new Error('Escolhe um projeto ChordDrop, ChordPro, TXT ou HTML do ChordDrop.');
      }
      clearSelection();
      insertionPoint = { line: 0, column: 0 };
      const feedback = extension === 'html' || extension === 'htm'
        ? 'Cifra antiga aberta. Confirma a posição dos acordes, que foi estimada.'
        : 'Ficheiro aberto.';
      change(next, { feedback });
    } catch (error) {
      if (ticket === openId) message(error.message || 'Não foi possível abrir o ficheiro.', true);
    }
  });

  function fileName(extension) {
    const filename = song.title.trim().replace(/[<>:"/\\|?*\x00-\x1f]/g, '-').slice(0, 100).replace(/[. ]+$/, '');
    const safeName = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(filename) ? 'cifra-' + filename : filename;
    return (safeName || 'cifra') + '.' + extension;
  }

  function download(text, extension, type) {
    const link = document.createElement('a');
    const url = URL.createObjectURL(new Blob([text], { type: type + ';charset=utf-8' }));
    link.href = url;
    link.download = fileName(extension);
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  byId('save-song').addEventListener('click', () => {
    download(model.projectText(song), 'chorddrop', 'application/json');
  });

  exportMenu.addEventListener('click', (event) => {
    const kind = event.target.closest('[data-export]')?.dataset.export;
    if (!kind) return;
    exportMenu.open = false;
    exportMenu.querySelector('summary').focus();
    if (kind === 'print') {
      setPdfMode(true);
    }
    else if (kind === 'chordpro') download(model.writeChordPro(song), 'cho', 'text/plain');
    else download(model.writePlain(song), 'txt', 'text/plain');
  });

  render();
  updateHistory();
})();
