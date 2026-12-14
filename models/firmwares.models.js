
module.exports = (sequelize,DataTypes)=>{
	return sequelize.define("firmwares", {
		filename: {
			type: DataTypes.STRING,
			allowNull: true
		},
		originalname: {
			type: DataTypes.STRING,
			allowNull: true
		},
		version: {
			type: DataTypes.STRING,
			allowNull: true
		},
		app_version: {
			type: DataTypes.STRING,
			allowNull: true
		},
		build_release: {
			type: DataTypes.STRING,
			allowNull: true
		},
		model_id: { 
			type: DataTypes.INTEGER,
			references: {
				model: 'models',
				key: 'id'
			},
		},
		variant_id: {
			type: DataTypes.INTEGER,
			references: {
				model: 'variants',
				key: 'id'
			}
		},
		token: {
			type: DataTypes.STRING,
			allowNull: true
		},
	},
	{
		tableName: 'firmwares',
		freezeTableName: true,
		indexes: [
			{
				name: 'firmwares_originalname_idx',
				fields: ['originalname'],
				unique: true
			}
		]
	})
}
