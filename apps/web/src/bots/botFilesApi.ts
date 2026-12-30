import {
  executeAtomQuery,
  runAtomCommand,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";

import { appAtomRegistry } from "../rpc/atomRegistry";
import { projectEnvironment } from "../state/projects";

export interface BotFolder {
  readonly environmentId: EnvironmentId;
  readonly workspaceRoot: string;
}

export type BotFileRead =
  | { readonly status: "found"; readonly contents: string }
  | { readonly status: "missing" }
  /** The machine did not answer, or refused the read. */
  | { readonly status: "failed" };

/** Reads a file and says whether it is absent or the read itself failed. */
export async function readBotFileResult(
  folder: BotFolder,
  relativePath: string,
): Promise<BotFileRead> {
  const result = await executeAtomQuery(
    appAtomRegistry,
    projectEnvironment.readFile({
      environmentId: folder.environmentId,
      input: { cwd: folder.workspaceRoot, relativePath, allowMissing: true },
    }),
    { label: "Read bot file", reportFailure: false, refresh: true },
  );
  if (result._tag === "Failure") return { status: "failed" };
  if (result.value.exists === false) return { status: "missing" };
  return { status: "found", contents: result.value.contents };
}

/** A file's text, or null when it does not exist or could not be read. */
export async function readBotFile(folder: BotFolder, relativePath: string): Promise<string | null> {
  const read = await readBotFileResult(folder, relativePath);
  return read.status === "found" ? read.contents : null;
}

/** Writes a file inside the bot's folder, creating parent folders. Throws with the server's reason. */
export async function writeBotFile(
  folder: BotFolder,
  relativePath: string,
  contents: string,
): Promise<void> {
  const result = await runAtomCommand(
    appAtomRegistry,
    projectEnvironment.writeFile,
    {
      environmentId: folder.environmentId,
      input: { cwd: folder.workspaceRoot, relativePath, contents },
    },
    { label: "Write bot file", reportFailure: false },
  );
  if (result._tag === "Failure") {
    const error = squashAtomCommandFailure(result);
    throw error instanceof Error ? error : new Error(String(error), { cause: error });
  }
}

/** File paths directly inside a folder of the bot's home. A missing folder lists nothing. */
export async function listBotFiles(
  folder: BotFolder,
  directoryPath: string,
): Promise<ReadonlyArray<string>> {
  const result = await executeAtomQuery(
    appAtomRegistry,
    projectEnvironment.listEntries({
      environmentId: folder.environmentId,
      input: { cwd: folder.workspaceRoot, directoryPath },
    }),
    { label: "List bot files", reportFailure: false, refresh: true },
  );
  if (result._tag === "Failure") return [];
  return result.value.entries
    .filter((entry) => entry.kind === "file")
    .map((entry) => entry.path)
    .toSorted();
}
