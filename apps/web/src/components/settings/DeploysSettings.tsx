import { T, useGT } from "gt-react";
import { ArrowDownIcon, ArrowUpIcon, PencilIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { useId, useState } from "react";

import {
  parseDeployPipelines,
  pipelinesForExport,
  type DeployPipeline,
} from "../../deploys/deploys.logic";
import { useDeploysConfigStore } from "../../deploys/deploysConfigStore";
import { clearDeploySiteUrls, refreshDeploys } from "../../deploys/deployStatusStore";
import {
  deployErrorMessage,
  listEnvironments,
  listWorkflows,
  repositoryInfo,
  viewerLogin,
} from "../../deploys/githubActionsApi";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Switch } from "../ui/switch";
import { Textarea } from "../ui/textarea";
import { SettingsPageContainer, SettingsRow, SettingsSection } from "./settingsLayout";

const NEW_TOKEN_URL = "https://github.com/settings/personal-access-tokens/new";

function TokenRow() {
  const gt = useGT();
  const token = useDeploysConfigStore((state) => state.config.token);
  const update = useDeploysConfigStore((state) => state.update);
  const [draft, setDraft] = useState("");
  const [check, setCheck] = useState<string | null>(null);
  const save = async () => {
    const value = draft.trim();
    if (!value) return;
    setCheck(gt`Checking…`);
    try {
      const login = await viewerLogin(value);
      update({ token: value });
      setDraft("");
      setCheck(login ? gt`Saved. Signed in as ${{ login }}.` : gt`Saved.`);
      void refreshDeploys();
    } catch (error) {
      setCheck(gt`GitHub turned down the token: ${{ error: deployErrorMessage(error) }}`);
    }
  };
  return (
    <SettingsRow
      title={gt`GitHub token`}
      description={
        <>
          <T>
            A fine-grained token for the repositories below, with Actions (read and write), Contents
            (read), Deployments (read) and Metadata (read). It's kept on this device only.
          </T>{" "}
          <a href={NEW_TOKEN_URL} target="_blank" rel="noreferrer" className="underline">
            <T>Create a token</T>
          </a>
          {check ? <span className="mt-1 block text-foreground">{check}</span> : null}
        </>
      }
      control={
        <div className="flex items-center gap-1.5">
          <Input
            size="sm"
            type="password"
            autoComplete="off"
            className="w-56"
            placeholder={token ? gt`Token saved` : "github_pat_…"}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") void save();
            }}
            aria-label={gt`GitHub token`}
          />
          <Button size="sm" variant="outline" disabled={!draft.trim()} onClick={() => void save()}>
            <T>Save</T>
          </Button>
          {token ? (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                update({ token: "" });
                setCheck(null);
              }}
            >
              <T>Remove</T>
            </Button>
          ) : null}
        </div>
      }
    />
  );
}

type PipelineDraft = Omit<DeployPipeline, "id" | "enabled">;

const EMPTY_DRAFT: PipelineDraft = {
  name: "",
  repo: "",
  workflow: "",
  branch: "",
  environment: "",
};

