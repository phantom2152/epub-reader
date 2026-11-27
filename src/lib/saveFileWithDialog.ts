import { invoke } from "@tauri-apps/api/core";
import { writeFile } from "@tauri-apps/plugin-fs";

export type SaveFileType = {
  name: string;
  extensions: string[];
};

export async function saveFileWithDialog(
  data: Uint8Array,
  suggestedName: string,
  fileType: SaveFileType,
): Promise<boolean> {
  const path = await invoke<string | null>("plugin:dialog|save", {
    options: {
      defaultPath: suggestedName,
      filters: [fileType],
    },
  });
  if (path === null) return false;

  await writeFile(path, data);
  return true;
}
