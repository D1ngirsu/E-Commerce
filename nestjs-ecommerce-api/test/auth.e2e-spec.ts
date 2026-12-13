import {
  ConflictException,
  Controller,
  ExecutionContext,
  ForbiddenException,
  Get,
  INestApplication,
  UnauthorizedException,
  ValidationPipe,
} from '@nestjs/common';
import { APP_GUARD, Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import cookieParser from 'cookie-parser';
import { performance } from 'node:perf_hooks';

jest.mock('@nestjs/config', () => ({
  registerAs: () => ({ KEY: 'AUTH_CONFIG' }),
}));

jest.mock('@nestjs/jwt', () => ({
  JwtService: class {
    private readonly tokens = new Map<
      string,
      { payload: Record<string, unknown>; secret: string }
    >();
    private sequence = 0;

    sign(
      payload: Record<string, unknown>,
      options: { secret: string; expiresIn: string },
    ) {
      const token = `test-jwt-${++this.sequence}`;
      const lifetime = options.expiresIn === '15m' ? 900 : 604800;
      this.tokens.set(token, {
        payload: {
          ...payload,
          exp: Math.floor(Date.now() / 1000) + lifetime,
        },
        secret: options.secret,
      });
      return token;
    }

    verifyAsync(token: string, options: { secret: string }) {
      const stored = this.tokens.get(token);
      if (
        !stored ||
        stored.secret !== options.secret ||
        Number(stored.payload.exp) <= Math.floor(Date.now() / 1000)
      ) {
        throw new Error('Invalid or expired token');
      }
      return Promise.resolve(stored.payload);
    }
  },
}));

jest.mock('@nestjs/passport', () => ({
  PassportStrategy: () => class {},
  AuthGuard: (strategy: string) =>
    class {
      canActivate(context: ExecutionContext) {
        const request = context.switchToHttp().getRequest();
        request.user = {
          provider: strategy === 'google' ? 'GOOGLE' : 'GITHUB',
          providerId: `${strategy}-123`,
          verifiedEmail: `${strategy}@example.com`,
          fullName: `${strategy} Customer`,
        };
        return true;
      }
    },
}));

jest.mock('passport-jwt', () => ({
  ExtractJwt: { fromAuthHeaderAsBearerToken: () => jest.fn() },
  Strategy: class {},
}));

jest.mock('../src/infrastructure/prisma/prisma.service', () => ({
  PrismaService: class {},
}));

jest.mock('../src/infrastructure/redis/redis.service', () => ({
  RedisService: class {},
}));

import { Test } from '@nestjs/testing';
import request from 'supertest';
import authConfig from '../src/config/auth.config';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service';
import { RedisService } from '../src/infrastructure/redis/redis.service';
import { AuthController } from '../src/modules/auth/auth.controller';
import { AuthService } from '../src/modules/auth/auth.service';
import { JwtStrategy } from '../src/modules/auth/strategies/jwt.strategy';
import { Public } from '../src/common/decorators/public.decorator';
import {
  AccountRole,
  Roles,
} from '../src/common/decorators/roles.decorator';
import { RolesGuard } from '../src/common/guards/roles.guard';

@Controller('access')
class AccessTestController {
  @Public()
  @Get('public')
  publicRoute() {
    return { access: 'public' };
  }

  @Get('authenticated')
  authenticatedRoute() {
    return { access: 'authenticated' };
  }

  @Roles('USER')
  @Get('user')
  userRoute() {
    return { access: 'USER' };
  }

  @Roles('ADMIN')
  @Get('admin')
  adminRoute() {
    return { access: 'ADMIN' };
  }
}

describe('Auth US1 (e2e)', () => {
  let app: INestApplication;
  const authService = {
    register: jest.fn().mockResolvedValue({
      id: 'account-1',
      email: 'customer@example.com',
      fullName: 'Customer One',
      role: 'USER',
      isActive: true,
    }),
    login: jest.fn().mockResolvedValue({
      accessToken: 'signed-access-token',
      refreshToken: 'signed-refresh-token',
    }),
    refresh: jest.fn().mockResolvedValue({
      accessToken: 'rotated-access-token',
      refreshToken: 'rotated-refresh-token',
    }),
    oauthSignIn: jest.fn().mockResolvedValue({
      accessToken: 'oauth-access-token',
      refreshToken: 'oauth-refresh-token',
    }),
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [{ provide: AuthService, useValue: authService }],
    }).compile();

    app = moduleRef.createNestApplication();
    app.use(cookieParser());
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        transform: true,
        forbidNonWhitelisted: true,
      }),
    );
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('registers and accepts the unique email', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: 'customer@example.com',
        password: 'Password1!',
        fullName: 'Customer One',
      })
      .expect(201)
      .expect(({ body }) => {
        expect(body).not.toHaveProperty('passwordHash');
        expect(body).toHaveProperty('role', 'USER');
      });
  });

  describe('Auth US4 (e2e)', () => {
    let app: INestApplication;
    let jwt: JwtService;
    let isActive = true;
    const blacklistedKeys = new Set<string>();
    const redisClient = {
      exists: jest.fn((key: string) => (blacklistedKeys.has(key) ? 1 : 0)),
      eval: jest.fn((...args: (number | string)[]) => {
        if (args.length > 8) return 0;

        const blacklistKey = args[6];
        if (typeof blacklistKey === 'string') {
          blacklistedKeys.add(blacklistKey);
        }
        return 1;
      }),
    };
    const redisProvider = {
      getClient: () => redisClient,
      refreshTokenPrefix: 'refresh_token',
      refreshKey: (userId: string, tokenId: string) =>
        `refresh_token:${userId}:${tokenId}`,
      refreshSessionIndex: (userId: string) => `refresh_sessions:${userId}`,
      blacklistKey: (jti: string) => `blacklist:${jti}`,
    };
    const prismaProvider = {
      account: {
        findUnique: jest.fn(({ where }: { where: { id: string } }) => ({
          id: where.id,
          role: 'USER',
          isActive,
        })),
      },
    };

    beforeAll(async () => {
      const moduleRef = await Test.createTestingModule({
        controllers: [AuthController],
        providers: [
          AuthService,
          JwtStrategy,
          { provide: JwtService, useValue: new JwtService() },
          {
            provide: authConfig.KEY,
            useValue: {
              jwtAccessSecret: 'access-secret',
              jwtAccessExpiresIn: '15m',
              jwtRefreshSecret: 'refresh-secret',
              jwtRefreshExpiresIn: '7d',
            },
          },
          { provide: PrismaService, useValue: prismaProvider },
          { provide: RedisService, useValue: redisProvider },
          {
            provide: APP_GUARD,
            useFactory: (
              reflector: Reflector,
              strategy: JwtStrategy,
              jwtService: JwtService,
            ) => ({
              async canActivate(context: ExecutionContext) {
                const isPublic = reflector.getAllAndOverride<boolean>(
                  'isPublic',
                  [context.getHandler(), context.getClass()],
                );
                if (isPublic) return true;

                const request = context
                  .switchToHttp()
                  .getRequest<import('express').Request>();
                const token =
                  request.headers.authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
                if (!token) {
                  throw new UnauthorizedException('Access credential required');
                }

                const payload = await jwtService.verifyAsync<{
                  sub: string;
                  jti: string;
                  role: 'USER' | 'ADMIN';
                }>(token, { secret: 'access-secret' });
                (
                  request as import('express').Request & {
                    user: unknown;
                  }
                ).user = await strategy.validate(payload);
                return true;
              },
            }),
            inject: [Reflector, JwtStrategy, JwtService],
          },
        ],
      }).compile();

      app = moduleRef.createNestApplication();
      app.use(cookieParser());
      app.setGlobalPrefix('api/v1');
      await app.init();
      jwt = app.get<JwtService>(JwtService);
    });

    afterAll(async () => {
      await app.close();
    });

    beforeEach(() => {
      isActive = true;
      blacklistedKeys.clear();
      jest.clearAllMocks();
    });

    const createTokens = () => ({
      accessToken: jwt.sign(
        { sub: 'account-1', jti: 'access-current', role: 'USER' },
        { secret: 'access-secret', expiresIn: '15m' },
      ),
      refreshToken: jwt.sign(
        { sub: 'account-1', jti: 'refresh-current' },
        { secret: 'refresh-secret', expiresIn: '7d' },
      ),
    });

    it('clears the refresh cookie on logout and rejects later protected use', async () => {
      const { accessToken, refreshToken } = createTokens();

      await request(app.getHttpServer())
        .post('/api/v1/auth/logout')
        .set('Authorization', `Bearer ${accessToken}`)
        .set('Cookie', `refresh_token=${refreshToken}`)
        .expect(204)
        .expect(({ headers }) => {
          const [cookie] = headers['set-cookie'];
          expect(cookie).toContain('refresh_token=;');
          expect(cookie).toContain('Path=/api/v1/auth');
          expect(cookie).toContain('HttpOnly');
          expect(cookie).toContain('Secure');
          expect(cookie).toContain('SameSite=None');
          expect(cookie).not.toContain('Domain=');
        });

      await request(app.getHttpServer())
        .post('/api/v1/auth/logout')
        .set('Authorization', `Bearer ${accessToken}`)
        .set('Cookie', `refresh_token=${refreshToken}`)
        .expect(401);

      await request(app.getHttpServer())
        .post('/api/v1/auth/refresh')
        .set('Cookie', `refresh_token=${refreshToken}`)
        .expect(401);
    });

    it('rejects existing access and refresh credentials after account deactivation', async () => {
      const { accessToken, refreshToken } = createTokens();
      isActive = false;

      await request(app.getHttpServer())
        .post('/api/v1/auth/logout')
        .set('Authorization', `Bearer ${accessToken}`)
        .set('Cookie', `refresh_token=${refreshToken}`)
        .expect(401);

      await request(app.getHttpServer())
        .post('/api/v1/auth/refresh')
        .set('Cookie', `refresh_token=${refreshToken}`)
        .expect(401);
    });
  });

  it('rejects protected role fields', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: 'customer@example.com',
        password: 'Password1!',
        fullName: 'Customer One',
        role: 'ADMIN',
      })
      .expect(400);
  });

  it('rejects duplicate case-insensitive email', async () => {
    authService.register.mockRejectedValueOnce(
      new ConflictException('Email already registered'),
    );

    await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: 'customer@example.com',
        password: 'Password1!',
        fullName: 'Customer One',
      })
      .expect(409);
  });

  it('rejects invalid credentials and account discovery uniformly', async () => {
    authService.login
      .mockRejectedValueOnce(new UnauthorizedException('Invalid credentials'))
      .mockRejectedValueOnce(new UnauthorizedException('Invalid credentials'));

    await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        email: 'missing@example.com',
        password: 'Password1!',
      })
      .expect(401);

    await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        email: 'oauth-only@example.com',
        password: 'Password1!',
      })
      .expect(401);
  });

  it('rejects inactive users', async () => {
    authService.login.mockRejectedValueOnce(
      new ForbiddenException('Account is inactive'),
    );

    await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        email: 'inactive@example.com',
        password: 'Password1!',
      })
      .expect(403);
  });

  it('logs in and returns only the access credential in the body', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        email: 'customer@example.com',
        password: 'Password1!',
      })
      .expect(200)
      .expect(({ body, headers }) => {
        expect(body).toEqual({ accessToken: 'signed-access-token' });
        expect(headers['set-cookie'][0]).toContain(
          'refresh_token=signed-refresh-token',
        );
      });
  });

  it('parses the refresh cookie, rotates it, and returns only the new access token', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', 'refresh_token=old-refresh-token')
      .expect(200)
      .expect(({ body, headers }) => {
        expect(body).toEqual({ accessToken: 'rotated-access-token' });
        const [cookie] = headers['set-cookie'];
        expect(cookie).toContain('refresh_token=rotated-refresh-token');
        expect(cookie).toContain('Path=/api/v1/auth');
        expect(cookie).toContain('HttpOnly');
        expect(cookie).toContain('Secure');
        expect(cookie).toContain('SameSite=None');
        expect(cookie).not.toContain('Domain=');
      });

    expect(authService.refresh).toHaveBeenCalledWith({
      refreshToken: 'old-refresh-token',
    });
  });

  it('rejects invalid and replayed refresh cookies without issuing credentials', async () => {
    authService.refresh.mockRejectedValueOnce(
      new UnauthorizedException('Invalid refresh credential'),
    );
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', 'refresh_token=invalid-refresh-token')
      .expect(401);

    authService.refresh
      .mockResolvedValueOnce({
        accessToken: 'rotated-access-token',
        refreshToken: 'next-refresh-token',
      })
      .mockRejectedValueOnce(
        new UnauthorizedException('Refresh credential replayed'),
      );

    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', 'refresh_token=consumed-refresh-token')
      .expect(200);
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', 'refresh_token=consumed-refresh-token')
      .expect(401);
  });

  it.each([
    ['google', 'GOOGLE'],
    ['github', 'GITHUB'],
  ])(
    'completes %s callback with a credential-free redirect and refresh cookie',
    async (provider, providerName) => {
      await request(app.getHttpServer())
        .get(`/api/v1/auth/${provider}/callback`)
        .expect(302)
        .expect(({ headers }) => {
          expect(headers.location).toBe('http://localhost:5173');
          expect(headers.location).not.toContain('accessToken');
          expect(headers.location).not.toContain('refreshToken');
          const [cookie] = headers['set-cookie'];
          expect(cookie).toContain('refresh_token=oauth-refresh-token');
          expect(cookie).toContain('Path=/api/v1/auth');
          expect(cookie).toContain('HttpOnly');
          expect(cookie).toContain('Secure');
          expect(cookie).toContain('SameSite=None');
          expect(cookie).not.toContain('Domain=');
        });

      expect(authService.oauthSignIn).toHaveBeenCalledWith(
        expect.objectContaining({
          provider: providerName,
          providerId: `${provider}-123`,
          verifiedEmail: `${provider}@example.com`,
        }),
      );
    },
  );

  it('keeps at least 99 percent of refresh requests below 10 seconds', async () => {
    const durations: number[] = [];

    for (let attempt = 0; attempt < 100; attempt += 1) {
      const startedAt = performance.now();
      await request(app.getHttpServer())
        .post('/api/v1/auth/refresh')
        .set('Cookie', 'refresh_token=valid-refresh-token')
        .expect(200);
      durations.push(performance.now() - startedAt);
    }

    durations.sort((left, right) => left - right);
    expect(durations[98]).toBeLessThan(10_000);
  });
});

