/** A failure the person or agent running a command can act on: printed as is, with no stack trace. */
export class KitError extends Error {
  constructor(message, exitCode = 1) {
    super(message);
    this.exitCode = exitCode;
  }
}

export const EXIT = { failed: 1, usage: 2, pending: 3 };
