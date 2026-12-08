import { translate } from "./i18n.ts";
import type { MessageKey } from "./i18n.ts";
import { usePreferences } from "./preferences/context.ts";

// ##############
// Browser language context.
// Контекст языка браузерного клиента.
// ##############

/**
 * Returns the active language and translation function.
 * Возвращает активный язык и функцию перевода.
 */
export function useTranslation() {
    const { preferences: { general: { language } } } = usePreferences();

    return {
        language,
        t: (key: MessageKey, values: Readonly<Record<string, string | number>> = {}) => translate(language, key, values)
    };
}
