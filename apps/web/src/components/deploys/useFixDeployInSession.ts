import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import { useGT } from "gt-react";

import {
  fixDeployPrompt,
  type DeployFailure,
  type DeployPipeline,
  type GitHubRun,
} from "../../deploys/deploys.logic";
import { useNewThreadHandler } from "../../hooks/useHandleNewThread";
import { readProjects } from "../../state/entities";
import { readPrimaryEnvironmentId } from "../../state/environments";
import { toastManager } from "../ui/toast";

/** A project whose repository is `owner/name`, preferring the primary environment's. */
function projectForRepo(repo: string) {
  const wanted = repo.toLowerCase();
  const primary = readPrimaryEnvironmentId();
  const matches = readProjects().filter((project) => {
    const identity = project.repositoryIdentity;
    if (!identity?.owner || !identity.name || project.archivedAt || project.isScratch) return false;
    return `${identity.owner}/${identity.name}`.toLowerCase() === wanted;
  });
  return matches.find((project) => project.environmentId === primary) ?? matches[0] ?? null;
}

/** Opens a new session in the repository's project with the failure in the composer. */
export function useFixDeployInSession() {
  const gt = useGT();
  const newThread = useNewThreadHandler();
  return async (
    pipeline: DeployPipeline,
    run: GitHubRun,
    failure: DeployFailure | null,
  ): Promise<boolean> => {
    const project = projectForRepo(pipeline.repo);
    if (!project) {
      toastManager.add({
        type: "error",
        title: gt`No project for ${{ repo: pipeline.repo }}`,
        description: gt`Add the repository as a project, then try again.`,
      });
      return false;
    }
    const opened = await newThread(scopeProjectRef(project.environmentId, project.id), {
      prompt: fixDeployPrompt(pipeline, run, failure),
    }).catch(() => null);
    if (!opened) {
      toastManager.add({ type: "error", title: gt`Could not open a session` });
      return false;
    }
    return true;
  };
}
