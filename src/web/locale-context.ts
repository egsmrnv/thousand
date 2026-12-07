import { createContext, useContext } from "react";

import { DEFAULT_LANGUAGE, translate } from "./i18n.ts";
import type { Language, MessageKey } from "./i18n.ts";

// ##############
// Browser language context.
// Контекст языка браузерного клиента.
// ##############

export const LanguageContext = createContext<Language>(DEFAULT_LANGUAGE);

/**
 * Returns the active language and translation function.
 * Возвращает активный язык и функцию перевода.
 */
export function useTranslation() {
    const language = useContext(LanguageContext);

    return {
        language,
        t: (key: MessageKey, values: Readonly<Record<string, string | number>> = {}) => translate(language, key, values)
    };
}