import { Injectable, UnauthorizedException } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { Inject } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { Strategy } from 'passport-github2';
import type { Profile } from 'passport-github2';
import authConfig from '../../../config/auth.config';
import { OAuthProfile } from '../auth.service';

@Injectable()
export class GithubStrategy extends PassportStrategy(Strategy, 'github') {
  constructor(
    @Inject(authConfig.KEY)
    config: ConfigType<typeof authConfig>,
  ) {
    super({
      clientID: config.githubClientId,
      clientSecret: config.githubClientSecret,
      callbackURL: config.githubCallbackUrl,
      scope: ['user:email'],
    });
  }

  async validate(
    _accessToken: string,
    _refreshToken: string,
    profile: Profile,
  ): Promise<OAuthProfile> {
    const email = (
      profile.emails as
        | Array<{ value: string; verified?: boolean }>
        | undefined
    )?.find((entry) => entry.verified === true);
    const verifiedEmail = email?.value;

    if (!profile.id || !verifiedEmail) {
      throw new UnauthorizedException(
        'GitHub sign-in requires a verified email and profile identifier',
      );
    }

    return {
      provider: 'GITHUB',
      providerId: profile.id,
      verifiedEmail,
      fullName: profile.displayName || profile.username || 'GitHub User',
      avatarUrl: profile.photos?.[0]?.value,
    };
  }
}
