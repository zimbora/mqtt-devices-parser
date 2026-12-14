
module.exports = (sequelize,DataTypes)=>{
	return sequelize.define("users", {
		type: {
			type: DataTypes.STRING(32)
		},
		password: {
			type: DataTypes.STRING
		},
		level: {
			type: DataTypes.INTEGER
		}
	},
	{
		tableName: 'users',
		freezeTableName: true,
		indexes: [
			{
				name: 'users_type_idx',
				fields: ['type'],
				unique: true
			}
		]
	})
}
