/** Windows where typed or pasted text is waiting for a new citation's comment box to open. */
const waiting = new WeakSet<Document>();

const COMMENT_BOX_SELECTOR = "[data-citation-comment-editor] textarea";
const COMMENT_BOX_TIMEOUT_MS = 2_000;

/** True while highlighted reply text takes typing and pastes, so the composer leaves them alone. */
export function citationTakesTyping(doc: Document): boolean {
  return waiting.has(doc) || doc.querySelector('[data-assistant-cite-action="enabled"]') !== null;
}

export interface CitationTyping {
  /** Text that arrived before the comment box could take it. */
  text: string;
}

/**
 * Holds text for the comment box a new citation opens, then enters it as if typed there, so
 * undo and the discard question treat it like any other unsaved comment.
 */
export function startCitationTyping(doc: Document, text: string, onSettled: () => void) {
  const typing: CitationTyping = { text };
  const view = doc.defaultView!;
  const deadline = view.performance.now() + COMMENT_BOX_TIMEOUT_MS;
  waiting.add(doc);
  const deliver = () => {
    const box = doc.querySelector<HTMLTextAreaElement>(COMMENT_BOX_SELECTOR);
    // The box takes focus as it opens; entering text sooner would let that move the caret.
    if (box && doc.activeElement === box) {
      waiting.delete(doc);
      onSettled();
      doc.execCommand("insertText", false, typing.text);
    } else if (view.performance.now() < deadline) {
      view.requestAnimationFrame(deliver);
    } else {
      waiting.delete(doc);
      onSettled();
    }
  };
  view.requestAnimationFrame(deliver);
  return typing;
}
