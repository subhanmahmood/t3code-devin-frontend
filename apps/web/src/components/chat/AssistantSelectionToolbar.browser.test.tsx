import type { AssistantCitation } from "@t3tools/contracts/assistantCitations";
import { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { useEffect, useRef, useState } from "react";
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { render } from "../../../test/render";
import { AssistantSelectionToolbar } from "./AssistantSelectionToolbar";
import { usePasteToFocusComposer } from "./usePasteToFocusComposer";

const threadRef = {
  environmentId: EnvironmentId.make("environment"),
  threadId: ThreadId.make("thread"),
};

/** Opens a comment box a little after the citation, as the composer does. */
function Harness({
  onCited,
  pasteTextAtEnd,
}: {
  onCited: (citation: AssistantCitation) => boolean;
  pasteTextAtEnd: () => boolean;
}) {
  const [viewport, setViewport] = useState<HTMLElement | null>(null);
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLTextAreaElement>(null);
  const composerRef = useRef({ isModelPickerOpen: () => false, pasteTextAtEnd } as never);
  usePasteToFocusComposer(threadRef.threadId, composerRef);
  useEffect(() => {
    if (open) boxRef.current?.focus();
  }, [open]);
  return (
    <div ref={setViewport} className="h-96 p-20">
      <p data-assistant-citation-source="message">quoted reply</p>
      <AssistantSelectionToolbar
        viewport={viewport}
        isWorking={false}
        threadRef={threadRef}
        onCite={(citation) => {
          if (!onCited(citation)) return false;
          setTimeout(() => setOpen(true), 100);
          return true;
        }}
      />
      {open ? (
        <div data-citation-comment-editor="true">
          <textarea aria-label="Comment" ref={boxRef} />
        </div>
      ) : null}
    </div>
  );
}

function paste(text: string) {
  const clipboardData = new DataTransfer();
  clipboardData.setData("text/plain", text);
  document.body.dispatchEvent(
    new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }),
  );
}

const citeButton = () => page.getByRole("button", { name: "Cite selection in composer" });

async function highlight() {
  await userEvent.tripleClick(page.getByText("quoted reply"));
  await expect.element(citeButton()).toBeVisible();
}

it("cites a highlighted reply with the text typed over it", async () => {
  const onCited = vi.fn(() => true);
  await using _screen = await render(<Harness onCited={onCited} pasteTextAtEnd={vi.fn()} />);
  await highlight();
  await userEvent.keyboard("why?");
  await expect.element(page.getByRole("textbox", { name: "Comment" })).toHaveValue("why?");
  expect(onCited).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ text: "quoted reply" }),
  );
});

it("puts a paste in the citation only while a reply is highlighted", async () => {
  const onCited = vi.fn(() => true);
  const pasteTextAtEnd = vi.fn(() => true);
  await using _screen = await render(<Harness onCited={onCited} pasteTextAtEnd={pasteTextAtEnd} />);
  paste("to the composer");
  expect(pasteTextAtEnd).toHaveBeenCalledOnce();
  expect(onCited).not.toHaveBeenCalled();
  await highlight();
  paste("one\ntwo");
  await expect.element(page.getByRole("textbox", { name: "Comment" })).toHaveValue("one\ntwo");
  expect(pasteTextAtEnd).toHaveBeenCalledOnce();
});

it("lets typing go when the composer cannot take a citation", async () => {
  await using _screen = await render(<Harness onCited={() => false} pasteTextAtEnd={vi.fn()} />);
  await highlight();
  await userEvent.keyboard("a");
  await expect.element(citeButton()).not.toBeInTheDocument();
});
