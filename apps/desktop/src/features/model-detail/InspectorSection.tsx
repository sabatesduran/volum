import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";

interface InspectorSectionProps {
  title: string;
  icon: ReactNode;
  children: ReactNode;
  hint?: string;
  nested?: boolean;
  open?: boolean;
}

export function InspectorSection({ title, icon, children, hint, nested, open }: InspectorSectionProps) {
  return (
    <details className="detail-section" name={nested ? undefined : "project-inspector"} open={open}>
      <summary>
        {icon}
        <span>{title}</span>
        {hint && <small>{hint}</small>}
        <ChevronRight size={15} />
      </summary>
      <div className="detail-section__body">{children}</div>
    </details>
  );
}
