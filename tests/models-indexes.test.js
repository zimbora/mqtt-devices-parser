const fs = require('fs');
const path = require('path');
const { DataTypes } = require('sequelize');

describe('model index names', () => {
  it('gives every declared unique index an explicit stable name', () => {
    const modelsDirectory = path.join(__dirname, '../models');
    const definitions = {};
    const sequelize = {
      define: (name, attributes, options) => {
        definitions[options.tableName] = { attributes, options };
      }
    };

    fs.readdirSync(modelsDirectory)
      .filter(file => file.endsWith('.models.js'))
      .forEach(file => require(path.join(modelsDirectory, file))(sequelize, DataTypes));

    const indexes = Object.entries(definitions).flatMap(([tableName, definition]) => {
      const uniqueAttributes = Object.entries(definition.attributes)
        .filter(([, attribute]) => attribute.unique)
        .map(([column, attribute]) => ({
          tableName,
          column,
          name: attribute.unique
        }));
      const declaredIndexes = (definition.options.indexes || [])
        .map(index => ({ tableName, name: index.name }));
      return [...uniqueAttributes, ...declaredIndexes];
    });

    expect(indexes.length).toBeGreaterThan(0);
    indexes.forEach(({ tableName, column, name }) => {
      expect(typeof name).toBe('string');
      expect(name).toMatch(/^[a-z0-9_]+$/);
      if (column) {
        expect(name).toBe(`${tableName}_${column}_unique`);
      }
    });
  });
});
