import { createHmac } from "node:crypto";
import { argon2id, hash, verify } from "argon2";
import { errors, jwtVerify, SignJWT, type JWTPayload } from "jose";

import { authConfig } from "@/config/auth.config";
import {
  LOGIN_ATTEMPT_LIMIT,
  LOGIN_RATE_LIMIT_CLEANUP_INTERVAL_MINUTES,
  LOGIN_ATTEMPT_WINDOW_MINUTES,
  VERIFICATION_CODE_MAX_ATTEMPTS,
  VERIFICATION_CODE_RESEND_COOLDOWN_SECONDS,
} from "@/config/constants";
import { authenticationRepository, type AuthenticationRepository } from "@/repositories/authentication.repository";
import { userRepository, type UserRepository } from "@/repositories/user.repository";
import type {
  LoginDto,
  LoginResult,
  ResendCodeDto,
  SignupDto,
  SignupResult,
  TokenPayload,
  VerifyEmailDto,
  VerifyEmailResult,
} from "@/types/auth.types";
import {
  InvalidCredentialsException,
  InvalidTokenException,
  TokenExpiredException,
} from "@/util/exceptions/http/AuthenticationException";
import { BadRequestException } from "@/util/exceptions/http/BadRequestException";
import { ConflictException } from "@/util/exceptions/http/ConflictException";
import { ForbiddenException } from "@/util/exceptions/http/ForbiddenException";
import { UniqueConstraintException } from "@/util/exceptions/repositoryExceptions";
import { ServiceException } from "@/util/exceptions/ServiceException";
import { TooManyRequestsException } from "@/util/exceptions/http/TooManyRequestsException";
import { logger } from "@/util/logger";
import { emailService, type EmailService } from "@/services/email.service";
import { authCodeService, type AuthCodeService } from "@/services/auth-code.service";

// Hash of random bytes nobody knows. Its parameters must match real hashes,
// or unknown users would still be detectable by response time.
const DUMMY_PASSWORD_HASH =
  "$argon2id$v=19$m=65536,t=3,p=4$58MMBPATD4YV8U3eEOp7og$gaV5iwVQjQqtrIDOTG0CJZgtlq+J8WTUaqKBBiXqg8A";

export class AuthenticationService {
  private readonly key: Uint8Array;
  private lastLoginLimitCleanupAt = 0;

  constructor(
    secret = authConfig.jwtSecret,
    private readonly expiresIn = authConfig.jwtExpiresIn,
    private readonly users: Pick<UserRepository, "findByIdentifier"> = userRepository,
    private readonly authRecords: Pick<
      AuthenticationRepository,
      | "findSignupConflicts"
      | "createPendingAccount"
      | "issueResendVerificationCode"
      | "findLatestVerification"
      | "incrementVerificationAttempt"
      | "consumeVerificationAndVerifyUser"
      | "admitLoginAttempt"
      | "deleteExpiredLoginRateLimits"
    > = authenticationRepository,
    private readonly emails: Pick<EmailService, "assertConfigured" | "sendVerificationCode"> = emailService,
    private readonly codes: Pick<AuthCodeService, "issue" | "matches"> = authCodeService,
  ) {
    this.key = new TextEncoder().encode(secret);
  }
//async always return promise and is unblocking.
//promise is object that can be pending,fullfilled,failure and need time so if fullfilled run .then else if failure runs .catch else neither runs finally and the promise.resolve/promise.reject are prepared values for then and catch
  async generateToken(userId: string): Promise<string> {
    //no need for await because not use its value or await to get id to use it in the function 
    return new SignJWT({ userId })
      .setProtectedHeader({ alg: "HS256" })
      .setIssuedAt()
      .setExpirationTime(this.expiresIn)
      .sign(this.key);
  }

  async verifyToken(token: string): Promise<TokenPayload> {
    const payload = await this.verifySignature(token);
    // Outside verifySignature's try: its catch would turn this 401 into a 500.
    if (typeof payload.userId !== "string" || payload.userId.length === 0) {
      throw new InvalidTokenException();
    }
    return payload as TokenPayload;
  }
  //data transfer object
  //loginDTO is the infer of the zod validation of identifier and password. 
  async login(dto: LoginDto, clientIp = "unknown"): Promise<LoginResult> {
    const now = new Date();
    const windowStartedBefore = new Date(now.getTime() - LOGIN_ATTEMPT_WINDOW_MINUTES * 60_000);
    if (now.getTime() - this.lastLoginLimitCleanupAt >= LOGIN_RATE_LIMIT_CLEANUP_INTERVAL_MINUTES * 60_000) {
      this.lastLoginLimitCleanupAt = now.getTime();
      await this.authRecords.deleteExpiredLoginRateLimits(windowStartedBefore);
    }
    const ipHash = createHmac("sha256", authConfig.codeHmacSecret).update(clientIp).digest("hex");
    const admitted = await this.authRecords.admitLoginAttempt(
      ipHash,
      now,
      windowStartedBefore,
      LOGIN_ATTEMPT_LIMIT,
    );
    if (!admitted) throw new TooManyRequestsException();

    const user = await this.users.findByIdentifier(dto.identifier);
    // Unknown users run the same Argon2 check, so timing does not reveal who has an account.
    const passwordMatches = await verify(user?.passwordHash ?? DUMMY_PASSWORD_HASH, dto.password);
    if (!user || !passwordMatches) {
      //The email/username or password is incorrect.
      throw new InvalidCredentialsException();
    }
    if (!user.emailVerifiedAt) {
      throw new ForbiddenException("Email not verified", "EMAIL_NOT_VERIFIED");
    }
    return {
      accessToken: await this.generateToken(user.id),
      expiresIn: this.expiresIn,
      user: { id: user.id, username: user.username, fullName: user.fullName },
    };
  }

