import type {Core} from '@strapi/strapi';

// The bootstrap owns application permissions; unrelated permissions are preserved.
export async function configureAccess(strapi: Core.Strapi) {
    const roles = strapi.db.query('plugin::users-permissions.role');
    const permissions = strapi.db.query('plugin::users-permissions.permission');
    const publicActions = [
        'api::analytics-event.analytics.collect', 'api::analytics-event.analytics.public',
        'api::book.book.find', 'api::book.book.findOne', 'api::book.book.statistics',
        'api::book-type.book-type.find', 'api::book-type.book-type.findOne',
        'api::review.review.find', 'api::review.review.findOne',
        'plugin::users-permissions.auth.callback', 'plugin::users-permissions.auth.register',
        'plugin::users-permissions.auth.refresh',
    ];
    const memberActions = [...publicActions,
        'api::review.review.create', 'api::review.review.update', 'api::review.review.delete',
        'api::review.review.mine', 'plugin::users-permissions.user.me',
        'plugin::users-permissions.auth.changePassword',
        'plugin::users-permissions.auth.logout',
    ];
    const adminActions = [...memberActions,
        'api::analytics-event.analytics.summary',
        ...['book', 'book-type'].flatMap((type) => ['create', 'update', 'delete'].map((action) => `api::${type}.${type}.${action}`)),
        'plugin::upload.content-api.upload', 'plugin::upload.content-api.find',
        'plugin::upload.content-api.findOne', 'plugin::upload.content-api.destroy',
    ];
    const managed = new Set(adminActions);
    for (const [type, name, actions] of [
        ['public', 'Public', publicActions],
        ['authenticated', 'User', memberActions],
        ['admin', 'Admin', adminActions],
    ] as const) {
        let role = await roles.findOne({where: {type}});
        if (!role) role = await roles.create({data: {type, name, description: `${name} application role`}});
        const existing = await permissions.findMany({where: {role: {id: role.id}}});
        for (const permission of existing) {
            if (managed.has(permission.action) && !(actions as readonly string[]).includes(permission.action)) {
                await permissions.delete({where: {id: permission.id}});
            }
        }
        for (const action of actions) {
            if (!existing.some((permission) => permission.action === action)) {
                await permissions.create({data: {action, role: role.id}});
            }
        }
    }
    const store = strapi.store({type: 'plugin', name: 'users-permissions'});
    const settings = await store.get({key: 'advanced'}) as Record<string, unknown>;
    await store.set({key: 'advanced', value: {...settings, default_role: 'authenticated'}});
}
