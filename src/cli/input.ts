
import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import type { Interface } from "node:readline/promises";

// ##############
// CLI input operations.
// Операции ввода консольного клиента.
// ##############

export function createInput(): Interface {
    return createInterface({
        input: stdin,
        output: stdout
    });
}

/**
 * Запрашивает ввод текста.
 * Requests text input.
 */
export async function ask(input: Interface, txt: string): Promise<string> {
    const answer = await input.question(txt);
    return answer.trim();
}

export async function askChoice<T extends string>(input: Interface, txt: string, choices: readonly T[]): Promise<T> {
    while (true) {
        const answer = await ask(input, txt);
        const choice = choices.find(choice => choice === answer);

        if (choice !== undefined)
            return choice;

        console.log("Invalid option. Try again.");
    }
}