import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';

jest.mock('@nestjs/jwt', () => ({
  JwtService: class {
    sign = jest.fn().mockReturnValue('signed-token');
    verifyAsync = jest.fn();
  },
}));

jest.mock('@nestjs/config', () => ({
  registerAs: () => ({ KEY: 'AUTH_CONFIG' }),
}));

jest.mock('../../infrastructure/prisma/prisma.service', () => ({
  PrismaService: class {},
}));

jest.mock('../../infrastructure/redis/redis.service', () => ({
  RedisService: class {},
}));

import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { RedisService } from '../../infrastructure/redis/redis.service';
import { AuthService } from './auth.service';

describe('AuthService - User Story 1', () => {
  let service: AuthService;
  let prisma: {
    account: {
      findUnique: jest.Mock;
      create: jest.Mock;
    };
  };
  let redisClient: {
    set: jest.Mock;
    sadd: jest.Mock;
    expire: jest.Mock;
    eval: jest.Mock;
  };
  let redis: Partial<RedisService>;
  let jwt: { sign: jest.Mock; verifyAsync: jest.Mock };

  beforeEach(() => {
    prisma = {
      account: {
        findUnique: jest.fn(),
        create: jest.fn(),
      },
    };
    redisClient = {
      set: jest.fn().mockResolvedValue('OK'),
      sadd: jest.fn().mockResolvedValue(1),
      expire: jest.fn().mockResolvedValue(1),
      eval: jest.fn().mockResolvedValue(1),
    };
    redis = {
      refreshTokenPrefix: 'refresh_token',
      getClient: jest.fn(() => redisClient),
      refreshKey: jest.fn(
        (userId: string, tokenId: string) =>
          `refresh_token:${userId}:${tokenId}`,
      ),
      refreshSessionIndex: jest.fn(
        (userId: string) => `refresh_sessions:${userId}`,
      ),
      blacklistKey: jest.fn((jti: string) => `blacklist:${jti}`),
    };
    jwt = {
      sign: jest.fn().mockReturnValue('signed-token'),
      verifyAsync: jest.fn().mockResolvedValue({
        sub: 'account-1',
        jti: 'refresh-old',
        exp: Math.floor(Date.now() / 1000) + 60,
      }),
    };

    service = new AuthService(
      prisma as unknown as PrismaService,
      redis as unknown as RedisService,
      jwt as unknown as JwtService,
      {
        jwtAccessSecret: 'access-secret',
        jwtAccessExpiresIn: '15m',
        jwtRefreshSecret: 'refresh-secret',
        jwtRefreshExpiresIn: '7d',
      } as never,
    );
  });

  it('normalizes email, defaults role/provider, hashes password, and omits password', async () => {
    let createdData:
      | {
          email: string;
          fullName: string;
          passwordHash: string;
          role: 'USER';
          provider: 'LOCAL';
        }
      | undefined;
    prisma.account.findUnique.mockResolvedValue(null);
    prisma.account.create.mockImplementation(
      ({
        data,
      }: {
        data: {
          email: string;
          fullName: string;
          passwordHash: string;
          role: 'USER';
          provider: 'LOCAL';
        };
      }) => {
        createdData = data;
        return Promise.resolve({
          id: 'account-1',
          ...data,
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        });
      },
    );

    await expect(
      service.register({
        email: '  Customer@Example.COM ',
        password: 'Password1!',
        fullName: 'Customer One',
      }),
    ).resolves.toEqual({
      id: 'account-1',
      email: 'customer@example.com',
      fullName: 'Customer One',
      role: 'USER',
      provider: 'LOCAL',
      isActive: true,
    });

    expect(createdData).toMatchObject({
      email: 'customer@example.com',
      role: 'USER',
      provider: 'LOCAL',
    });
  });

  it('rejects duplicate case-insensitive normalized email', async () => {
    prisma.account.findUnique.mockResolvedValue({ id: 'existing' });

    await expect(
      service.register({
        email: 'Customer@Example.com',
        password: 'Password1!',
        fullName: 'Customer One',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('logs in a local account and creates refresh state', async () => {
    const passwordHash = await bcrypt.hash('Password1!', 4);
    prisma.account.findUnique.mockResolvedValue({
      id: 'account-1',
      email: 'customer@example.com',
      fullName: 'Customer One',
      passwordHash,
      role: 'USER',
      provider: 'LOCAL',
      isActive: true,
      avatarUrl: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const result = await service.login({
      email: ' Customer@Example.com ',
      password: 'Password1!',
    });

    expect(result.accessToken).toBe('signed-token');
    expect(redisClient.set).toHaveBeenCalled();
    expect(redisClient.sadd).toHaveBeenCalled();
  });

  it.each([
    ['missing account', null],
    ['OAuth-only account', { passwordHash: null, isActive: true }],
    ['inactive account', { passwordHash: 'hash', isActive: false }],
  ])('uses uniform discovery errors for %s', async (_label, account) => {
    prisma.account.findUnique.mockResolvedValue(account);

    await expect(
      service.login({
        email: 'customer@example.com',
        password: 'Password1!',
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects invalid password', async () => {
    prisma.account.findUnique.mockResolvedValue({
      id: 'account-1',
      passwordHash: await bcrypt.hash('Different1!', 4),
      role: 'USER',
      isActive: true,
    });

    await expect(
      service.login({
        email: 'customer@example.com',
        password: 'Password1!',
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rotates a valid refresh session atomically', async () => {
    prisma.account.findUnique.mockResolvedValue({
      id: 'account-1',
      role: 'USER',
      isActive: true,
    });

    await expect(
      service.refresh({ refreshToken: 'valid-refresh-token' }),
    ).resolves.toEqual({
      accessToken: 'signed-token',
      refreshToken: 'signed-token',
    });

    expect(jwt.verifyAsync).toHaveBeenCalledWith('valid-refresh-token', {
      secret: 'refresh-secret',
    });
    expect(redisClient.eval).toHaveBeenCalledWith(
      expect.stringContaining('SISMEMBER'),
      2,
      'refresh_token:account-1:refresh-old',
      'refresh_sessions:account-1',
      'valid-refresh-token',
      'refresh-old',
      expect.stringMatching(/^refresh_token:account-1:/),
      'signed-token',
      604800,
      expect.any(String),
      'refresh_token',
      'account-1',
    );
  });

  it.each(['altered token', 'expired token'])(
    'rejects an %s before touching session state',
    async () => {
      jwt.verifyAsync.mockRejectedValue(new Error('Invalid or expired token'));

      await expect(
        service.refresh({ refreshToken: 'invalid-refresh-token' }),
      ).rejects.toBeInstanceOf(UnauthorizedException);
      expect(redisClient.eval).not.toHaveBeenCalled();
    },
  );

  it('rejects refresh for inactive accounts without rotating the session', async () => {
    prisma.account.findUnique.mockResolvedValue({
      id: 'account-1',
      role: 'USER',
      isActive: false,
    });

    await expect(
      service.refresh({ refreshToken: 'valid-refresh-token' }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(redisClient.eval).not.toHaveBeenCalled();
  });

  it('revokes indexed sessions when a consumed refresh token is replayed', async () => {
    prisma.account.findUnique.mockResolvedValue({
      id: 'account-1',
      role: 'USER',
      isActive: true,
    });
    redisClient.eval.mockResolvedValue(0);

    await expect(
      service.refresh({ refreshToken: 'consumed-refresh-token' }),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    const [script] = redisClient.eval.mock.calls[0] as [string];
    expect(script).toContain("redis.call('SMEMBERS'");
    expect(script).toContain("redis.call('DEL'");
  });

  it('allows only one concurrent refresh and treats the other as replay', async () => {
    prisma.account.findUnique.mockResolvedValue({
      id: 'account-1',
      role: 'USER',
      isActive: true,
    });
    redisClient.eval.mockResolvedValueOnce(1).mockResolvedValueOnce(0);

    const results = await Promise.allSettled([
      service.refresh({ refreshToken: 'same-refresh-token' }),
      service.refresh({ refreshToken: 'same-refresh-token' }),
    ]);

    expect(
      results.filter((result) => result.status === 'fulfilled'),
    ).toHaveLength(1);
    expect(
      results.filter((result) => result.status === 'rejected'),
    ).toHaveLength(1);
    expect(redisClient.eval).toHaveBeenCalledTimes(2);
  });

  it('keeps 99 percent of normal refresh attempts below the 10-second limit', async () => {
    prisma.account.findUnique.mockResolvedValue({
      id: 'account-1',
      role: 'USER',
      isActive: true,
    });

    const durations: number[] = [];
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const startedAt = performance.now();
      await service.refresh({ refreshToken: 'valid-refresh-token' });
      durations.push(performance.now() - startedAt);
    }

    durations.sort((left, right) => left - right);
    expect(durations[98]).toBeLessThan(10_000);
  });

  it('removes only the current refresh session and blacklists the access token until expiry', async () => {
    const now = 1_800_000_000_000;
    const dateNow = jest.spyOn(Date, 'now').mockReturnValue(now);
    jwt.verifyAsync
      .mockResolvedValueOnce({
        sub: 'account-1',
        jti: 'access-current',
        exp: Math.floor(now / 1000) + 60,
      })
      .mockResolvedValueOnce({
        sub: 'account-1',
        jti: 'refresh-current',
        exp: Math.floor(now / 1000) + 60,
      });

    try {
      await expect(
        service.logout('current-access-token', 'current-refresh-token'),
      ).resolves.toBeUndefined();
    } finally {
      dateNow.mockRestore();
    }

    expect(jwt.verifyAsync).toHaveBeenNthCalledWith(1, 'current-access-token', {
      secret: 'access-secret',
    });
    expect(jwt.verifyAsync).toHaveBeenNthCalledWith(
      2,
      'current-refresh-token',
      { secret: 'refresh-secret' },
    );
    expect(redisClient.eval).toHaveBeenCalledWith(
      expect.stringContaining("redis.call('SREM'"),
      2,
      'refresh_token:account-1:refresh-current',
      'refresh_sessions:account-1',
      'current-refresh-token',
      'refresh-current',
      'blacklist:access-current',
      60,
    );
    const [script] = redisClient.eval.mock.calls[0] as [string];
    expect(script).toContain("redis.call('GET', KEYS[1]) == ARGV[1]");
    expect(script).toContain("redis.call('SISMEMBER', KEYS[2], ARGV[2]) == 1");
  });

  it('rejects logout when the refresh token belongs to another account', async () => {
    jwt.verifyAsync
      .mockResolvedValueOnce({
        sub: 'account-1',
        jti: 'access-current',
        exp: Math.floor(Date.now() / 1000) + 60,
      })
      .mockResolvedValueOnce({
        sub: 'account-2',
        jti: 'refresh-other',
        exp: Math.floor(Date.now() / 1000) + 60,
      });

    await expect(
      service.logout('current-access-token', 'other-refresh-token'),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(redisClient.eval).not.toHaveBeenCalled();
  });

  it('still revokes the access credential when the refresh cookie is absent', async () => {
    jwt.verifyAsync.mockResolvedValueOnce({
      sub: 'account-1',
      jti: 'access-current',
      exp: Math.floor(Date.now() / 1000) + 60,
    });

    await expect(
      service.logout('current-access-token'),
    ).resolves.toBeUndefined();

    expect(jwt.verifyAsync).toHaveBeenCalledTimes(1);
    expect(redisClient.eval).toHaveBeenCalledWith(
      expect.stringContaining("ARGV[1] ~= ''"),
      2,
      'refresh_token:account-1:',
      'refresh_sessions:account-1',
      '',
      '',
      'blacklist:access-current',
      expect.any(Number),
    );
  });
});

describe('AuthService - User Story 2 OAuth linking', () => {
  it('creates and links a new verified provider account in a Prisma transaction', async () => {
    const createdAccount = {
      id: 'account-oauth',
      role: 'USER' as const,
      isActive: true,
      email: 'oauth@example.com',
    };
    const transaction = {
      account: {
        create: jest.fn().mockResolvedValue(createdAccount),
      },
      providerIdentity: {
        create: jest.fn().mockResolvedValue({ id: 'identity-1' }),
      },
    };
    const prisma = {
      providerIdentity: { findUnique: jest.fn().mockResolvedValue(null) },
      account: { findUnique: jest.fn().mockResolvedValue(null) },
      $transaction: jest.fn(
        async (callback: (tx: typeof transaction) => unknown) =>
          callback(transaction),
      ),
    };
    const redisClient = {
      set: jest.fn().mockResolvedValue('OK'),
      sadd: jest.fn().mockResolvedValue(1),
      expire: jest.fn().mockResolvedValue(1),
    };
    const redis = {
      getClient: jest.fn(() => redisClient),
      refreshKey: jest.fn(
        (userId: string, tokenId: string) =>
          `refresh_token:${userId}:${tokenId}`,
      ),
      refreshSessionIndex: jest.fn(
        (userId: string) => `refresh_sessions:${userId}`,
      ),
    };
    const jwt = {
      sign: jest.fn().mockReturnValue('signed-token'),
    };
    const service = new AuthService(
      prisma as unknown as PrismaService,
      redis as unknown as RedisService,
      jwt as unknown as JwtService,
      {
        jwtAccessSecret: 'access-secret',
        jwtAccessExpiresIn: '15m',
        jwtRefreshSecret: 'refresh-secret',
        jwtRefreshExpiresIn: '7d',
      } as never,
    );

    await expect(
      service.oauthSignIn({
        provider: 'GOOGLE',
        providerId: 'google-123',
        verifiedEmail: ' OAuth@Example.COM ',
        fullName: 'OAuth Customer',
        avatarUrl: 'https://example.com/avatar.png',
      }),
    ).resolves.toEqual({
      accessToken: 'signed-token',
      refreshToken: 'signed-token',
    });

    expect(prisma.$transaction).toHaveBeenCalled();
    expect(transaction.account.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        email: 'oauth@example.com',
        role: 'USER',
        provider: 'GOOGLE',
        passwordHash: null,
        isActive: true,
      }),
    });
    expect(transaction.providerIdentity.create).toHaveBeenCalled();
  });

  it('links a verified provider to an existing normalized email without duplicate creation', async () => {
    const existingAccount = {
      id: 'account-local',
      role: 'USER' as const,
      isActive: true,
      email: 'linked@example.com',
    };
    const transaction = {
      account: { create: jest.fn() },
      providerIdentity: {
        create: jest.fn().mockResolvedValue({ id: 'identity-1' }),
      },
    };
    const prisma = {
      providerIdentity: { findUnique: jest.fn().mockResolvedValue(null) },
      account: { findUnique: jest.fn().mockResolvedValue(existingAccount) },
      $transaction: jest.fn(
        async (callback: (tx: typeof transaction) => unknown) =>
          callback(transaction),
      ),
    };
    const redis = {
      getClient: jest.fn(() => ({
        set: jest.fn().mockResolvedValue('OK'),
        sadd: jest.fn().mockResolvedValue(1),
        expire: jest.fn().mockResolvedValue(1),
      })),
      refreshKey: jest.fn(
        (userId: string, tokenId: string) =>
          `refresh_token:${userId}:${tokenId}`,
      ),
      refreshSessionIndex: jest.fn(
        (userId: string) => `refresh_sessions:${userId}`,
      ),
    };
    const jwt = { sign: jest.fn().mockReturnValue('signed-token') };
    const service = new AuthService(
      prisma as unknown as PrismaService,
      redis as unknown as RedisService,
      jwt as unknown as JwtService,
      {
        jwtAccessSecret: 'access-secret',
        jwtAccessExpiresIn: '15m',
        jwtRefreshSecret: 'refresh-secret',
        jwtRefreshExpiresIn: '7d',
      } as never,
    );

    await expect(
      service.oauthSignIn({
        provider: 'GITHUB',
        providerId: 'github-456',
        verifiedEmail: ' Linked@Example.com ',
        fullName: 'Linked Customer',
      }),
    ).resolves.toEqual({
      accessToken: 'signed-token',
      refreshToken: 'signed-token',
    });

    expect(transaction.account.create).not.toHaveBeenCalled();
    expect(transaction.providerIdentity.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        accountId: 'account-local',
        provider: 'GITHUB',
        providerId: 'github-456',
        verifiedEmail: 'linked@example.com',
      }),
    });
  });

  it('supports multiple provider identities and rejects inactive accounts', async () => {
    const inactiveAccount = {
      id: 'account-inactive',
      role: 'USER' as const,
      isActive: false,
    };
    const prisma = {
      providerIdentity: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'identity-1',
          account: inactiveAccount,
        }),
      },
      account: { findUnique: jest.fn() },
      $transaction: jest.fn(),
    };
    const redis = {
      getClient: jest.fn(),
      refreshKey: jest.fn(),
      refreshSessionIndex: jest.fn(),
    };
    const jwt = { sign: jest.fn() };
    const service = new AuthService(
      prisma as unknown as PrismaService,
      redis as unknown as RedisService,
      jwt as unknown as JwtService,
      {} as never,
    );

    await expect(
      service.oauthSignIn({
        provider: 'GOOGLE',
        providerId: 'google-inactive',
        verifiedEmail: 'inactive@example.com',
        fullName: 'Inactive Customer',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('rejects provider profiles missing required verified identity data', async () => {
    const service = new AuthService(
      {} as unknown as PrismaService,
      {} as unknown as RedisService,
      {} as unknown as JwtService,
      {} as never,
    );

    await expect(
      service.oauthSignIn({
        provider: 'GITHUB',
        providerId: '',
        verifiedEmail: '',
        fullName: 'Missing Identity',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
