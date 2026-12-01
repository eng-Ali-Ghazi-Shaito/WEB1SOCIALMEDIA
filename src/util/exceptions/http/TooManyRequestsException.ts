import { HttpException } from "./HttpException";

export class TooManyRequestsException extends HttpException {
  constructor(message = "Too many login attempts. Try again after the one-hour limit window expires.") {
    super(429, "TOO_MANY_REQUESTS", message);
    this.name = "TooManyRequestsException";
  }
}