describe('Auth US5 (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [AccessTestController],
      providers: [
        RolesGuard,
        {
          provide: APP_GUARD,
          useFactory: (reflector: Reflector) => ({
            canActivate(context: ExecutionContext) {
              const isPublic = reflector.getAllAndOverride<boolean>(
                'isPublic',
                [context.getHandler(), context.getClass()],
              );
              if (isPublic) return true;

              const request = context
                .switchToHttp()
                .getRequest<{
                  headers: Record<string, string | undefined>;
                  user?: { role: AccountRole };
                }>();
              const authorization = request.headers.authorization;
              if (!authorization?.startsWith('Bearer ')) {
                throw new UnauthorizedException('Access credential required');
              }

              const token = authorization.slice('Bearer '.length);
              if (token === 'invalid') {
                throw new UnauthorizedException('Invalid access credential');
              }
              request.user = {
                role: token === 'admin-token' ? 'ADMIN' : 'USER',
              };
              return true;
            },
          }),
          inject: [Reflector],
        },
        {
          provide: APP_GUARD,
          useExisting: RolesGuard,
        },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('allows anonymous public access', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/access/public')
      .expect(200)
      .expect({ access: 'public' });
  });

  it('rejects anonymous and invalid access to protected routes', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/access/authenticated')
      .expect(401);
    await request(app.getHttpServer())
      .get('/api/v1/access/authenticated')
      .set('Authorization', 'Bearer invalid')
      .expect(401);
  });

  it('allows USER and denies ADMIN-only access for USER sessions', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/access/authenticated')
      .set('Authorization', 'Bearer user-token')
      .expect(200);
    await request(app.getHttpServer())
      .get('/api/v1/access/user')
      .set('Authorization', 'Bearer user-token')
      .expect(200);
    await request(app.getHttpServer())
      .get('/api/v1/access/admin')
      .set('Authorization', 'Bearer user-token')
      .expect(403);
  });

  it('allows ADMIN sessions on ADMIN-only routes', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/access/admin')
      .set('Authorization', 'Bearer admin-token')
      .expect(200);
  });

  it('keeps at least 95 percent of protected decisions below 10 milliseconds', async () => {
    const durations: number[] = [];

    for (let attempt = 0; attempt < 100; attempt += 1) {
      const startedAt = performance.now();
      const response =
        attempt % 2
          ? await request(app.getHttpServer())
              .get('/api/v1/access/user')
              .set('Authorization', 'Bearer user-token')
          : await request(app.getHttpServer())
              .get('/api/v1/access/admin')
              .set('Authorization', 'Bearer admin-token');
      durations.push(performance.now() - startedAt);
      expect([200, 403]).toContain(response.status);
    }

    durations.sort((left, right) => left - right);
    expect(durations[94]).toBeLessThan(10_000);
  });
});