  async signup(dto: SignupDto): Promise<SignupResult> {
    const existing = await this.authRecords.findSignupConflicts(dto.email, dto.username);
    if (existing.emailTaken || existing.usernameTaken) {
      const fields: Record<string, string[]> = {};
      if (existing.emailTaken) fields.email = ["Email already taken"];
      if (existing.usernameTaken) fields.username = ["Username already taken"];
      throw new ConflictException("Email or username already taken", fields);
    }

    this.emails.assertConfigured();
    // Argon2id makes a stolen password table expensive to crack with parallel hardware.
    const passwordHash = await hash(dto.password, { type: argon2id });
    const now = new Date();
    const { code, codeHash, expiresAt } = this.codes.issue("EMAIL_VERIFY", dto.email, now);

    try {
      await this.authRecords.createPendingAccount(dto, passwordHash, codeHash, now, expiresAt);
    } catch (error) {
      // Database uniqueness remains authoritative when simultaneous requests pass the pre-check.
      if (error instanceof UniqueConstraintException) {
        throw new ConflictException("Email or username already taken");
      }
      throw error;
    }

    // The pending account and code remain recoverable through the resend endpoint if Resend is unavailable.
    await this.emails.sendVerificationCode(dto.email, code);
    return { message: "Verification code sent. Check your email to finish signing up." };
  }

  async resendVerificationCode(dto: ResendCodeDto): Promise<SignupResult> {
    this.emails.assertConfigured();
    const now = new Date();
    const { code, codeHash, expiresAt } = this.codes.issue("EMAIL_VERIFY", dto.email, now);
    const cooldownBefore = new Date(
      now.getTime() - VERIFICATION_CODE_RESEND_COOLDOWN_SECONDS * 1000,
    );
    const admitted = await this.authRecords.issueResendVerificationCode(
      dto.email,
      codeHash,
      now,
      cooldownBefore,
      expiresAt,
    );

    if (admitted) await this.emails.sendVerificationCode(dto.email, code);
    // Same response for unknown, verified, and cooldown-limited addresses avoids account enumeration.
    return { message: "If the account can receive a code, a verification email will be sent." };
  }

  async verifyEmail(dto: VerifyEmailDto): Promise<VerifyEmailResult> {
    const verification = await this.authRecords.findLatestVerification(dto.email);
    const now = new Date();
    if (
      !verification ||
      verification.user.emailVerifiedAt ||
      verification.usedAt ||
      verification.expiresAt <= now ||
      verification.attempts >= VERIFICATION_CODE_MAX_ATTEMPTS
    ) {
      throw new BadRequestException("Invalid or expired verification code");
    }

    if (!this.codes.matches("EMAIL_VERIFY", dto.email, dto.code, verification.codeHash)) {
      await this.authRecords.incrementVerificationAttempt(
        verification.id,
        now,
        VERIFICATION_CODE_MAX_ATTEMPTS,
      );
      throw new BadRequestException("Invalid or expired verification code");
    }

    const user = await this.authRecords.consumeVerificationAndVerifyUser(
      verification.userId,
      verification.id,
      now,
      VERIFICATION_CODE_MAX_ATTEMPTS,
    );
    if (!user) throw new BadRequestException("Invalid or expired verification code");

    return {
      accessToken: await this.generateToken(user.id),
      expiresIn: this.expiresIn,
      user: { id: user.id, username: user.username, fullName: user.fullName },
    };
  }

  async logout(userId: string): Promise<void> {
    // TRADE-OFF: a stateless JWT stays valid until it expires, so the client must
    // delete it. Real revocation arrives with the refresh-token/sessions step.
    logger.info(`User ${userId} logged out`, "logout");
  }

  private async verifySignature(token: string): Promise<JWTPayload> {
    try {
      // Pinned so the token's own header cannot choose how it is verified
      // (algorithm-confusion attack).
      const { payload } = await jwtVerify(token, this.key, { algorithms: ["HS256"] });
      return payload;
    } catch (error) {
      // JWTExpired first: it is also a JOSEError, so the order decides the response.
      if (error instanceof errors.JWTExpired) throw new TokenExpiredException();
      if (error instanceof errors.JOSEError) throw new InvalidTokenException();
      logger.error("Token verification failed", error, "token_verification_failed");
      throw new ServiceException("Token verification failed", error);
    }
  }
}

export const authenticationService = new AuthenticationService();
