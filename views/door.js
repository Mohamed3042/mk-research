/* For the app's shell, not for the page: the door through which what he marks leaves the closed frame. The page works without
   it; then his marks are forgotten when it closes, and the page says so once. What the shell has to do stands in DOOR.md, in ten lines.
   One call for every frame, when it is made and before the page is put into it:

     const door = mkrDoor(document.querySelector('iframe'), localStorage);

   What page and app say to each other (postMessage, plain objects):
     page -> app  {mkr: 'read'}                       once, when the page opens
     app -> page  {mkrKept: {docs: {path: document}, night}} everything kept so far, {} when there is nothing. This answer opens the door
     page -> app  {mkr: 'keep', n, path, doc}         the whole document again at every change; doc null takes it away
     app -> page  {mkrDone: {n, ok}}                  ok true only when it is really kept; the page waits five seconds for it
   Paths are asks/, flags/, mine/ and visits/ with one name behind them, documents as in the contract, and page/memo, which holds
   language and sound and is no business of the night. The page checks every document it gets back against the contract.

   night is true only when somebody carries door.dump() to the night. Otherwise the page keeps everything and promises nothing:
   a wrong number and a question go to the page in Claude, as without a door.

   The door also gives the frame the keyboard when the page reports: a closed frame may not take it, and without it the keys on
   the PC are dead until the first click. When its frame has left the page, the door stops listening by itself.

   door.dump() gives everything he left as the text of a dump, for the night to read. Where a document comes from the night and from
   the app, his own stands, unless the night's has a later `at` or answers a question that still waits. Nothing is ever thrown away
   here: after about 4 MB every keep is refused and the page says so. That is years of marks; whoever wants to clear it, clears it
   after the night has read the dump. */
export function mkrDoor(frame, store, night) {
  'use strict';
  const KEY = 'mkr-kept', PATH = /^((asks|flags|mine|visits)\/[a-z0-9-]{1,64}|page\/memo)$/, MOST = 4e6;
  const plain = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
  /** Throws when what is stored cannot be read: then nothing is written over it either. */
  const all = () => { const o = JSON.parse(store.getItem(KEY) || '{}'); if (!plain(o)) throw new Error('not a list of documents'); return o; };
  const say = (o) => frame.contentWindow.postMessage(o, '*');
  window.addEventListener('message', function on(e) {
    if (!frame.isConnected) { window.removeEventListener('message', on); return; }
    const m = e.data;
    if (e.source !== frame.contentWindow || !plain(m)) return;
    if (m.mkr === 'read') { if (document.activeElement === document.body) frame.focus(); try { say({ mkrKept: { docs: all(), night: night === true } }); } catch (x) { /* no answer: the page works without a door */ } }
    if (m.mkr === 'keep') {
      let ok = false;
      try {
        if (typeof m.path === 'string' && PATH.test(m.path) && (m.doc === null || plain(m.doc))) {
          const o = all();
          if (m.doc === null) delete o[m.path]; else o[m.path] = m.doc;
          const text = JSON.stringify(o);
          if (text.length < MOST) { store.setItem(KEY, text); ok = true; }
        }
      } catch (x) { ok = false; }
      say({ mkrDone: { n: m.n, ok } });
    }
  });
  return { dump: () => { const o = all(); delete o['page/memo']; return JSON.stringify({ format: 'mkr-dump-1', generatedAt: new Date().toISOString(), docs: o }); } };
}
