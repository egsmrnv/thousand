
// ##############
// CLI rendering operations.
// Операции отображения консольного клиента.
// ##############

export function clearScreen(): void {
    console.clear();
}

/**
 * Заголовок приложения.
 * App header display.
 */
export function renderHDR(): void {
    console.log("================================");
    console.log("            THOUSAND");
    console.log("         Console Edition");
    console.log("================================");
    console.log("");
}

export function renderTXT(txt: string): void {
    console.log(txt);
}

export function renderERR(txt: string): void {
    console.error(`Error: ${txt}`);
}
