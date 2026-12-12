import type { Core } from "@strapi/strapi";

const allowedMediaTypes = [
  "image/*",
  "video/*",
  "audio/*",
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.*",
  "text/plain",
  "text/csv",
];

const deniedTypes = [
  "image/svg+xml",
  "application/vnd.microsoft.portable-executable",
  "application/x-msdownload",
  "application/x-msdos-program",
  "application/x-executable",
  "application/x-dosexec",
  "application/x-sh",
  "text/x-shellscript",
  "application/x-mach-binary",
];

const config = ({
  env,
}: Core.Config.Shared.ConfigParams): Core.Config.Plugin => ({
  "users-permissions": {
    config: {
      jwtManagement: "refresh",
      validationRules: {
        validatePassword: (password: string) => password.length >= 8,
      },
      sessions: {
        httpOnly: true,
        accessTokenLifespan: 24 * 60 * 60,
        maxRefreshTokenLifespan: 24 * 60 * 60,
        idleRefreshTokenLifespan: 24 * 60 * 60,
        maxSessionLifespan: 24 * 60 * 60,
        idleSessionLifespan: 24 * 60 * 60,
        cookie: {
          path: "/api/auth",
          maxAge: 24 * 60 * 60 * 1000,
          sameSite: "lax",
          secure: env("NODE_ENV") === "production",
        },
      },
    },
  },
  upload: {
    config: {
      security: {
        allowedTypes: allowedMediaTypes,
        deniedTypes,
      },
    },
  },
});

export default config;
