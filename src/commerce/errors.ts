/** An expected business failure. `code` is for programs, `message` is for people. */
export class TwiggyError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly details: Record<string, unknown> = {},
    readonly httpStatus = 400,
  ) {
    super(message);
  }
}
