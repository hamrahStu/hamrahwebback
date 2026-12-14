import { ForbiddenException, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RolesGuard, Roles } from './roles.js';

function ctx(user: unknown, handler: () => void): ExecutionContext {
  return {
    getHandler: () => handler,
    getClass: () => class {},
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
  } as unknown as ExecutionContext;
}

describe('RolesGuard', () => {
  class Ctrl {
    @Roles('admin') adminOnly() {}
    open() {}
  }
  const guard = new RolesGuard(new Reflector());
  // Metadata lives on the real method function, so fetch the handlers from the prototype.
  const proto = {
    adminOnly: Reflect.get(Ctrl.prototype, 'adminOnly') as () => void,
    open: Reflect.get(Ctrl.prototype, 'open') as () => void,
  };

  it('lets admins into admin routes', () => {
    expect(guard.canActivate(ctx({ role: 'admin' }, proto.adminOnly))).toBe(true);
  });
  it('blocks students from admin routes', () => {
    expect(() => guard.canActivate(ctx({ role: 'student' }, proto.adminOnly))).toThrow(ForbiddenException);
  });
  it('does not restrict routes without @Roles', () => {
    expect(guard.canActivate(ctx({ role: 'student' }, proto.open))).toBe(true);
  });
});
