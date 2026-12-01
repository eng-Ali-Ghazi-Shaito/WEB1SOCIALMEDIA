// Matches users.email VARCHAR(254): nothing stored is longer, so longer input can never match.
export const IDENTIFIER_MAX_LENGTH = 254;
export const USERNAME_MAX_LENGTH = 30;
export const FULL_NAME_MAX_LENGTH = 30;

// Bounds the untrusted input handed to Argon2.
export const PASSWORD_MAX_LENGTH = 128;
export const VERIFICATION_CODE_LENGTH = 6;
export const VERIFICATION_CODE_MAX_ATTEMPTS = 5;
export const VERIFICATION_CODE_TTL_MINUTES = 10;
export const VERIFICATION_CODE_RESEND_COOLDOWN_SECONDS = 60;

export const LOGIN_ATTEMPT_LIMIT = 60;
export const LOGIN_ATTEMPT_WINDOW_MINUTES = 15;
export const LOGIN_RATE_LIMIT_CLEANUP_INTERVAL_MINUTES = 60;

export const FEED_PAGE_SIZE = 10;
export const CONVERSATION_PAGE_SIZE = 20;
export const MESSAGE_PAGE_SIZE = 30;
export const NOTIFICATION_PAGE_SIZE = 20;

export const JSON_BODY_MAX_BYTES = 10 * 1024;
export const POST_LIKE_CHANGE_LIMIT = 120;
export const POST_LIKE_WINDOW_MINUTES = 60;

export const SEARCH_QUERY_MAX_LENGTH = 30;
export const USER_SEARCH_PAGE_SIZE = 20;

export const PROFILE_POSTS_PAGE_SIZE = 12;

export const FOLLOW_CHANGE_LIMIT = 60;
export const FOLLOW_WINDOW_MINUTES = 60;

// Matches posts.caption VARCHAR(2200) and the 5 MB upload cap in the PRD.
export const CAPTION_MAX_LENGTH = 2200;
export const POST_IMAGE_MAX_BYTES = 5 * 1024 * 1024;

export const POST_CREATE_LIMIT = 20;
export const POST_WINDOW_MINUTES = 60;
