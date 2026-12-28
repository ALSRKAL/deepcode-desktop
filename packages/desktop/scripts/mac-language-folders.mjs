import { existsSync } from "node:fs";
import { join } from "node:path";

/** macOS 按这些目录决定应用支持哪些语言，以及窗口从哪一侧排列。 */
export const MAC_LANGUAGES = ["ar", "en"];

/** 少一个语言目录时打包仍会成功，但窗口按钮会跑到错误的一侧，所以在这里直接失败。 */
export function assertMacLanguageFolders(resourcesDirectory) {
  const missing = MAC_LANGUAGES.filter(
    (language) => !existsSync(join(resourcesDirectory, `${language}.lproj`)),
  );
  if (missing.length > 0) {
    throw new Error(
      `macOS package has no language folder for: ${missing.join(", ")} (check electronLanguages)`,
    );
  }
}
