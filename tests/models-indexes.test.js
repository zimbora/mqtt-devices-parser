const fs = require('fs');
const path = require('path');
const { DataTypes } = require('sequelize');

describe('model index names', () => {
  it('declares indexes with explicit stable names in model options', () => {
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
      expect(Object.values(definition.attributes).some(attribute => attribute.unique))
        .toBe(false);
      return (definition.options.indexes || [])
        .map(index => ({ tableName, ...index }));
    });

    expect(indexes.length).toBeGreaterThan(0);
    indexes.forEach(({ tableName, fields, name }) => {
      expect(typeof name).toBe('string');
      expect(name).toMatch(/^[a-z0-9_]+_idx$/);
      expect(fields).toHaveLength(1);
      expect(name).toBe(`${tableName}_${fields.join('_')}_idx`);
    });
  });
});
