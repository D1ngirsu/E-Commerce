import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Optional,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import {
  ApiBearerAuth,
  ApiCookieAuth,
  ApiNoContentResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { Public } from '../../common/decorators/public.decorator';
import { REFRESH_COOKIE_NAME, REFRESH_COOKIE_OPTIONS } from './auth.constants';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { RefreshDto } from './dto/refresh.dto';
import authConfig from '../../config/auth.config';
import type { ConfigType } from '@nestjs/config';
import { Inject } from '@nestjs/common';
import { OAuthProfile } from './auth.service';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    @Inject(authConfig.KEY)
    @Optional()
    private readonly config: ConfigType<typeof authConfig>,
  ) {}

  @Public()
  @Post('register')
  @ApiOperation({ summary: 'Register a local customer' })
  register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiCookieAuth('refresh_token')
  @ApiOperation({ summary: 'Sign in with email and password' })
  async login(
    @Body() dto: LoginDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    const session = await this.authService.login(dto);
    response.cookie(
      REFRESH_COOKIE_NAME,
      session.refreshToken,
      REFRESH_COOKIE_OPTIONS,
    );
    return { accessToken: session.accessToken };
  }

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiCookieAuth(REFRESH_COOKIE_NAME)
  @ApiOperation({ summary: 'Rotate the refresh session' })
  async refresh(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const cookieRequest = request as Omit<Request, 'cookies'> & {
      cookies?: Record<string, string>;
    };
    const dto: RefreshDto = {
      refreshToken: cookieRequest.cookies?.[REFRESH_COOKIE_NAME],
    };
    const session = await this.authService.refresh(dto);
    response.cookie(
      REFRESH_COOKIE_NAME,
      session.refreshToken,
      REFRESH_COOKIE_OPTIONS,
    );
    return { accessToken: session.accessToken };
  }

  @Public()
  @Get('google')
  @UseGuards(AuthGuard('google'))
  googleStart(): void {}

  @Public()
  @Get('google/callback')
  @UseGuards(AuthGuard('google'))
  async googleCallback(
    @Req() request: Request,
    @Res() response: Response,
  ): Promise<void> {
    const profile = (
      request as Request & { user: OAuthProfile }
    ).user;
    await this.finishOAuthCallback(profile, response);
  }

  @Public()
  @Get('github')
  @UseGuards(AuthGuard('github'))
  githubStart(): void {}

  @Public()
  @Get('github/callback')
  @UseGuards(AuthGuard('github'))
  async githubCallback(
    @Req() request: Request,
    @Res() response: Response,
  ): Promise<void> {
    const profile = (
      request as Request & { user: OAuthProfile }
    ).user;
    await this.finishOAuthCallback(profile, response);
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiBearerAuth()
  @ApiCookieAuth(REFRESH_COOKIE_NAME)
  @ApiNoContentResponse({ description: 'Current refresh and access sessions revoked' })
  @ApiUnauthorizedResponse({ description: 'Access credential missing or invalid' })
  @ApiOperation({ summary: 'Revoke the current session' })
  async logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    const cookieRequest = request as Omit<Request, 'cookies'> & {
      cookies?: Record<string, string>;
    };
    const accessToken =
      request.headers.authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
    await this.authService.logout(
      accessToken ?? '',
      cookieRequest.cookies?.[REFRESH_COOKIE_NAME] ?? '',
    );
    response.clearCookie(REFRESH_COOKIE_NAME, {
      ...REFRESH_COOKIE_OPTIONS,
      maxAge: undefined,
    });
  }

  private async finishOAuthCallback(
    profile: OAuthProfile,
    response: Response,
  ): Promise<void> {
    const session = await this.authService.oauthSignIn(profile);
    response.cookie(
      REFRESH_COOKIE_NAME,
      session.refreshToken,
      REFRESH_COOKIE_OPTIONS,
    );
    response.redirect(
      this.config?.frontendOrigin ??
        process.env.FRONTEND_ORIGIN ??
        'http://localhost:5173',
    );
  }
}
