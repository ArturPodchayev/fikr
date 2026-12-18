export type ComplaintErrorCode =
  | "not_found"
  | "not_author"
  | "not_answered"
  | "no_resolution"
  | "invalid_rating"
  | "empty";

export class ComplaintError extends Error {
  constructor(readonly code: ComplaintErrorCode) {
    super(`complaint action rejected: ${code}`);
    this.name = "ComplaintError";
  }
}
