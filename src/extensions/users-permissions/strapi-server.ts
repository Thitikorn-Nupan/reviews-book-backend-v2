export default (plugin: any) => {
  plugin.contentTypes.user.schema.attributes.legacyId = { type: 'integer', unique: true, private: true, min: 1 };
  return plugin;
};
