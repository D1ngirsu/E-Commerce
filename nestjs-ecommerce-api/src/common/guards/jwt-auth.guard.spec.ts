jest.mock('@nestjs/passport', () => ({
  AuthGuard: () =>
    class {
      canActivate(context: ExecutionContext) {
        const request = context.switchToHttp().getRequest();
        const token = request.headers?.authorization?.replace(/^Bearer\s+/i, '');
        if (!token || token === 'invalid-token') {
          throw new UnauthorizedException('Access credential required');
        }
        request.user = { role: 'USER' };
        return true;
      }
    },
}));

import {
  ExecutionContext,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtAuthGuard } from './jwt-auth.guard';

describe('JwtAuthGuard', () => {
  let reflector: Reflector;
  let guard: JwtAuthGuard;

  beforeEach(() => {
    reflector = new Reflector();
    guard = new JwtAuthGuard(reflector);
  });

  const contextFor = (authorization?: string, publicRoute = false) =>
    ({
      getHandler: () => ({ handler: true }),
      getClass: () => ({ controller: true }),
      switchToHttp: () => ({
        getRequest: () => ({
          headers: authorization ? { authorization } : {},
          user: undefined,
        }),
      }),
    }) as unknown as ExecutionContext;

  it('allows public routes without an access token', () => {
    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(true);
    expect(guard.canActivate(contextFor())).toBe(true);
  });

  it('rejects missing JWT credentials', () => {
    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);
    expect(() => guard.canActivate(contextFor())).toThrow(UnauthorizedException);
  });

  it('rejects invalid JWT credentials', () => {
    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);
    expect(() =>
      guard.canActivate(contextFor('Bearer invalid-token')),
    ).toThrow(UnauthorizedException);
  });

  it('allows a valid JWT credential', () => {
    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);
    expect(guard.canActivate(contextFor('Bearer valid-token'))).toBe(true);
  });
});
