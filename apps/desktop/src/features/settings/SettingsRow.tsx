import { useId, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { ExperimentalBadge } from "../../components/ExperimentalBadge";

interface SettingsRowProps {
  icon: LucideIcon;
  title: string;
  description: ReactNode;
  experimental?: boolean;
  children?: ReactNode;
}

export function SettingsRow({ icon: Icon, title, description, experimental, children }: SettingsRowProps) {
  const id = useId();
  return (
    <div className="settings-row" role="group" aria-labelledby={id} aria-describedby={`${id}-description`}>
      <Icon aria-hidden="true" size={18} />
      <div className="settings-row__copy">
        <strong id={id}>{title}{experimental && <ExperimentalBadge />}</strong>
        <p id={`${id}-description`}>{description}</p>
      </div>
      {children}
    </div>
  );
}

export function SettingsError({ error }: { error: unknown }) {
  if (!error) return null;
  return <div className="form-error" role="alert">{error instanceof Error ? error.message : String(error)}</div>;
}
