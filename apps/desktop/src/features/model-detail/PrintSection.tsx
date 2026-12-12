import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Box, Calculator, Clock3, Printer, Save, Scale } from "lucide-react";
import { api } from "../../lib/tauri/api";
import { formatCurrency, formatDuration, formatNumber } from "../../lib/format";
import { plural, t } from "../../lib/i18n";
import { cachedObjectUrl } from "../../lib/mediaCache";
import type { Asset, CostEstimate, Material, ThreeMfPlate } from "../../types";
import { InspectorSection } from "./InspectorSection";

function CostCalculator({ modelId, assetId, suggestedGrams, estimate, materials }: { materials: Material[]; modelId: string; assetId?: string; suggestedGrams?: number; estimate?: CostEstimate }) {
  const queryClient = useQueryClient();
  const defaultMaterial = materials[0];
  const parsedGrams = suggestedGrams != null && Number.isFinite(suggestedGrams) && suggestedGrams > 0 ? suggestedGrams : undefined;
  const [grams, setGrams] = useState("");
  const [usageSource, setUsageSource] = useState<"file" | "manual">("manual");
  const [quantity, setQuantity] = useState(1);
  const [materialId, setMaterialId] = useState("");
  const [price, setPrice] = useState(15.99);
  const [weight, setWeight] = useState(1000);
  const [currency, setCurrency] = useState("EUR");
  useEffect(() => {
    const initialGrams = estimate?.plasticG ?? parsedGrams;
    setGrams(initialGrams == null ? "" : String(Math.round(initialGrams * 100) / 100));
    setUsageSource(estimate?.source === "file" || estimate?.source === "3mf" || (!estimate && parsedGrams != null) ? "file" : "manual");
    setQuantity(estimate?.quantity ?? 1);
    if (estimate?.materialId) setMaterialId(estimate.materialId);
  }, [assetId, parsedGrams, estimate?.id, estimate?.materialId, estimate?.plasticG, estimate?.quantity, estimate?.source]);
  useEffect(() => {
    const material = materials.find((item) => item.id === materialId) ?? defaultMaterial;
    if (material) {
      setMaterialId(material.id);
      setPrice(material.spoolPriceMinor / 100);
      setWeight(material.spoolWeightG);
      setCurrency(material.currency);
    }
  }, [defaultMaterial, materialId, materials]);
  const calculated = useMemo(() => {
    const plasticG = Number(grams);
    if (!Number.isFinite(plasticG) || plasticG <= 0) return undefined;
    const costPerPieceMinor = plasticG / Math.max(weight, 1) * price * 100;
    return { plasticG, costPerPieceMinor, batchCostMinor: costPerPieceMinor * quantity };
  }, [grams, quantity, price, weight]);
  const save = async () => {
    if (!calculated) return;
    await api.saveEstimate({ modelId, assetId, materialId: materialId || undefined, plasticG: calculated.plasticG, quantity, source: usageSource });
    queryClient.invalidateQueries({ queryKey: ["model", modelId] });
  };
  return (
    <div className="cost-calculator">
      <div className="calculator-grid">
        <label className="field field--compact"><span>{t("Plastic used")}</span><div className="input-unit"><input type="number" min="0" step=".01" value={grams} placeholder={t("Enter weight")} onChange={(event) => { setGrams(event.target.value); setUsageSource("manual"); }} /><span>g</span></div><small>{t(usageSource === "file" ? "From sliced 3MF" : grams ? "Manual value" : "Not available in this file")}</small></label>
        <label className="field field--compact"><span>{t("Quantity")}</span><input type="number" min="1" value={quantity} onChange={(event) => setQuantity(Math.max(1, Number(event.target.value)))} /></label>
      </div>
      {materials.length > 0 && <label className="field field--compact"><span>{t("Material")}</span><select value={materialId || defaultMaterial?.id} onChange={(event) => setMaterialId(event.target.value)}>{materials.map((material) => <option key={material.id} value={material.id}>{material.name} · {formatCurrency(material.spoolPriceMinor, material.currency)}</option>)}</select></label>}
      <div className="calculator-grid">
        <label className="field field--compact"><span>{t("Spool price")}</span><div className="input-unit input-unit--prefix"><span>{currency === "EUR" ? "€" : currency === "USD" ? "$" : currency}</span><input type="number" min="0" step=".01" value={price} onChange={(event) => setPrice(Number(event.target.value))} /></div></label>
        <label className="field field--compact"><span>{t("Spool weight")}</span><div className="input-unit"><input type="number" min="1" value={weight} onChange={(event) => setWeight(Number(event.target.value))} /><span>g</span></div></label>
      </div>
      <div className="cost-result"><div><span>{t("One piece")}</span><strong>{calculated ? formatCurrency(calculated.costPerPieceMinor, currency) : "—"}</strong></div><div className="cost-result__batch"><span>{t("Batch · {count}", { count: quantity })}</span><strong>{calculated ? formatCurrency(calculated.batchCostMinor, currency) : "—"}</strong></div></div>
      <button className="button button--quiet button--full" disabled={!calculated} onClick={save}><Save size={15} /> {t("Save estimate")}</button>
    </div>
  );
}

