const { DataTypes } = require('sequelize');

describe('templates model', () => {
  it('has a non-null boolean default column that is false by default', () => {
    let attributes;
    require('../models/templates.models')({ define: (name, attrs) => { attributes = attrs; } }, DataTypes);

    expect(attributes.default.type).toBe(DataTypes.BOOLEAN);
    expect(attributes.default.allowNull).toBe(false);
    expect(attributes.default.defaultValue).toBe(false);
  });
});
