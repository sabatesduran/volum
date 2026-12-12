import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, remoteServerStatus } from "../../lib/tauri/api";
import { formatCurrency, formatNumber } from "../../lib/format";
import { t } from "../../lib/i18n";
import type { BackendConnectionStatus } from "../../types";
import { SettingsError } from "./SettingsRow";

function rgb(hex: string) {
  const value = Number.parseInt(hex.replace("#", ""), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255].join(", ");
}

export function MaterialsSettings({ connection }: { connection: BackendConnectionStatus }) {
  const client = useQueryClient();
  const { data: server } = useQuery({ queryKey: ["remote-status", connection.serverId], queryFn: remoteServerStatus, enabled: false });
  const readOnly = connection.mode === "remote" && server?.capabilities?.organizationWrites === false;
  const { data: materials = [], error } = useQuery({ queryKey: ["materials"], queryFn: api.materials });
  const [name, setName] = useState("");
  const [price, setPrice] = useState("15.99");
  const [color, setColor] = useState("#e9e2d3");
  const valid = name.trim() && price.trim() && Number.isFinite(Number(price)) && Number(price) >= 0;
  const save = useMutation({
    networkMode: "always",
    mutationFn: () => api.saveMaterial({
      name: name.trim(), materialType: "PLA", colorHex: color,
      spoolPriceMinor: Math.round(Number(price) * 100), currency: "EUR", spoolWeightG: 1000
    }),
    onSuccess: () => {
      setName("");
      return client.invalidateQueries({ queryKey: ["materials"] });
    }
  });
  return (
    <section className="settings-section" id="materials">
      <div className="settings-section__header">
        <div><h2>{t("Materials")}</h2><p>{t("Volum uses these prices to estimate the cost of a print.")}</p></div>
      </div>
      <SettingsError error={error} />
      <div className="material-list">
        {materials.map(material => (
          <div className="material-row" key={material.id}>
            <span className="material-swatch" style={{ background: material.colorHex ?? "#e9e2d3" }} />
            <div>
              <strong>{material.name}</strong>
              <small>{material.materialType} · {material.colorHex && `RGB ${rgb(material.colorHex)} · `}{formatNumber(material.spoolWeightG)} g</small>
            </div>
            <strong>{formatCurrency(material.spoolPriceMinor, material.currency)}</strong>
          </div>
        ))}
      </div>
      {readOnly ? <p className="settings-footnote">{t("This server does not allow changes to materials.")}</p> : (
        <form className="material-form" onSubmit={event => {
          event.preventDefault();
          if (valid && !save.isPending) save.mutate();
        }}>
          <h3>{t("New preset for a 1 kg PLA spool")}</h3>
          <div className="material-form__main">
            <div className="material-color-picker">
              <label className="color-well" title={t("Choose color")}>
                <input type="color" value={color} disabled={save.isPending} onChange={event => setColor(event.target.value)} aria-label={t("Choose material color")} />
                <span style={{ background: color }} />
              </label>
            </div>
            <input required value={name} disabled={save.isPending} onChange={event => setName(event.target.value)} placeholder={t("Material name")} aria-label={t("Material name")} />
            <label className="input-unit input-unit--prefix"><span>€</span>
              <input required type="number" min="0" step=".01" value={price} disabled={save.isPending} onChange={event => setPrice(event.target.value)} aria-label={t("Spool price")} />
            </label>
            <button className="button button--primary" disabled={!valid || save.isPending}>{t("Add preset")}</button>
          </div>
          <SettingsError error={save.error} />
        </form>
      )}
    </section>
  );
}
