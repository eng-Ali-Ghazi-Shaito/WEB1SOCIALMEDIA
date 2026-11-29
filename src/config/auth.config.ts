import { env } from "./env";

export const authConfig = {
  jwtSecret: env.JWT_SECRET,
  jwtExpiresIn: env.JWT_EXPIRES_IN,
  codeHmacSecret: env.CODE_HMAC_SECRET,
};
