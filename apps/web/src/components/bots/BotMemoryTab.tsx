import { T, useGT } from "gt-react";
import { useEffect, useState } from "react";

import { listBotFiles, readBotFile, writeBotFile, type BotFolder } from "../../bots/botFilesApi";
import { memoryFirstLine, removeFromMemoryIndex, type BotView } from "../../bots/bots.logic";
import { requestConfirmDialog } from "../../confirmDialog";
import { useEnvironmentConnectedWithConfig, useEnvironmentLabel } from "../../state/environments";
import { Button } from "../ui/button";
import { Spinner } from "../ui/spinner";
import { Textarea } from "../ui/textarea";
import { toastManager } from "../ui/toast";

const INSTRUCTIONS_FILE = "CLAUDE.md";
const MEMORY_FOLDER = "memory";
const MEMORY_INDEX = "memory/MEMORY.md";

interface BotFile {
  readonly path: string;
  readonly contents: string;
}

interface MemoryState {
  readonly instructions: string | null;
  readonly files: ReadonlyArray<BotFile>;
}

async function loadMemory(bot: BotFolder): Promise<MemoryState> {
  const [instructions, paths] = await Promise.all([
    readBotFile(bot, INSTRUCTIONS_FILE),
    listBotFiles(bot, MEMORY_FOLDER),
  ]);
  const files = await Promise.all(
    paths
      .map((path) => (path.startsWith(`${MEMORY_FOLDER}/`) ? path : `${MEMORY_FOLDER}/${path}`))
      .filter((path) => path.endsWith(".md"))
      .map(async (path) => ({ path, contents: (await readBotFile(bot, path)) ?? "" })),
  );
  return {
    instructions,
    // There is no way to delete a file from here, so a deleted memory is left as an empty file.
    files: files.filter((file) => file.path === MEMORY_INDEX || file.contents.trim().length > 0),
  };
}

function FileEditor({
  initial,
  onSave,
  onCancel,
}: {
  readonly initial: string;
  readonly onSave: (contents: string) => Promise<void>;
  readonly onCancel: () => void;
}) {
  const gt = useGT();
  const [text, setText] = useState(initial);
  const [saving, setSaving] = useState(false);
  return (
    <div className="flex min-w-0 flex-col gap-2 border-t p-3">
      <Textarea
        aria-label={gt`File contents`}
        rows={18}
        value={text}
        disabled={saving}
        onChange={(event) => setText(event.target.value)}
      />
      <div className="flex items-center justify-end gap-2">
        <Button type="button" size="sm" variant="outline" disabled={saving} onClick={onCancel}>
          <T>Cancel</T>
        </Button>
        <Button
          type="button"
          size="sm"
          disabled={saving || text === initial}
          onClick={() => {
            setSaving(true);
            void onSave(text).finally(() => setSaving(false));
          }}
        >
          <T>Save</T>
        </Button>
      </div>
    </div>
  );
}

function FileRow({
  path,
  detail,
  contents,
  open,
  onToggle,
  onSave,
  onDelete,
}: {
  readonly path: string;
  readonly detail: string;
  readonly contents: string;
  readonly open: boolean;
  readonly onToggle: () => void;
  readonly onSave: (contents: string) => Promise<void>;
  readonly onDelete?: (() => void) | undefined;
}) {
  return (
    <li className="flex min-w-0 flex-col">
      <div className="flex min-w-0 items-center gap-2 px-3 py-2.5">
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate font-mono text-sm">{path}</span>
          <span className="truncate text-muted-foreground text-xs">{detail}</span>
        </span>
        {onDelete ? (
          <Button type="button" size="sm" variant="ghost-destructive" onClick={onDelete}>
            <T>Delete</T>
          </Button>
        ) : null}
        <Button type="button" size="sm" variant="outline" onClick={onToggle}>
          {open ? <T>Close</T> : <T context="verb, edit a file">Edit</T>}
        </Button>
      </div>
      {open ? <FileEditor initial={contents} onSave={onSave} onCancel={onToggle} /> : null}
    </li>
  );
}