function PipelineForm({
  initial,
  onDone,
}: {
  readonly initial: DeployPipeline | null;
  readonly onDone: () => void;
}) {
  const gt = useGT();
  const id = useId();
  const token = useDeploysConfigStore((state) => state.config.token);
  const savePipeline = useDeploysConfigStore((state) => state.savePipeline);
  const [draft, setDraft] = useState<PipelineDraft>(initial ?? EMPTY_DRAFT);
  const [workflows, setWorkflows] = useState<ReadonlyArray<{ name: string; file: string }>>([]);
  const [environments, setEnvironments] = useState<ReadonlyArray<string>>([]);
  const [lookup, setLookup] = useState<string | null>(null);
  const set = (patch: Partial<PipelineDraft>) => setDraft((current) => ({ ...current, ...patch }));
  const lookUpRepo = async () => {
    const repo = draft.repo.trim();
    if (!token || !/^[\w.-]+\/[\w.-]+$/.test(repo)) return;
    setLookup(gt`Looking up ${{ repo }}…`);
    try {
      const [info, found, envs] = await Promise.all([
        repositoryInfo(token, repo),
        listWorkflows(token, repo),
        listEnvironments(token, repo).catch(() => []),
      ]);
      setWorkflows(found);
      setEnvironments(envs);
      setDraft((current) => ({ ...current, branch: current.branch || info.default_branch }));
      setLookup(null);
    } catch (error) {
      setLookup(deployErrorMessage(error));
    }
  };
  const valid = /^[\w.-]+\/[\w.-]+$/.test(draft.repo.trim()) && draft.workflow.trim() !== "";
  const submit = () => {
    if (!valid) return;
    const workflow = draft.workflow.trim();
    savePipeline({
      id: initial?.id ?? `${draft.repo.trim()}:${workflow}:${Date.now().toString(36)}`,
      enabled: initial?.enabled ?? true,
      name: draft.name.trim() || workflow.replace(/^ci-/, "").replace(/\.ya?ml$/, ""),
      repo: draft.repo.trim(),
      workflow,
      branch: draft.branch.trim() || "main",
      environment: draft.environment.trim(),
    });
    clearDeploySiteUrls();
    void refreshDeploys();
    onDone();
  };
  const field = (
    key: keyof PipelineDraft,
    label: string,
    placeholder: string,
    list?: string,
    onBlur?: () => void,
  ) => (
    <label className="grid grid-cols-[7rem_minmax(0,1fr)] items-center gap-3 text-xs">
      <span className="text-muted-foreground">{label}</span>
      <Input
        size="sm"
        nativeInput
        value={draft[key]}
        placeholder={placeholder}
        list={list}
        onChange={(event) => set({ [key]: event.target.value })}
        onBlur={onBlur}
      />
    </label>
  );
  return (
    <div className="space-y-2 border-t px-4 py-3">
      {field("repo", gt`Repository`, "owner/name", undefined, () => void lookUpRepo())}
      {lookup ? <p className="ps-31 text-xs text-muted-foreground">{lookup}</p> : null}
      {field("workflow", gt`Workflow file`, "ci-web.yml", `${id}-workflows`)}
      <datalist id={`${id}-workflows`}>
        {workflows.map((workflow) => (
          <option key={workflow.file} value={workflow.file}>
            {workflow.name}
          </option>
        ))}
      </datalist>
      {field("branch", gt`Branch`, "main")}
      {field("name", gt`Name`, gt`From the workflow file`)}
      {field("environment", gt`Environment`, gt`Optional, for the site link`, `${id}-environments`)}
      <datalist id={`${id}-environments`}>
        {environments.map((environment) => (
          <option key={environment} value={environment} />
        ))}
      </datalist>
      <div className="flex justify-end gap-1.5 pt-1">
        <Button size="sm" variant="ghost" onClick={onDone}>
          <T>Cancel</T>
        </Button>
        <Button size="sm" disabled={!valid} onClick={submit}>
          {initial ? <T>Save pipeline</T> : <T>Add pipeline</T>}
        </Button>
      </div>
    </div>
  );
}

function PipelinesSection() {
  const gt = useGT();
  const pipelines = useDeploysConfigStore((state) => state.config.pipelines);
  const savePipeline = useDeploysConfigStore((state) => state.savePipeline);
  const removePipeline = useDeploysConfigStore((state) => state.removePipeline);
  const movePipeline = useDeploysConfigStore((state) => state.movePipeline);
  const [editing, setEditing] = useState<string | "new" | null>(null);
  return (
    <SettingsSection
      id="deploy-pipelines"
      title={gt`Pipelines`}
      description={gt`Each one is a GitHub Actions workflow whose runs on a branch deploy an app.`}
    >
      {pipelines.map((pipeline, index) =>
        editing === pipeline.id ? (
          <PipelineForm key={pipeline.id} initial={pipeline} onDone={() => setEditing(null)} />
        ) : (
          <SettingsRow
            key={pipeline.id}
            title={pipeline.name}
            description={`${pipeline.repo} · ${pipeline.workflow} · ${pipeline.branch}${pipeline.environment ? ` · ${pipeline.environment}` : ""}`}
            control={
              <div className="flex items-center gap-0.5">
                <Button
                  size="icon-xs"
                  variant="ghost"
                  aria-label={gt`Move ${{ name: pipeline.name }} up`}
                  disabled={index === 0}
                  onClick={() => movePipeline(pipeline.id, -1)}
                >
                  <ArrowUpIcon />
                </Button>
                <Button
                  size="icon-xs"
                  variant="ghost"
                  aria-label={gt`Move ${{ name: pipeline.name }} down`}
                  disabled={index === pipelines.length - 1}
                  onClick={() => movePipeline(pipeline.id, 1)}
                >
                  <ArrowDownIcon />
                </Button>
                <Button
                  size="icon-xs"
                  variant="ghost"
                  aria-label={gt`Edit ${{ name: pipeline.name }}`}
                  onClick={() => setEditing(pipeline.id)}
                >
                  <PencilIcon />
                </Button>
                <Button
                  size="icon-xs"
                  variant="ghost"
                  aria-label={gt`Remove ${{ name: pipeline.name }}`}
                  onClick={() => removePipeline(pipeline.id)}
                >
                  <Trash2Icon />
                </Button>
                <span className="ms-2 inline-flex">
                  <Switch
                    checked={pipeline.enabled}
                    aria-label={gt`Show ${{ name: pipeline.name }}`}
                    onCheckedChange={(checked) => {
                      savePipeline({ ...pipeline, enabled: Boolean(checked) });
                      void refreshDeploys();
                    }}
                  />
                </span>
              </div>
            }
          />
        ),
      )}
      {editing === "new" ? (
        <PipelineForm initial={null} onDone={() => setEditing(null)} />
      ) : (
        <div className="px-3 py-2">
          <Button size="sm" variant="ghost" onClick={() => setEditing("new")}>
            <PlusIcon />
            <T>Add pipeline</T>
          </Button>
        </div>
      )}
    </SettingsSection>
  );
}

