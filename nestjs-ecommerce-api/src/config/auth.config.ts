import { registerAs } from '@nestjs/config';

interface AuthConfig {
  jwtAccessSecret: string;
  jwtAccessExpiresIn: string;
  jwtRefreshSecret: string;
  jwtRefreshExpiresIn: string;
  googleClientId: string;
  googleClientSecret: string;
  googleCallbackUrl: string;
  githubClientId: string;
  githubClientSecret: string;
  githubCallbackUrl: string;
  frontendOrigin: string;
  redisHost: string;
  redisPort: number;
  redisPassword?: string;
}

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

export default registerAs('auth', (): AuthConfig => {
  const redisPort = Number(process.env.REDIS_PORT ?? '6379');
  if (!Number.isInteger(redisPort) || redisPort < 1 || redisPort > 65535) {
    throw new Error('REDIS_PORT must be a valid port');
  }

  return {
    jwtAccessSecret: required('JWT_ACCESS_SECRET'),
    jwtAccessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN ?? '15m',
    jwtRefreshSecret: required('JWT_REFRESH_SECRET'),
    jwtRefreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN ?? '7d',
    googleClientId: required('GOOGLE_CLIENT_ID'),
    googleClientSecret: required('GOOGLE_CLIENT_SECRET'),
    googleCallbackUrl: required('GOOGLE_CALLBACK_URL'),
    githubClientId: required('GITHUB_CLIENT_ID'),
    githubClientSecret: required('GITHUB_CLIENT_SECRET'),
    githubCallbackUrl: required('GITHUB_CALLBACK_URL'),
    frontendOrigin: required('FRONTEND_ORIGIN'),
    redisHost: process.env.REDIS_HOST ?? 'redis',
    redisPort,
    redisPassword: process.env.REDIS_PASSWORD || undefined,
  };
});
