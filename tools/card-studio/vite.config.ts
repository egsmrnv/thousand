import { constants, copyFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { defineConfig } from "vite";
import { SOUND_GROUPS } from "../../src/web/audio/game-sounds.ts";

const directory = join(import.meta.dirname, "sounds");
const files = SOUND_GROUPS.flatMap(group => group.sounds.map(name => `${name}.wav`));

export default defineConfig({
    cacheDir: "../../node_modules/.vite/card-studio",
    publicDir: "../../src/web/public",
    server: { watch: { ignored: ["**/card-studio/sounds/**"] } },
    plugins: [{
        name: "studio-sounds",
        buildStart() {
            // Never overwrite a local take, even when restarting the studio.
            // При перезапуске студии сохраняем локальные записи.
            mkdirSync(directory, { recursive: true });
            for (const file of files) {
                const target = join(directory, file);
                if (!existsSync(target))
                    copyFileSync(join(import.meta.dirname, "../../src/web/public/audio", file), target, constants.COPYFILE_EXCL);
            }
        },
        generateBundle() {
            for (const file of files)
                this.emitFile({ type: "asset", fileName: `sounds/${file}`, source: readFileSync(join(directory, file)) });
        }
    }]
});
