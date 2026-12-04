import { messages } from "./i18n.ts";
import { createInput, EndOfInput } from "./input.ts";
import { runCLI } from "./controller.ts";
import { clearScreen, renderERR, renderTXT } from "./render.ts";

// ##############
// CLI entry point.
// Точка входа консольного клиента.
// ##############

async function main(): Promise<void> {
    const input = createInput();

    try {
        await runCLI(input);
    }
    catch (error: unknown) {
        if (error instanceof EndOfInput) {
            clearScreen();
            renderTXT(messages.goodbye);
            return;
        }

        const message = error instanceof Error ? error.message : String(error);
        renderERR(message);

        process.exitCode = 1;
    }
    finally {
        // (!) Always close the input interface.
        input.close();
    }
}

await main();
