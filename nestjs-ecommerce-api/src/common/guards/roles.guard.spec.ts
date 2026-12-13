import {
  ExecutionContext,
  ForbiddenException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RolesGuard } from './roles.guard';
import { AccountRole } from '../decorators/roles.decorator';

describe('RolesGuard', () => {
  let reflector: Reflector;
  let guard: RolesGuard;

  beforeEach(() => {
    reflector = new Reflector();
    guard = new RolesGuard(reflector);
  });

  const contextFor = (role?: AccountRole) =>
    ({
      getHandler: () => ({ handler: true }),
      getClass: () => ({ controller: true }),
      switchToHttp: () => ({
        getRequest: () => ({ user: role ? { role } : undefined }),
      }),
    }) as unknown as ExecutionContext;

  it('allows routes with no role metadata', () => {
    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(undefined);
    expect(guard.canActivate(contextFor())).toBe(true);
  });

  it('allows USER and ADMIN when their roles are authorized', () => {
    jest
      .spyOn(reflector, 'getAllAndOverride')
      .mockReturnValue(['USER', 'ADMIN']);

    expect(guard.canActivate(contextFor('USER'))).toBe(true);
    expect(guard.canActivate(contextFor('ADMIN'))).toBe(true);
  });

  it('denies USER from an ADMIN-only route', () => {
    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(['ADMIN']);

    expect(() => guard.canActivate(contextFor('USER'))).toThrow(
      ForbiddenException,
    );
  });

  it('denies missing role metadata', () => {
    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(['USER']);

    expect(() => guard.canActivate(contextFor())).toThrow(ForbiddenException);
  });

  it('keeps at least 95 percent of protected decisions below 10 milliseconds', () => {
    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(['ADMIN']);
    const durations: number[] = [];

    for (let attempt = 0; attempt < 100; attempt += 1) {
      const startedAt = performance.now();
      try {
        guard.canActivate(contextFor(attempt % 2 ? 'USER' : 'ADMIN'));
      } catch {
        // Rejected decisions are part of the measured authorization path.
      }
      durations.push(performance.now() - startedAt);
    }

    durations.sort((left, right) => left - right);
    expect(durations[94]).toBeLessThan(10);
  });
});
