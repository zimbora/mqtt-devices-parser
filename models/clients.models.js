
module.exports = (sequelize,DataTypes)=>{
	return sequelize.define("clients", {
		user_id: {
			type: DataTypes.INTEGER,
			references : {
				model: 'users',
				key: 'id'
			}
		},
		nick: {
			type: DataTypes.STRING(64)
		},
		token: {
			type: DataTypes.STRING,
			allowNull: true
		},
		api_token: {
			type: DataTypes.STRING,
			allowNull: true
		},
		mqtt_password: {
			type: DataTypes.STRING(24),
			allowNull: true
		},
		gmail: {
			type: DataTypes.STRING(64),
			//unique: true,
			allowNull: true
		},
		email: {
			type: DataTypes.STRING,
			allowNull: true
		},
		name: {
			type: DataTypes.STRING,
			allowNull: true
		},
		avatar: {
			type: DataTypes.STRING,
			allowNull: true
		},
	},
	{
		tableName: 'clients',
		freezeTableName: true,
		indexes: [
			{
				name: 'clients_nick_idx',
				fields: ['nick'],
				unique: true
			}
		]
	})
}
