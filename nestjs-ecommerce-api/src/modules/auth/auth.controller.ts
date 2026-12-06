import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCookieAuth,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { Public } from '../../common/decorators/public.decorator';
import { REFRESH_COOKIE_NAME, REFRESH_COOKIE_OPTIONS } from './auth.constants';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { RefreshDto } from './dto/refresh.dto';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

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

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiBearerAuth()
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
}