function NoticesSection() {
  const gt = useGT();
  const config = useDeploysConfigStore((state) => state.config);
  const update = useDeploysConfigStore((state) => state.update);
  const row = (
    key: "notifyFailure" | "notifyLive" | "showInRail",
    title: string,
    description: string,
  ) => (
    <SettingsRow
      title={title}
      description={description}
      control={
        <Switch
          checked={config[key]}
          aria-label={title}
          onCheckedChange={(checked) => update({ [key]: Boolean(checked) })}
        />
      }
    />
  );
  return (
    <SettingsSection id="deploy-notices" title={gt`Notices`}>
      {row(
        "notifyFailure",
        gt`When a deploy fails`,
        gt`A notice that stays until you close it, with a button to fix it in a new session.`,
      )}
      {row("notifyLive", gt`When a deploy goes live`, gt`A short notice when a run passes.`)}
      {row(
        "showInRail",
        gt`Show in the rail`,
        gt`The rocket icon on the left, with a dot while a deploy runs or after one fails.`,
      )}
    </SettingsSection>
  );
}

function ConfigFileSection() {
  const gt = useGT();
  const pipelines = useDeploysConfigStore((state) => state.config.pipelines);
  const update = useDeploysConfigStore((state) => state.update);
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const shown = text ?? pipelinesForExport(pipelines);
  const apply = () => {
    const parsed = parseDeployPipelines(shown);
    if (!parsed) {
      setError(gt`Each pipeline needs "repo" as owner/name and a "workflow" file name.`);
      return;
    }
    update({ pipelines: parsed });
    setText(null);
    setError(null);
    clearDeploySiteUrls();
    void refreshDeploys();
  };
  return (
    <SettingsSection
      id="deploy-config-file"
      title={gt`As JSON`}
      description={gt`The pipelines above as JSON, to edit in bulk or copy to another machine. The token isn't included.`}
    >
      <div className="space-y-2 p-3">
        <Textarea
          value={shown}
          onChange={(event) => setText(event.target.value)}
          className="min-h-40"
          spellCheck={false}
          aria-label={gt`Pipelines as JSON`}
        />
        {error ? <p className="text-xs text-destructive">{error}</p> : null}
        <div className="flex justify-end gap-1.5">
          <Button
            size="sm"
            variant="ghost"
            disabled={text === null}
            onClick={() => {
              setText(null);
              setError(null);
            }}
          >
            <T>Discard</T>
          </Button>
          <Button size="sm" variant="outline" disabled={text === null} onClick={apply}>
            <T>Apply</T>
          </Button>
        </div>
      </div>
    </SettingsSection>
  );
}

export function DeploysSettingsPanel() {
  const gt = useGT();
  return (
    <SettingsPageContainer>
      <SettingsSection id="deploy-access" title={gt`GitHub`}>
        <TokenRow />
      </SettingsSection>
      <PipelinesSection />
      <NoticesSection />
      <ConfigFileSection />
    </SettingsPageContainer>
  );
}
