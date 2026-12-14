
module.exports = (sequelize,DataTypes)=>{
	return sequelize.define("templates", {
		tag: {
			type: DataTypes.STRING,
			allowNull: false
		},
		name: {
			type: DataTypes.STRING,
			allowNull: false
		},
		client_id: {
			type: DataTypes.INTEGER,
			allowNull: false
		},
		model_id: {
			type: DataTypes.INTEGER,
			allowNull: false,
			references: {
				model: 'models',
				key: 'id'
			}
		},
		project_id: {
			type: DataTypes.INTEGER,
			allowNull: false
		},
	},
	{
		tableName: 'templates',
		freezeTableName: true
	})
}
