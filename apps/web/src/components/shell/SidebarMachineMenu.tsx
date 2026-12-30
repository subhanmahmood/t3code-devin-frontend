import { resolveEnvironmentMachineKind } from "@t3tools/contracts/server";
import { useNavigate } from "@tanstack/react-router";
import { T, useGT } from "gt-react";
import { ChevronsUpDownIcon, PlusIcon } from "lucide-react";

import { cn } from "../../lib/utils";
import { useEnvironments, usePrimaryEnvironmentId } from "../../state/environments";
import { EnvironmentMachineIcon } from "../EnvironmentMachineIcon";
import {
  Menu,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuItemDetail,
  MenuItemLabel,
  MenuPopup,
  MenuSeparator,
  MenuTrigger,
} from "../ui/menu";

/** The sidebar footer's machine list: which machines are connected, and the way to manage them. */
export function SidebarMachineMenu() {
  const gt = useGT();
  const navigate = useNavigate();
  const { environments } = useEnvironments();
  const primaryEnvironmentId = usePrimaryEnvironmentId();
  const shown =
    environments.find((environment) => environment.environmentId === primaryEnvironmentId) ??
    environments[0];
  if (!shown) return null;
  const connected = environments.filter(
    (environment) => environment.connection.phase === "connected",
  ).length;
  const openConnections = () => void navigate({ to: "/settings/connections" });

  return (
    <Menu>
      <MenuTrigger
        render={
          <button
            type="button"
            aria-label={gt`Machines`}
            className="flex h-9 min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-lg px-1.5 text-left text-sm outline-none [-webkit-app-region:no-drag] hover:bg-sidebar-row-hover focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring data-popup-open:bg-sidebar-row-hover"
          />
        }
      >
        <span className="relative flex size-6 shrink-0 items-center justify-center rounded-md bg-sidebar-row-active">
          <EnvironmentMachineIcon
            aria-hidden
            kind={resolveEnvironmentMachineKind(shown.serverConfig)}
            className="size-3.5 text-icon-muted"
          />
          <span
            aria-hidden
            className={cn(
              "absolute -right-0.5 -bottom-0.5 size-2 rounded-full ring-2 ring-sidebar",
              shown.connection.phase === "connected" ? "bg-success" : "bg-warning",
            )}
          />
        </span>
        <span className="min-w-0 flex-1 truncate font-medium">{shown.label}</span>
        {environments.length > 1 ? (
          <span className="shrink-0 text-secondary-label text-xs tabular-nums">
            {connected}/{environments.length}
          </span>
        ) : null}
        <ChevronsUpDownIcon aria-hidden className="size-3.5 shrink-0 text-icon-muted" />
      </MenuTrigger>
      <MenuPopup side="top" align="start" className="min-w-56">
        <MenuGroup>
          <MenuGroupLabel>
            <T>Machines</T>
          </MenuGroupLabel>
          {environments.map((environment) => (
            <MenuItem key={environment.environmentId} onClick={openConnections}>
              <EnvironmentMachineIcon
                aria-hidden
                kind={resolveEnvironmentMachineKind(environment.serverConfig)}
              />
              <MenuItemLabel>{environment.label}</MenuItemLabel>
              <MenuItemDetail>
                {environment.connection.phase === "connected"
                  ? gt({ context: "machine connection state" })`Connected`
                  : gt`Not connected`}
              </MenuItemDetail>
            </MenuItem>
          ))}
        </MenuGroup>
        <MenuSeparator />
        <MenuItem onClick={openConnections}>
          <PlusIcon aria-hidden />
          <MenuItemLabel>{gt`Add or manage machines`}</MenuItemLabel>
        </MenuItem>
      </MenuPopup>
    </Menu>
  );
}
