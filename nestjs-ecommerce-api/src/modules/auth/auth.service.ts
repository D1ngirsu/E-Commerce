import {
  ConflictException,
  ForbiddenException,
  Injectable,
  Inject,
  BadRequestException,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Prisma } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { randomUUID } from 'crypto';
import authConfig from '../../config/auth.config';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { RedisService } from '../../infrastructure/redis/redis.service';
import { REFRESH_TTL_SECONDS } from './auth.constants';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { RefreshDto } from './dto/refresh.dto';

interface RefreshPayload {
  sub: string;
  jti: string;
  exp: number;
}

export interface OAuthProfile {
  provider: 'GOOGLE' | 'GITHUB';
  providerId: string;
  verifiedEmail: string;
  fullName: string;
  avatarUrl?: string;
}

const ROTATE_REFRESH_SESSION_SCRIPT = `
if redis.call('GET', KEYS[1]) == ARGV[1]
  and redis.call('SISMEMBER', KEYS[2], ARGV[2]) == 1 then
  redis.call('DEL', KEYS[1])
  redis.call('SREM', KEYS[2], ARGV[2])
  redis.call('SET', ARGV[3], ARGV[4], 'EX', ARGV[5])
  redis.call('SADD', KEYS[2], ARGV[6])
  redis.call('EXPIRE', KEYS[2], ARGV[5])
  return 1
end

local tokenIds = redis.call('SMEMBERS', KEYS[2])
for _, tokenId in ipairs(tokenIds) do
  redis.call('DEL', ARGV[7] .. ':' .. ARGV[8] .. ':' .. tokenId)
end
redis.call('DEL', KEYS[2])
return 0
`;

