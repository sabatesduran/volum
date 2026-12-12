import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Monitor, Moon, Sun } from "lucide-react";
import { useAppStore } from "../../app/store";
import { api } from "../../lib/tauri/api";
import { AboutSettings } from "../../components/AboutSettings";
import type { BackendConnectionStatus, LanguagePreference, LibraryRoot } from "../../types";
import { t } from "../../lib/i18n";
import { UpdateSettings } from "../updates/UpdateSettings";
import { BackupSettings } from "../backups/BackupSettings";
import { CompanionSettings } from "./CompanionSettings";
import { RemoteConnection } from "./RemoteConnection";
import { ApplicationsSettings } from "./ApplicationsSettings";
import { LibrarySettings } from "./LibrarySettings";
import { MaterialsSettings } from "./MaterialsSettings";
import { PrivacySettings, Troubleshooting } from "./DataSettings";
import { SettingsError } from "./SettingsRow";
import { normalizeSettingsSection, settingsNavigation } from "./settingsNavigation";
import "./settings.css";

const themes = [
  ["system", "System", Monitor],
  ["light", "Light", Sun],
  ["dark", "Dark", Moon],
] as const;

function GeneralSettings() {
  const client = useQueryClient();
  const { theme, setTheme, language, setLanguage } = useAppStore();
  const preferences = useQuery({ queryKey: ["preferences"], queryFn: api.preferences });
  const menuBarEnabled = preferences.data?.menu_bar_enabled === "true";
  const menuBar = useMutation({
    networkMode: "always",
    mutationFn: api.setMenuBarEnabled,
    onSuccess: enabled => client.setQueryData<Record<string, string>>(["preferences"], current => ({
      ...current, menu_bar_enabled: String(enabled)
    }))
  });
  return (
    <section className="settings-section" id="general">
      <div className="settings-section__header">
        <div><h2>{t("General")}</h2><p>{t("Choose how Volum looks, speaks, and behaves on this computer.")}</p></div>
      </div>
      <h3>{t("Appearance")}</h3>
      <div className="theme-choices">
        {themes.map(([value, name, Icon]) => (
          <button key={value} className={theme === value ? "is-active" : ""} aria-pressed={theme === value} onClick={() => setTheme(value)}>
            <Icon size={18} /><strong>{t(name)}</strong>
          </button>
        ))}
      </div>
      <div className="language-setting">
        <div><h3>{t("Language")}</h3><p>{t("Follow the operating system language, or override it for Volum.")}</p></div>
        <label className="field field--compact">
          <select aria-label={t("App language")} value={language} onChange={event => setLanguage(event.target.value as LanguagePreference)}>
            <option value="system">{t("System")}</option><option value="en">English</option>
            <option value="ca">Català</option><option value="es">Español (España)</option>
          </select>
        </label>
      </div>
      <div className="menu-bar-setting">
        <div><h3>{t("Menu bar")}</h3><p>{t("Keep Volum in the menu bar or system tray. Indexing and mobile access continue when you close the window.")}</p></div>
        <button className={`settings-switch ${menuBarEnabled ? "is-on" : ""}`} role="switch" aria-label={t("Show Volum in the menu bar")}
          aria-checked={menuBarEnabled} disabled={!preferences.data || menuBar.isPending} onClick={() => menuBar.mutate(!menuBarEnabled)}><span /></button>
        <SettingsError error={menuBar.error ?? preferences.error} />
      </div>
    </section>
  );
}

interface SettingsProps {
  connection: BackendConnectionStatus;
  roots: LibraryRoot[];
  preferenceError?: string;
}

export function SettingsView({ connection, roots, preferenceError }: SettingsProps) {
  useAppStore(state => state.language);
  const client = useQueryClient();
  const remote = connection.mode === "remote";
  const navigation = settingsNavigation(remote);
  const [hash, setHash] = useState(window.location.hash);
  const activeSection = normalizeSettingsSection(hash.slice(1), remote);
  const view = useRef<HTMLElement>(null);

  useEffect(() => {
    const syncSection = () => setHash(window.location.hash);
    window.addEventListener("hashchange", syncSection);
    return () => window.removeEventListener("hashchange", syncSection);
  }, []);

  const navigate = (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const next = event.currentTarget.hash;
    if (next !== window.location.hash) window.history.pushState(null, "", next);
    setHash(next);
    if (view.current) view.current.scrollTop = 0;
  };
  const changeBackend = (next: BackendConnectionStatus) => {
    if (next.mode !== connection.mode || next.serverId !== connection.serverId) {
      useAppStore.getState().clearFilters();
    }
    client.setQueryData(["backend-connection"], next);
    void client.invalidateQueries();
  };
  return (
    <section ref={view} className="content-view settings-view">
      <header className="view-header"><h1>{t("Settings")}</h1></header>
      <div className="settings-layout">
        <nav className="settings-nav" aria-label={t("Settings sections")}>
          {navigation.map(group => (
            <div className="settings-nav__group" key={group.label}>
              <span>{t(group.label)}</span>
              {group.sections.map(({ id, label }) => (
                <a key={id} href={`#${id}`} className={activeSection === id ? "is-active" : ""}
                  aria-current={activeSection === id ? "page" : undefined} onClick={navigate}>{t(label)}</a>
              ))}
            </div>
          ))}
        </nav>
        <div className="settings-content">
          {activeSection === "general" && <><GeneralSettings /><SettingsError error={preferenceError} /></>}
          {activeSection === "library" && <LibrarySettings roots={roots} onNavigate={navigate} />}
          {activeSection === "materials" && <MaterialsSettings connection={connection} />}
          {activeSection === "applications" && <ApplicationsSettings />}
          {activeSection === "companion" && <CompanionSettings />}
          {activeSection === "backups" && <BackupSettings />}
          {activeSection === "privacy" && <PrivacySettings remote={remote} />}
          {(activeSection === "advanced" || activeSection === "remote-library") && (
            <section className="settings-section" id={activeSection}>
              <div className="settings-section__header">
                <div>
                  <h2>{t(remote ? "Remote library" : "Advanced")}</h2>
                  {remote && <p>{t("The server hosts the library. Choose which original files to keep on this computer.")}</p>}
                </div>
              </div>
              <RemoteConnection key={activeSection} status={connection} onChange={changeBackend} />
              {!remote && <Troubleshooting roots={roots} />}
            </section>
          )}
          {activeSection === "updates" && <UpdateSettings />}
          {activeSection === "about" && <AboutSettings />}
        </div>
      </div>
    </section>
  );
}
