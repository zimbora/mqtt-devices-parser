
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
			allowNull: true,
			references: {
				model: 'models',
				key: 'id'
			}
		},
		project_id: {
			type: DataTypes.INTEGER,
			allowNull: false
		},
		default: { // template applied automatically to devices registered on the fly
			type: DataTypes.BOOLEAN,
			allowNull: false,
			defaultValue: false
		},
	},
	{
		tableName: 'templates',
		freezeTableName: true
	})
}