const REVOKE_SESSION_SCRIPT = `
if ARGV[1] ~= ''
  and redis.call('GET', KEYS[1]) == ARGV[1]
  and redis.call('SISMEMBER', KEYS[2], ARGV[2]) == 1 then
  redis.call('DEL', KEYS[1])
  redis.call('SREM', KEYS[2], ARGV[2])
end
redis.call('SET', ARGV[3], '1', 'EX', ARGV[4])
return 1
`;

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly jwt: JwtService,
    @Inject(authConfig.KEY)
    private readonly config: ConfigType<typeof authConfig>,
  ) {}

  private logSecurityEvent(
    event: string,
    details: Record<string, string | number | boolean> = {},
  ): void {
    this.logger.log(JSON.stringify({ event, ...details }));
  }

  async register(dto: RegisterDto) {
    const email = dto.email.trim().toLowerCase();
    const existing = await this.prisma.account.findUnique({ where: { email } });
    if (existing) {
      throw new ConflictException('Email already registered');
    }

    const passwordHash = await bcrypt.hash(dto.password, 12);

    try {
      const account = await this.prisma.account.create({
        data: {
          email,
          fullName: dto.fullName.trim(),
          passwordHash,
          role: 'USER',
          provider: 'LOCAL',
          isActive: true,
        },
      });

      return this.safeAccountResponse(account);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('Email already registered');
      }
      throw error;
    }
  }

  async login(dto: LoginDto): Promise<{
    accessToken: string;
    refreshToken: string;
  }> {
    const email = dto.email.trim().toLowerCase();
    const account = await this.prisma.account.findUnique({
      where: { email },
    });

    if (
      !account ||
      !account.isActive ||
      account.passwordHash === null ||
      !(await bcrypt.compare(dto.password, account.passwordHash))
    ) {
      this.logSecurityEvent('authentication_failure', {
        operation: 'login',
        reason: 'invalid_credentials',
      });
      throw new UnauthorizedException('Invalid credentials');
    }

    const refreshTokenId = randomUUID();
    const accessToken = this.createAccessToken(account.id, account.role);
    const refreshToken = this.createRefreshToken(account.id, refreshTokenId);

    const client = this.redis.getClient();
    await client.set(
      this.redis.refreshKey(account.id, refreshTokenId),
      refreshToken,
      'EX',
      REFRESH_TTL_SECONDS,
    );
    await client.sadd(
      this.redis.refreshSessionIndex(account.id),
      refreshTokenId,
    );
    await client.expire(
      this.redis.refreshSessionIndex(account.id),
      REFRESH_TTL_SECONDS,
    );

    return { accessToken, refreshToken };
  }

  async refresh(dto: RefreshDto): Promise<{
    accessToken: string;
    refreshToken: string;
  }> {
    if (typeof dto.refreshToken !== 'string' || !dto.refreshToken) {
      throw new UnauthorizedException('Invalid refresh credential');
    }

    let payload: RefreshPayload;
    try {
      payload = await this.jwt.verifyAsync<RefreshPayload>(dto.refreshToken, {
        secret: this.config.jwtRefreshSecret,
      });
    } catch {
      this.logSecurityEvent('authentication_failure', {
        operation: 'refresh',
        reason: 'invalid_refresh_token',
      });
      throw new UnauthorizedException('Invalid refresh credential');
    }

    if (
      typeof payload.sub !== 'string' ||
      typeof payload.jti !== 'string' ||
      !Number.isInteger(payload.exp)
    ) {
      throw new UnauthorizedException('Invalid refresh credential');
    }

    const account = await this.prisma.account.findUnique({
      where: { id: payload.sub },
      select: { id: true, role: true, isActive: true },
    });
    if (!account?.isActive) {
      this.logSecurityEvent('authentication_failure', {
        operation: 'refresh',
        reason: 'inactive_or_unknown_account',
      });
      throw new UnauthorizedException('Invalid refresh credential');
    }

    const nextRefreshTokenId = randomUUID();
    const accessToken = this.createAccessToken(account.id, account.role);
    const refreshToken = this.createRefreshToken(
      account.id,
      nextRefreshTokenId,
    );
    const result = await this.redis
      .getClient()
      .eval(
        ROTATE_REFRESH_SESSION_SCRIPT,
        2,
        this.redis.refreshKey(account.id, payload.jti),
        this.redis.refreshSessionIndex(account.id),
        dto.refreshToken,
        payload.jti,
        this.redis.refreshKey(account.id, nextRefreshTokenId),
        refreshToken,
        REFRESH_TTL_SECONDS,
        nextRefreshTokenId,
        this.redis.refreshTokenPrefix,
        account.id,
      );

    if (result !== 1) {
      this.logSecurityEvent('security_revocation', {
        operation: 'refresh',
        reason: 'replayed_or_consumed_refresh_token',
        accountId: account.id,
      });
      throw new UnauthorizedException('Invalid refresh credential');
    }

    return { accessToken, refreshToken };
  }

  async logout(accessToken: string, refreshToken?: string): Promise<void> {
    let accessPayload: RefreshPayload;
    let refreshPayload: RefreshPayload | undefined;
    try {
      accessPayload = await this.jwt.verifyAsync<RefreshPayload>(accessToken, {
        secret: this.config.jwtAccessSecret,
      });
      if (refreshToken) {
        refreshPayload = await this.jwt.verifyAsync<RefreshPayload>(
          refreshToken,
          { secret: this.config.jwtRefreshSecret },
        );
      }
    } catch {
      this.logSecurityEvent('authentication_failure', {
        operation: 'logout',
        reason: 'invalid_session_credentials',
      });
      throw new UnauthorizedException('Invalid session credentials');
    }

    if (
      typeof accessPayload.sub !== 'string' ||
      typeof accessPayload.jti !== 'string' ||
      !Number.isInteger(accessPayload.exp) ||
      (refreshPayload !== undefined &&
        (typeof refreshPayload.sub !== 'string' ||
          typeof refreshPayload.jti !== 'string' ||
          !Number.isInteger(refreshPayload.exp) ||
          accessPayload.sub !== refreshPayload.sub))
    ) {
      throw new UnauthorizedException('Invalid session credentials');
    }

    const accessTtl = accessPayload.exp - Math.floor(Date.now() / 1000);
    if (accessTtl <= 0) {
      throw new UnauthorizedException('Invalid session credentials');
    }

    await this.redis
      .getClient()
      .eval(
        REVOKE_SESSION_SCRIPT,
        2,
        this.redis.refreshKey(accessPayload.sub, refreshPayload?.jti ?? ''),
        this.redis.refreshSessionIndex(accessPayload.sub),
        refreshToken ?? '',
        refreshPayload?.jti ?? '',
        this.redis.blacklistKey(accessPayload.jti),
        accessTtl,
      );

    this.logSecurityEvent('security_revocation', {
      operation: 'logout',
      accountId: accessPayload.sub,
    });
  }

  async oauthSignIn(profile: OAuthProfile): Promise<{
    accessToken: string;
    refreshToken: string;
  }> {
    if (
      !profile.providerId ||
      !profile.verifiedEmail ||
      !profile.fullName
    ) {
      this.logSecurityEvent('authentication_failure', {
        operation: 'oauth',
        reason: 'missing_verified_profile',
      });
      throw new BadRequestException(
        'Provider account is missing a verified email or profile identifier',
      );
    }

    const email = profile.verifiedEmail.trim().toLowerCase();
    const identity = await this.prisma.providerIdentity.findUnique({
      where: {
        provider_providerId: {
          provider: profile.provider,
          providerId: profile.providerId,
        },
      },
      include: { account: true },
    });

    let account:
      | {
          id: string;
          role: 'USER' | 'ADMIN';
          isActive: boolean;
        }
      | undefined;

    if (identity) {
      account = identity.account;
    } else {
      const existingAccount = await this.prisma.account.findUnique({
        where: { email },
      });

      if (existingAccount?.isActive === false) {
        this.logSecurityEvent('authentication_failure', {
          operation: 'oauth',
          provider: profile.provider,
          reason: 'inactive_account',
        });
        throw new ForbiddenException('Account is inactive');
      }

      account = await this.prisma.$transaction(async (transaction) => {
        const linkedAccount =
          existingAccount ??
          (await transaction.account.create({
            data: {
              email,
              fullName: profile.fullName,
              passwordHash: null,
              role: 'USER',
              provider: profile.provider,
              isActive: true,
              ...(profile.avatarUrl ? { avatarUrl: profile.avatarUrl } : {}),
            },
          }));

        await transaction.providerIdentity.create({
          data: {
            accountId: linkedAccount.id,
            provider: profile.provider,
            providerId: profile.providerId,
            verifiedEmail: email,
          },
        });

        return {
          id: linkedAccount.id,
          role: linkedAccount.role,
          isActive: linkedAccount.isActive,
        };
      });
    }

    if (!account?.isActive) {
      this.logSecurityEvent('authentication_failure', {
        operation: 'oauth',
        provider: profile.provider,
        reason: 'inactive_account',
      });
      throw new ForbiddenException('Account is inactive');
    }

    const refreshTokenId = randomUUID();
    const accessToken = this.createAccessToken(account.id, account.role);
    const refreshToken = this.createRefreshToken(account.id, refreshTokenId);
    const client = this.redis.getClient();
    await client.set(
      this.redis.refreshKey(account.id, refreshTokenId),
      refreshToken,
      'EX',
      REFRESH_TTL_SECONDS,
    );
    await client.sadd(
      this.redis.refreshSessionIndex(account.id),
      refreshTokenId,
    );
    await client.expire(
      this.redis.refreshSessionIndex(account.id),
      REFRESH_TTL_SECONDS,
    );

    return { accessToken, refreshToken };
  }

  private createAccessToken(accountId: string, role: 'USER' | 'ADMIN'): string {
    return this.jwt.sign(
      {
        sub: accountId,
        jti: randomUUID(),
        role,
      },
      {
        secret: this.config.jwtAccessSecret,
        expiresIn: this.config.jwtAccessExpiresIn as never,
      },
    );
  }

  private createRefreshToken(accountId: string, tokenId: string): string {
    return this.jwt.sign(
      {
        sub: accountId,
        jti: tokenId,
      },
      {
        secret: this.config.jwtRefreshSecret,
        expiresIn: this.config.jwtRefreshExpiresIn as never,
      },
    );
  }

  private safeAccountResponse(account: {
    id: string;
    email: string;
    fullName: string;
    role: 'USER' | 'ADMIN';
    provider: 'LOCAL' | 'GOOGLE' | 'GITHUB';
    isActive: boolean;
    avatarUrl?: string | null;
  }) {
    return {
      id: account.id,
      email: account.email,
      fullName: account.fullName,
      role: account.role,
      provider: account.provider,
      isActive: account.isActive,
      ...(account.avatarUrl ? { avatarUrl: account.avatarUrl } : {}),
    };
  }
}
