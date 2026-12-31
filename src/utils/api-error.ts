import { Response } from "express";
import { ValidationError } from "class-validator";
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public errors?: unknown,
  ) {
    super(message);
  }
}
// The first problem found by class-validator, as text a form can show.
export const validationMessage = (errors: ValidationError[]): string => {
  for (const error of errors) {
    const message =
      Object.values(error.constraints ?? {})[0] ??
      (error.children?.length ? validationMessage(error.children) : "");
    if (message) return message;
  }
  return errors.length ? "Validation failed" : "";
};
export const respondError = (res: Response, error: any) => {
  if (error instanceof ApiError) {
    res
      .status(error.status)
      .json({
        message: error.message,
        ...(error.errors ? { errors: error.errors } : {}),
      });
    return;
  }
  if (["23505", "23503"].includes(error.code)) {
    res.status(409).json({ message: "Conflicting or referenced data" });
    return;
  }
  if (error.code === "22P02") {
    res.status(400).json({ message: "Invalid identifier or value" });
    return;
  }
  console.error(error);
  res.status(500).json({ message: "Internal server error" });
};
