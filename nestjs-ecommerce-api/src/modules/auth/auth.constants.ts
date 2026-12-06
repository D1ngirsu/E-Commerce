import type { CookieOptions } from 'express';

export const REFRESH_COOKIE_NAME = 'refresh_token';
export const REFRESH_TTL_SECONDS = 7 * 24 * 60 * 60;

export const REFRESH_COOKIE_OPTIONS: CookieOptions = {
  httpOnly: true,
  secure: true,
  sameSite: 'none',
  path: '/api/v1/auth',
  maxAge: REFRESH_TTL_SECONDS * 1000,
};
