import { HttpException } from "./HttpException";

export class TooManyRequestsException extends HttpException {
  constructor(message = "Too many login attempts. Try again in 15 minutes.") {
    super(429, "TOO_MANY_REQUESTS", message);
    this.name = "TooManyRequestsException";
  }
}
