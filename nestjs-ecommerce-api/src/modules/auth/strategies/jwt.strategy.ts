import {
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { Inject } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import authConfig from '../../../config/auth.config';
import { PrismaService } from '../../../infrastructure/prisma/prisma.service';
import { RedisService } from '../../../infrastructure/redis/redis.service';

interface AccessPayload {
  sub: string;
  jti: string;
  role: 'USER' | 'ADMIN';
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(
    @Inject(authConfig.KEY)
    config: ConfigType<typeof authConfig>,
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: config.jwtAccessSecret,
    });
  }

  async validate(payload: AccessPayload) {
    let blacklisted: number;
    try {
      blacklisted = await this.redis
        .getClient()
        .exists(this.redis.blacklistKey(payload.jti));
    } catch (error) {
      throw new ServiceUnavailableException(
        'Access credential revocation check unavailable',
        { cause: error },
      );
    }
    if (blacklisted)
      throw new UnauthorizedException('Access credential revoked');

    const account = await this.prisma.account.findUnique({
      where: { id: payload.sub },
      select: { id: true, role: true, isActive: true },
    });
    if (!account?.isActive) {
      throw new UnauthorizedException('Account is inactive');
    }

    return {
      id: account.id,
      sub: account.id,
      role: account.role,
    };
  }
}