function PlateThumbnail({ assetId, plate }: { assetId: string; plate: ThreeMfPlate }) {
  const { data } = useQuery({ queryKey: ["plate-thumbnail", assetId, plate.index], queryFn: () => api.plateThumbnail(assetId, plate.index), enabled: plate.thumbnail });
  const [source, setSource] = useState<string>();
  useEffect(() => {
    if (!data?.byteLength) { setSource(undefined); return; }
    let active = true;
    void cachedObjectUrl(`plate:${assetId}:${plate.index}`, "image/png", async () => data)
      .then((url) => { if (active) setSource(url); });
    return () => { active = false; };
  }, [assetId, data, plate.index]);
  return <div className="plate-thumbnail">{source ? <img src={source} alt="" /> : <Box size={18} />}</div>;
}

function PlateFacts({ plate }: { plate: ThreeMfPlate }) {
  return <div className="plate-facts">
    {plate.printTimeSeconds != null && <span><Clock3 size={12} />{formatDuration(plate.printTimeSeconds)}</span>}
    {plate.filamentGrams != null && <span><Scale size={12} />{formatNumber(plate.filamentGrams, { maximumFractionDigits: 1 })} g</span>}
    {plate.materialNames?.map(material => <span key={material}>{material}</span>)}
    {plate.bedType && <span>{plate.bedType}</span>}
  </div>;
}

interface PrintSectionProps {
  modelId: string;
  asset?: Asset;
  estimate?: CostEstimate;
  selectedPlateIndex?: number;
  onSelectPlate: (index?: number) => void;
}

export function PrintSection({ modelId, asset, estimate, selectedPlateIndex, onSelectPlate }: PrintSectionProps) {
  const { data: materials = [] } = useQuery({ queryKey: ["materials"], queryFn: api.materials });
  const profile = asset?.metadata.threeMf;
  const plates = profile?.plates ?? [];
  const singlePlate = plates.length === 1 ? plates[0] : undefined;
  const saved = estimate && (!estimate.assetId || estimate.assetId === asset?.id) ? estimate : undefined;
  const currency = materials.find(material => material.id === saved?.materialId)?.currency;
  const cost = saved?.costPerPieceMinor != null && currency ? formatCurrency(saved.costPerPieceMinor, currency) : undefined;
  const hasProfile = profile?.printProfile || profile?.nozzleDiameterMm != null || profile?.slicer;
  const calculator = <CostCalculator modelId={modelId} assetId={asset?.id} materials={materials}
    suggestedGrams={asset?.metadata.filamentGrams ?? singlePlate?.filamentGrams} estimate={saved} />;

  if (!hasProfile && !plates.length) {
    return <InspectorSection title={t("Material cost")} icon={<Calculator size={16} />} hint={cost}>{calculator}</InspectorSection>;
  }

  return <InspectorSection title={t("Print profile & cost")} icon={<Printer size={16} />} hint={cost}>
    {hasProfile && <dl className="metadata-list">
      {profile?.printProfile && <div><dt>{t("Profile")}</dt><dd>{profile.printProfile}</dd></div>}
      {profile?.nozzleDiameterMm != null && <div><dt>{t("Nozzle")}</dt><dd>{formatNumber(profile.nozzleDiameterMm)} mm</dd></div>}
      {profile?.slicer && <div><dt>{t("Created with")}</dt><dd>{profile.slicer}{profile.slicerVersion && ` · ${profile.slicerVersion}`}</dd></div>}
    </dl>}
    {asset && singlePlate && <div className="single-plate">
      {singlePlate.thumbnail && <PlateThumbnail assetId={asset.id} plate={singlePlate} />}
      <div>
        {!!singlePlate.objectNames?.length && <p>{singlePlate.objectNames.join(" · ")}</p>}
        <PlateFacts plate={singlePlate} />
      </div>
    </div>}
    <InspectorSection nested title={t("Calculate material cost")} icon={<Calculator size={16} />}>{calculator}</InspectorSection>
    {asset && plates.length > 1 && <div className="plate-list">
      <button type="button" className={`plate-card plate-card--all ${selectedPlateIndex == null ? "is-active" : ""}`}
        aria-pressed={selectedPlateIndex == null} onClick={() => onSelectPlate()}>
        <span className="plate-thumbnail plate-thumbnail--all"><Box size={20} /></span>
        <span className="plate-card__title"><strong>{t("All plates")}</strong><span>{plural(plates.length, "{count} plate", "{count} plates")}</span></span>
      </button>
      {plates.map(plate => {
        const names = plate.objectNames ?? [];
        return <button type="button" key={plate.index} aria-pressed={selectedPlateIndex === plate.index}
          className={`plate-card ${selectedPlateIndex === plate.index ? "is-active" : ""}`} onClick={() => onSelectPlate(plate.index)}>
          <PlateThumbnail assetId={asset.id} plate={plate} />
          <div className="plate-card__copy">
            <div className="plate-card__title"><strong>{t("Plate {index}", { index: plate.index })}</strong><span>{plural(plate.objectCount, "{count} object", "{count} objects")}</span></div>
            {names.length > 0 && <p>{names.slice(0, 3).join(" · ")}{names.length > 3 && ` +${names.length - 3}`}</p>}
            <PlateFacts plate={plate} />
          </div>
        </button>;
      })}
    </div>}
  </InspectorSection>;
}
