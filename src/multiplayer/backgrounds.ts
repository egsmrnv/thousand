// File names are relative to src/web/assets. Width 0 fills the table, a positive width repeats a tile.
// Файлы лежат в src/web/assets. Ширина 0 заполняет стол, положительная задаёт ширину плитки в пикселях.
export const BACKGROUNDS = [
    { id: "jade", ru: "Нефрит", en: "Jade", file: "felt-jade.svg", color: "#113b32", width: 72, shade: 0 },
    { id: "navy", ru: "Волны", en: "Waves", file: "felt-navy.svg", color: "#172e48", width: 96, shade: 0 },
    { id: "wine", ru: "Бордо", en: "Bordeaux", file: "felt-wine.svg", color: "#461e2c", width: 84, shade: 0 },
    { id: "graphite", ru: "Графит", en: "Graphite", file: "felt-graphite.svg", color: "#24282e", width: 40, shade: 0 }
] as const;

export type CatalogBackground = typeof BACKGROUNDS[number]["id"];
export const MAX_IMAGE_BYTES = 240 * 1024;
export const MAX_IMAGE_SIDE = 1440;
