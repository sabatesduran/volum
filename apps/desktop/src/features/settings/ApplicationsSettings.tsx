import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { open } from "@tauri-apps/plugin-dialog";
import { Boxes, Check, Plus, Star, Trash2 } from "lucide-react";
import { api, isTauri } from "../../lib/tauri/api";
import { parseSlicerConfig, stringifySlicerConfig } from "../../lib/slicers";
import { SlicerIcon } from "../../components/SlicerIcon";
import { Dialog } from "../../components/Dialog";
import type { SlicerConfig } from "../../types";
import { t } from "../../lib/i18n";
import { useNurb } from "../nurb/NurbProvider";
import { SettingsError, SettingsRow } from "./SettingsRow";

export function ApplicationsSettings() {
  const client = useQueryClient();
  const nurb = useNurb();
  const preferences = useQuery({ queryKey: ["preferences"], queryFn: api.preferences });
  const config = parseSlicerConfig(preferences.data ?? {});
  const customKey = config.customApps.map(app => `${app.id}:${app.path}`).join("|");
  const { data: slicers = [], isLoading, error } = useQuery({
    queryKey: ["slicers", customKey], queryFn: () => api.slicers(config.customApps), enabled: !!preferences.data
  });
  const enabled = slicers.filter(slicer => config.enabledIds.includes(slicer.id));
  const [pickerOpen, setPickerOpen] = useState(false);
  const save = useMutation({
    networkMode: "always",
    mutationFn: async (next: SlicerConfig | "choose") => {
      if (next === "choose") {
        const path = await open({ directory: false, multiple: false, title: t("Choose your slicer application") });
        if (!path || Array.isArray(path)) return;
        const name = path.split(/[\\/]/).pop()?.replace(/\.(app|exe)$/i, "") ?? "Slicer";
        const existing = config.customApps.find(app => app.path === path);
        const app = existing ?? { id: `custom-${crypto.randomUUID()}`, name, path };
        next = {
          customApps: existing ? config.customApps : [...config.customApps, app],
          enabledIds: [...new Set([...config.enabledIds, app.id])],
          defaultId: config.defaultId ?? app.id
        };
      }
      const value = stringifySlicerConfig(next);
      await api.savePreference("slicer_config", value);
      client.setQueryData<Record<string, string>>(["preferences"], current => ({ ...current, slicer_config: value }));
      setPickerOpen(false);
    }
  });
  const disable = (id: string, remove = false) => {
    const enabledIds = config.enabledIds.filter(item => item !== id);
    save.mutate({
      customApps: remove ? config.customApps.filter(app => app.id !== id) : config.customApps,
      enabledIds,
      defaultId: config.defaultId === id ? enabled.find(app => app.id !== id && app.installed)?.id : config.defaultId
    });
  };
  return (
    <section className="settings-section" id="applications">
      <div className="settings-section__header">
        <div><h2>{t("Applications")}</h2><p>{t("Choose which slicers appear in the Open menu.")}</p></div>
        <button className="button button--primary" disabled={!preferences.data || isLoading || save.isPending} onClick={() => { save.reset(); setPickerOpen(true); }}>
          <Plus size={15} />{t("Add slicer")}
        </button>
      </div>
      <SettingsError error={preferences.error ?? error} />
      <div className="slicer-settings-list">
        {enabled.map(app => {
          const isDefault = config.defaultId === app.id;
          return (
            <div className="slicer-settings-row" key={app.id}>
              <SlicerIcon application={app} size={34} />
              <div className="slicer-settings-row__copy"><strong>{app.name}</strong><small>{app.installed ? app.path : t("Not installed")}</small></div>
              <div className="settings-actions">
                <button className="slicer-enable is-enabled" disabled={save.isPending} onClick={() => disable(app.id)} aria-label={t("Disable {name}", { name: app.name })}>
                  <span><Check size={12} /></span>{t("Enabled")}
                </button>
                <button className={`slicer-default ${isDefault ? "is-default" : ""}`} disabled={!app.installed || save.isPending}
                  aria-pressed={isDefault} onClick={() => save.mutate({ ...config, defaultId: app.id })}>
                  <Star size={13} fill={isDefault ? "currentColor" : "none"} />{t(isDefault ? "Default" : "Make default")}
                </button>
                {app.custom && <button className="icon-button" disabled={save.isPending} onClick={() => disable(app.id, true)}
                  aria-label={t("Remove {name}", { name: app.name })}><Trash2 size={15} /></button>}
              </div>
            </div>
          );
        })}
        {!enabled.length && !isLoading && !error && preferences.data &&
          <div className="slicer-settings-empty">{t("No slicers are enabled. Add a slicer to use it from model actions.")}</div>}
      </div>
      {(nurb.sources?.appPath || nurb.sources?.databasePath) && <SettingsRow icon={Boxes} title="Nurb" description={<>
        {nurb.sources.appPath || t("Nurb app not detected")}
        {nurb.sources.databasePath && <span className="settings-path">{t("Nurb library · Read-only")} · {nurb.sources.databasePath}</span>}
        {nurb.sources.syncFolder && <span className="settings-path">{t("Sync folder")} · {nurb.sources.syncFolder}</span>}
        {nurb.failed && <span role="alert">{t("Couldn’t read the Nurb library. Check its location and version.")}</span>}
      </>} />}
      {!pickerOpen && <SettingsError error={save.error} />}
      {pickerOpen && (
        <Dialog title={t("Add slicer")} subtitle={t("Choose a supported slicer or select a custom application.")}
          onClose={() => { if (!save.isPending) { save.reset(); setPickerOpen(false); } }} size="medium">
          <div className="slicer-picker-list">
            {slicers.filter(app => !config.enabledIds.includes(app.id)).map(app => (
              <button key={app.id} className="slicer-picker-row" disabled={!app.installed || save.isPending}
                onClick={() => save.mutate({ ...config, enabledIds: [...config.enabledIds, app.id], defaultId: config.defaultId ?? app.id })}>
                <SlicerIcon application={app} size={36} />
                <span><strong>{app.name}</strong><small>{app.installed ? app.path : t("Not installed")}</small></span>
                <span className="slicer-picker-row__action">{t("Add")}</span>
              </button>
            ))}
            {isTauri() && <button className="slicer-picker-row slicer-picker-row--custom" disabled={save.isPending} onClick={() => save.mutate("choose")}>
              <span className="slicer-picker-row__custom-icon"><Plus size={18} /></span>
              <span><strong>{t("Custom application…")}</strong><small>{t("Choose another slicer from this computer")}</small></span>
              <span className="slicer-picker-row__action">{t("Choose")}</span>
            </button>}
          </div>
          <SettingsError error={save.error} />
        </Dialog>
      )}
    </section>
  );
}