/** The bot's instructions and the memory files it has written. */
export function BotMemoryTab({ view }: { readonly view: BotView }) {
  const gt = useGT();
  const { bot } = view;
  const { environmentId, workspaceRoot } = bot;
  const connected = useEnvironmentConnectedWithConfig(bot.environmentId);
  const machine = useEnvironmentLabel(bot.environmentId);
  const [state, setState] = useState<MemoryState | null>(null);
  const [openPath, setOpenPath] = useState<string | null>(null);
  const reload = () => void loadMemory({ environmentId, workspaceRoot }).then(setState);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reads the bot's files over RPC when the bot or its connection changes
  useEffect(() => {
    if (!connected) return;
    let current = true;
    void loadMemory({ environmentId, workspaceRoot }).then((loaded) => {
      if (current) setState(loaded);
    });
    return () => {
      current = false;
    };
  }, [environmentId, workspaceRoot, connected]);

  const save = (path: string) => async (contents: string) => {
    try {
      await writeBotFile(bot, path, contents);
      setOpenPath(null);
      reload();
    } catch (cause) {
      toastManager.add({
        type: "error",
        title: gt`Could not save ${{ path }}`,
        description: cause instanceof Error ? cause.message : String(cause),
      });
    }
  };
  const remove = async (file: BotFile) => {
    const confirmed = await requestConfirmDialog(gt`Delete the memory “${{ path: file.path }}”?`, {
      variant: "destructive",
    });
    if (!confirmed) return;
    try {
      await writeBotFile(bot, file.path, "");
      const index = await readBotFile(bot, MEMORY_INDEX);
      const fileName = file.path.slice(MEMORY_FOLDER.length + 1);
      if (index !== null && index.includes(`](${fileName})`)) {
        await writeBotFile(bot, MEMORY_INDEX, removeFromMemoryIndex(index, fileName));
      }
      reload();
    } catch (cause) {
      toastManager.add({
        type: "error",
        title: gt`Could not delete ${{ path: file.path }}`,
        description: cause instanceof Error ? cause.message : String(cause),
      });
    }
  };

  if (!connected) {
    return (
      <p className="py-10 text-center text-muted-foreground text-sm">
        <T>The bot's machine is not connected, so its files cannot be read.</T>
      </p>
    );
  }
  if (state === null) {
    return (
      <div className="flex justify-center py-10">
        <Spinner className="size-4" />
      </div>
    );
  }
  const index = state.files.find((file) => file.path === MEMORY_INDEX);
  const memories = state.files.filter((file) => file.path !== MEMORY_INDEX);
  const toggle = (path: string) => () => setOpenPath(openPath === path ? null : path);

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <section className="flex min-w-0 flex-col gap-1.5">
        <h2 className="font-semibold text-sm">
          <T>Instructions</T>
        </h2>
        <ul className="rounded-xl border">
          <FileRow
            path={INSTRUCTIONS_FILE}
            detail={gt`Loaded at the start of every session in the bot's folder`}
            contents={state.instructions ?? ""}
            open={openPath === INSTRUCTIONS_FILE}
            onToggle={toggle(INSTRUCTIONS_FILE)}
            onSave={save(INSTRUCTIONS_FILE)}
          />
        </ul>
      </section>
      <section className="flex min-w-0 flex-col gap-1.5">
        <h2 className="font-semibold text-sm">
          <T>Memory</T>
        </h2>
        {index === undefined && memories.length === 0 ? (
          <p className="py-6 text-center text-muted-foreground text-sm">
            <T>The bot has not saved any memories yet.</T>
          </p>
        ) : (
          <ul className="divide-y rounded-xl border">
            {index ? (
              <FileRow
                path={index.path}
                detail={gt`The index the bot reads first`}
                contents={index.contents}
                open={openPath === index.path}
                onToggle={toggle(index.path)}
                onSave={save(index.path)}
              />
            ) : null}
            {memories.map((file) => (
              <FileRow
                key={file.path}
                path={file.path}
                detail={memoryFirstLine(file.contents)}
                contents={file.contents}
                open={openPath === file.path}
                onToggle={toggle(file.path)}
                onSave={save(file.path)}
                onDelete={() => void remove(file)}
              />
            ))}
          </ul>
        )}
      </section>
      <p className="text-muted-foreground text-xs">
        {bot.mirrors.length > 0 ? (
          gt`Edits are saved on ${{ machine: machine ?? "" }}. The bot's other machines get them through the folder's git sync.`
        ) : (
          <T>Edits are saved in the bot's folder and apply from its next session.</T>
        )}
      </p>
    </div>
  );
}
