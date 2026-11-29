import { HttpException, type FieldErrors } from "./HttpException";

export class ConflictException extends HttpException {
  constructor(message: string, fields?: FieldErrors) {
    super(409, "CONFLICT", message, fields);
    this.name = "ConflictException";
  }
}
