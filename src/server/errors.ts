/** An error whose message is safe to show in the interface. Everything else is logged and replaced. */
export class UserFacingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UserFacingError";
  }
}
