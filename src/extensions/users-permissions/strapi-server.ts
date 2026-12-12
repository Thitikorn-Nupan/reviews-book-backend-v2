import { errors } from '@strapi/utils';

export default (plugin: any) => {
  plugin.contentTypes.user.schema.attributes.legacyId = {
    type: 'integer',
    unique: true,
    private: true,
    min: 1,
  };
  // The stock sanitizer removes the role relation without role-list permissions.
  // Expose only this authenticated user's role label/type, never role permissions.
  const me = plugin.controllers.user.me;
  plugin.controllers.user.me = async (ctx: any) => {
    await me(ctx);
    const role = ctx.state.user?.role;
    if (ctx.status < 400 && ctx.body && role) {
      ctx.body = { ...ctx.body, role: { type: role.type, name: role.name } };
    }
  };
  // Access tokens last one day, so also verify their backing session on every request.
  // Follow refresh rotations so older tabs remain valid until this login is revoked.
  const createJwt = plugin.services.jwt;
  plugin.services.jwt = (dependencies: any) => {
    const service = createJwt(dependencies);
    const verify = service.verify;
    const { strapi } = dependencies;
    service.verify = async (token: string) => {
      const payload = await verify.call(service, token);
      if (
        strapi.config.get('plugin::users-permissions.jwtManagement') !==
        'refresh'
      )
        return payload;
      const sessions = await strapi.db.query('admin::session').findMany({
        where: { userId: String(payload.id), origin: 'users-permissions' },
        select: [
          'sessionId',
          'childId',
          'status',
          'expiresAt',
          'absoluteExpiresAt',
        ],
      });
      const byId = new Map<string, any>(
        sessions.map((session: any) => [session.sessionId, session]),
      );
      const visited = new Set<string>();
      let sessionId = payload.sessionId;
      const now = Date.now();
      while (sessionId && !visited.has(sessionId)) {
        visited.add(sessionId);
        const session = byId.get(sessionId);
        if (
          !session ||
          new Date(session.expiresAt).getTime() <= now ||
          (session.absoluteExpiresAt &&
            new Date(session.absoluteExpiresAt).getTime() <= now)
        )
          break;
        if (session.status === 'active') return payload;
        if (session.status !== 'rotated') break;
        sessionId = session.childId;
      }
      throw new Error('Invalid token.');
    };
    return service;
  };
  const createAuth = plugin.controllers.auth;
  plugin.controllers.auth = (dependencies: any) => {
    const auth =
      typeof createAuth === 'function' ? createAuth(dependencies) : createAuth;
    const { strapi } = dependencies;
    const register = auth.register;
    auth.register = async (ctx: any) => {
      const body = ctx.request.body;
      if (typeof body?.username === 'string') {
        body.username = body.username.trim();
        if (!/^[\p{L}\p{N}_.-]{3,40}$/u.test(body.username)) {
          throw new errors.ValidationError(
            'Username must be 3-40 letters, numbers, dots, underscores or hyphens',
          );
        }
      }
      if (typeof body?.email === 'string')
        body.email = body.email.trim().toLowerCase();
      return register(ctx);
    };
    // Strapi 5.61 returns refresh tokens in JSON on these flows even in HttpOnly mode.
    for (const action of ['register', 'changePassword', 'resetPassword']) {
      const controller = auth[action];
      auth[action] = async (ctx: any) => {
        await controller(ctx);
        const sessions = strapi.config.get(
          'plugin::users-permissions.sessions',
        ) as any;
        if (sessions?.httpOnly && ctx.body?.refreshToken) {
          const cookie = sessions.cookie ?? {};
          ctx.cookies.set(
            cookie.name ?? 'strapi_up_refresh',
            ctx.body.refreshToken,
            {
              httpOnly: true,
              secure: cookie.secure ?? process.env.NODE_ENV === 'production',
              sameSite: cookie.sameSite ?? 'lax',
              path: cookie.path ?? '/',
              domain: cookie.domain,
              maxAge: cookie.maxAge,
              overwrite: true,
            },
          );
          const { refreshToken: _refreshToken, ...response } = ctx.body;
          ctx.body = response;
        }
      };
    }
    return auth;
  };
  return plugin;
};
