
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
