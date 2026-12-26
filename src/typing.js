// The text field is a real <textarea>, so physical typing, selection, IME and undo stay native.
// Clicked keys edit the same field through the same undo stack.

export class TypingArea {
  constructor(el, onChange) {
    this.el = el; this.onChange = onChange; this.burst = null; this.wpm = 0; this.best = 0;
    this.onInput = (e) => {
      const typed = e.inputType?.startsWith('insert') && !/Paste|Drop|Yank/.test(e.inputType) ? Math.max(1, e.data?.length ?? 1) : 0;
      this.track(typed); this.onChange();
    };
    el.addEventListener('input', this.onInput);
  }
  focus() { if (document.activeElement !== this.el) this.el.focus({ preventScroll: true }); }

  track(n) {
    const now = performance.now();
    if (n) {
      if (!this.burst || now - this.burst.last > 3000) this.burst = { t0: now, last: now, n: 0 };
      this.burst.n += n; this.burst.last = now;
    }
  }
  /** Words per minute for the current burst (5 characters = 1 word). */
  speed(now = performance.now()) {
    const b = this.burst; if (!b) return { wpm: 0, live: false };
    const live = now - b.last < 3000, span = Math.max(1.2, ((live ? Math.max(b.last, Math.min(now, b.last + 600)) : b.last) - b.t0) / 1000);
    if (live && b.n > 2) this.wpm = Math.round(b.n / 5 / (span / 60));
    return { wpm: this.wpm, live };
  }

  edit(cmd, arg) { // execCommand keeps the browser undo stack intact; fall back when unavailable
    this.focus();
    const before = this.el.value, ok = document.execCommand?.(cmd, false, arg);
    return ok && (this.el.value !== before || cmd === 'undo' || cmd === 'redo');
  }
  insert(text) {
    if (this.edit('insertText', text)) return;
    const { selectionStart: a, selectionEnd: b } = this.el; this.el.setRangeText(text, a, b, 'end'); this.fire('insertText', text);
  }
  backspace(word = false) {
    const el = this.el; let { selectionStart: a, selectionEnd: b } = el;
    if (a === b) { if (!a) return; a = word ? el.value.slice(0, a).search(/\S+\s*$/) : a - (/[\uDC00-\uDFFF]/.test(el.value[a - 1]) ? 2 : 1); if (a < 0) a = 0; el.setSelectionRange(a, b); }
    if (this.edit('delete')) return;
    el.setRangeText('', a, b, 'end'); this.fire('deleteContentBackward');
  }
  fire(inputType, data = null) { this.el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType, data })); }

  move(dir, extend = false) {
    this.focus();
    const el = this.el, v = el.value, back = el.selectionDirection === 'backward';
    const head = back ? el.selectionStart : el.selectionEnd, anchor = back ? el.selectionEnd : el.selectionStart; let p = head;
    if (!extend && anchor !== head && (dir === 'Left' || dir === 'Right')) p = dir === 'Left' ? el.selectionStart : el.selectionEnd;
    else if (dir === 'Left') p = Math.max(0, p - 1);
    else if (dir === 'Right') p = Math.min(v.length, p + 1);
    else {
      const ls = v.lastIndexOf('\n', p - 1) + 1, col = p - ls;
      if (dir === 'Up') p = ls === 0 ? 0 : Math.min(v.lastIndexOf('\n', ls - 2) + 1 + col, ls - 1);
      else { const le = v.indexOf('\n', p); if (le < 0) p = v.length; else { const ne = v.indexOf('\n', le + 1); p = Math.min(le + 1 + col, ne < 0 ? v.length : ne); } }
    }
    if (extend) el.setSelectionRange(Math.min(anchor, p), Math.max(anchor, p), p < anchor ? 'backward' : 'forward'); else el.setSelectionRange(p, p);
  }
  selectAll() { this.focus(); this.el.select(); }
  get selection() { return this.el.value.slice(this.el.selectionStart, this.el.selectionEnd); }
  clear() { if (this.el.value) { this.selectAll(); if (!this.edit('delete')) { this.el.value = ''; this.fire('deleteContent'); } } this.burst = null; this.wpm = 0; this.focus(); this.onChange(); }
  async copy(text = this.el.value) {
    try { await navigator.clipboard.writeText(text); return true; } catch {
      const { selectionStart: a, selectionEnd: b } = this.el; this.focus(); if (a === b) this.el.select();
      const ok = document.execCommand?.('copy'); this.el.setSelectionRange(a, b); return !!ok;
    }
  }
  counts() { const v = this.el.value; return { chars: [...v].length, words: (v.match(/\S+/g) ?? []).length }; }
  dispose() { this.el.removeEventListener('input', this.onInput); }
}
