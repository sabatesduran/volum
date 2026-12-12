import { open } from "@tauri-apps/plugin-dialog";
import { t } from "./i18n";
import { filenameFromFilePath } from "./transport";

export async function pickModelFile(preview: (path: string, filename: string) => Promise<void>) {
  const selected = await open({
    multiple: false,
    directory: false,
    title: t("Choose an STL, 3MF, OBJ, STEP, or STP file"),
    // Android providers may report generic MIME types. Native staging validates the file.
    filters: /android/i.test(navigator.userAgent)
      ? undefined
      : [{ name: t("3D files"), extensions: ["stl", "3mf", "obj", "step", "stp"] }],
  });
  if (typeof selected === "string" && selected) {
    await preview(selected, filenameFromFilePath(selected));
  }
}
