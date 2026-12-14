
module.exports = (sequelize,DataTypes)=>{
	return sequelize.define("devices", {
		uid: {
			type: DataTypes.STRING
		},
		name: {
			type: DataTypes.STRING,
			allowNull: true
		},
		status: {
			type: DataTypes.STRING,
			allowNull: true
		},
		project_id: {
			type: DataTypes.INTEGER,
			references: {
				model: 'projects',
				key: 'id'
			}
		},
		template_id: {
			type: DataTypes.INTEGER,
			allowNull: true
		},
		model_id: {
			type: DataTypes.INTEGER,
			references: {
				model: 'models',
				key: 'id'
			}
		},
		variant_id: {
			type: DataTypes.INTEGER,
			references: {
				model: 'variants',
				key: 'id'
			}
		},
		version: {
			type: DataTypes.STRING,
			allowNull: true
		},
		app_version: {
			type: DataTypes.STRING,
			allowNull: true
		},
		accept_release: {
			type: DataTypes.STRING,
			allowNull: true
		},
		tech: {
			type: DataTypes.STRING,
			allowNull: true
		},
		remote_settings: { // device settings
			type: DataTypes.JSON,
			allowNull: true
		},
		local_settings: { // server settings
			type: DataTypes.JSON,
			allowNull: true
		},
		settings_ref: { // settings to be used, can be a uid, deviceId, default..
			type: DataTypes.STRING,
			allowNull: true
		},
		associatedDevice: {
			type: DataTypes.INTEGER,
			allowNull: true
		},
		protocol: { // protocol communication to be used
			type: DataTypes.STRING,
			allowNull: false
		},
		psk: { // pre shared key
			type: DataTypes.STRING,
			allowNull: true
		},
		synch: { // set to 1 to enable auto synch
			type: DataTypes.INTEGER,
			default: 0,
			allowNull: true
		},
		synched: { // handle internally
			type: DataTypes.INTEGER,
			default: 0,
			allowNull: true
		},
	},
	{
		tableName: 'devices',
		freezeTableName: true,
		indexes: [
			{
				name: 'devices_uid_idx',
				fields: ['uid'],
				unique: true
			}
		]
	})
}
