import { Injectable, UnauthorizedException } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { Inject } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { Strategy } from 'passport-google-oauth20';
import type { Profile } from 'passport-google-oauth20';
import authConfig from '../../../config/auth.config';
import { OAuthProfile } from '../auth.service';

@Injectable()
export class GoogleStrategy extends PassportStrategy(Strategy, 'google') {
  constructor(
    @Inject(authConfig.KEY)
    config: ConfigType<typeof authConfig>,
  ) {
    super({
      clientID: config.googleClientId,
      clientSecret: config.googleClientSecret,
      callbackURL: config.googleCallbackUrl,
      scope: ['email', 'profile'],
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
    const emailVerified =
      email !== undefined ||
      (profile as Profile & { _json?: { email_verified?: boolean } })._json
        ?.email_verified === true;
    const verifiedEmail = email?.value ?? (profile as Profile & { emails?: { value: string }[] }).emails?.[0]?.value;

    if (!profile.id || !emailVerified || !verifiedEmail) {
      throw new UnauthorizedException(
        'Google sign-in requires a verified email and profile identifier',
      );
    }

    return {
      provider: 'GOOGLE',
      providerId: profile.id,
      verifiedEmail,
      fullName: profile.displayName || 'Google User',
      avatarUrl: profile.photos?.[0]?.value,
    };
  }
}
