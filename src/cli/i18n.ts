import { en } from "./locales/en.ts";
import { ru } from "./locales/ru.ts";

const catalogs = { en, ru };
export type Language = keyof typeof catalogs;

export let language: Language = "en";
export let messages = catalogs[language];

export function setLanguage(next: Language): void {
    language = next;
    messages = catalogs[next];
}
