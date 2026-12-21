
module.exports = (sequelize,DataTypes)=>{
	return sequelize.define("projects", {
		name: {
			type: DataTypes.STRING,
		},
		description: {
			type: DataTypes.STRING
		},
		uidPrefix : {
			type: DataTypes.STRING,
			allowNull: false	
		},
		uidLength : {
			type: DataTypes.INTEGER,
			allowNull: false	
		}
	},
	{
		tableName: 'projects',
		freezeTableName: true,
		indexes: [
			{
				name: 'projects_name_idx',
				fields: ['name'],
				unique: true
			}
		]
	})
}
