
import { createInput } from "./input.ts";
import { runCLI } from "./controller.ts";
import { renderERR } from "./render.ts";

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
