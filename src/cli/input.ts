import { messages } from "./i18n.ts";
import { createInterface } from "node:readline";
import { stdin, stdout } from "node:process";

// ##############
// CLI input operations.
// Операции ввода консольного клиента.
// ##############

export interface CLIInput {
    question(prompt: string): Promise<string>;
}

export class EndOfInput extends Error {}

export function createInput(): CLIInput & { close(): void } {
    const reader = createInterface({ input: stdin, output: stdout, crlfDelay: Infinity });
    const lines = reader[Symbol.asyncIterator]();
    let closed = false;
    reader.once("close", () => { closed = true; });

    return {
        async question(prompt: string): Promise<string> {
            // Ctrl+D can close readline while previously submitted lines are still buffered.
            if (closed)
                stdout.write(prompt);
            else {
                reader.setPrompt(prompt);
                reader.prompt();
            }
            const line = await lines.next();
            if (line.done)
                throw new EndOfInput();

            return line.value;
        },
        close: () => reader.close()
    };
}

/**
 * Запрашивает ввод текста.
 * Requests text input.
 */
export async function ask(input: CLIInput, txt: string): Promise<string> {
    const answer = await input.question(txt);
    return answer.trim();
}

export async function askChoice<T extends string>(input: CLIInput, txt: string, choices: readonly T[]): Promise<T> {
    while (true) {
        const answer = await ask(input, txt);
        const choice = choices.find(choice => choice === answer);

        if (choice !== undefined)
            return choice;

        console.log(messages.invalidOption);
    }
}
