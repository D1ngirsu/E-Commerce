import {
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';

jest.mock('@nestjs/config', () => ({
  registerAs: () => ({ KEY: 'AUTH_CONFIG' }),
}));

jest.mock('@nestjs/passport', () => ({
  PassportStrategy: () => class {},
}));

jest.mock('passport-jwt', () => ({
  ExtractJwt: { fromAuthHeaderAsBearerToken: () => jest.fn() },
  Strategy: class {},
}));

jest.mock('../../../infrastructure/prisma/prisma.service', () => ({
  PrismaService: class {},
}));

jest.mock('../../../infrastructure/redis/redis.service', () => ({
  RedisService: class {},
}));

import { JwtStrategy } from './jwt.strategy';

describe('JwtStrategy', () => {
  let strategy: JwtStrategy;
  const account = {
    findUnique: jest.fn(),
  };
  const exists = jest.fn();
  const prisma = { account };
  const redis = {
    getClient: () => ({ exists }),
    blacklistKey: (jti: string) => `blacklist:${jti}`,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    strategy = new JwtStrategy(
      { jwtAccessSecret: 'access-secret' } as never,
      prisma as never,
      redis as never,
    );
    exists.mockResolvedValue(0);
    account.findUnique.mockResolvedValue({
      id: 'account-1',
      role: 'USER',
      isActive: true,
    });
  });

  it('rejects blacklisted access credentials before looking up the account', async () => {
    exists.mockResolvedValue(1);

    await expect(
      strategy.validate({
        sub: 'account-1',
        jti: 'revoked-access',
        role: 'USER',
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    expect(exists).toHaveBeenCalledWith('blacklist:revoked-access');
    expect(account.findUnique).not.toHaveBeenCalled();
  });

  it('fails closed when the blacklist cannot be checked', async () => {
    exists.mockRejectedValue(new Error('Redis unavailable'));

    await expect(
      strategy.validate({
        sub: 'account-1',
        jti: 'access-token',
        role: 'USER',
      }),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);

    expect(account.findUnique).not.toHaveBeenCalled();
  });

  it('rejects access credentials issued to deactivated accounts', async () => {
    account.findUnique.mockResolvedValue({
      id: 'account-1',
      role: 'USER',
      isActive: false,
    });

    await expect(
      strategy.validate({
        sub: 'account-1',
        jti: 'access-token',
        role: 'USER',
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
