const { DataTypes } = require('sequelize');

describe('clients model', () => {
  it('has a nullable string email column', () => {
    let attributes;
    require('../models/clients.models')({ define: (name, attrs) => { attributes = attrs; } }, DataTypes);

    expect(attributes.email.type).toBe(DataTypes.STRING);
    expect(attributes.email.allowNull).toBe(true);
  });
});
