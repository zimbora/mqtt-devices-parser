const logger = require('../logger').child({ label: 'Device' });
const moment = require('moment');
const { isDeepStrictEqual } = require('node:util');

var _project = [];
const semver = require('semver');

const deviceLogger = (device) => logger.child({ deviceId: device?.uid || device?.id });

var self = module.exports = {

  init : async (config,projects)=>{
    return new Promise(async (resolve,reject) => {
      $.db.connect(config,()=>{
        logger.info("MYSQL is connected");

        projects.map( async (name,counter)=>{
          logger.info("project:",name)
          _project[name] = {
            module : null
          };
          _project[name].module = require(`${BASE_DIR}/projects/${name}/${name}.js`)
          _project[name].module?.init();
          let projectOptions = config[name];
          let row = await $.db_project.getByName(name);
          
          if(row == null)
            $.db_project.insert(name,name,"logs_"+name,projectOptions);
          
          if(counter == projects.length-1)
            return resolve();
        })
      })
    });
  },

  parseMessage : async (client,topic,payload,retain,qos=0)=>{

    let topic_bck = topic;
    let project_name = null;
    let project = null;
    let project_id = null;
    let action = null;
    let uid = null;
    let device = null;

    try{
      payload = JSON.parse(payload)
    }catch(err){};
    
    // --- project ---
    project_name = $.parser.getFirstWord(topic);
    project = await $.db_project.getByName(project_name);
    if(project == null)
      return;

    project_id = project?.id;
    topic = $.parser.getTopicAfterSlash(topic)

    // check if is from lwm2m gw
    if(topic.startsWith("responses") || topic.startsWith("requests")){
      action = $.parser.getFirstWord(topic);
      topic = $.parser.getTopicAfterSlash(topic);
    }

    // --- uid ---
    uid = $.parser.getFirstWord(topic);
    // check if topic corresponds to a device
    if(!uid.startsWith(project.uidPrefix) || uid.length > project?.uidLength)
      return;

    device = await $.db_device.get(uid);
    if(!device)
      return;

    topic = $.parser.getTopicAfterSlash(topic);

    if(device.protocol.toLowerCase() === "lwm2m"){
      parseLwm2mMessage(client, project_name, device, topic, payload, action);
    }else if(device.protocol.toLowerCase() === "mqtt"){
      $.db_device.addMqttMsgLog(device.id,topic,payload,retain,qos);
      parseMqttMessage(client, project_name, device, topic, payload, retain);
    }
  },

  deleteLogs : async()=>{

    let tables = await $.db.getTables();
    // Define one week in milliseconds
    // Loop through each table
    for (const tableObj of tables) {
      const tableName = tableObj['Tables_in_mqtt-aedes']
      const oneWeekAgo = moment().utc().subtract(7, 'days').format('YYYY-MM-DD HH:mm:ss');
      if(tableName.startsWith("logs_")){
        const uptimeSeconds = Math.floor(process.uptime());
        logger.info(`deleting logs of table ${tableName} older than ${oneWeekAgo}"`);
        await $.db.deleteOldEntries(tableName, { createdAt: oneWeekAgo });
        time = Math.floor(process.uptime()) - uptimeSeconds;
        logger.info(`Logs of table ${tableName} deleted in ${time}s`);
      }
    }
  },

  checkFota : async (release = "dev")=>{

    const models = await $.db_model.getAll();

    if(!models || !models?.length)
        return;

    for (const model of models) {
      
      //logger.info("model:",model?.name);
      if(!model?.id)
        continue;

      try{
        const devices = await $.db_device.listByModel(model.id);

        if(devices == null)
          continue;

        const firmwareCache = new Map();

        for (const device of devices) {

          if(device?.accept_release != release){
            continue;
          }

          if(!device?.variant_id){
            continue;
          }

          const cacheKey = `${model.id}_${release}_${device.variant_id}`;
          if(!firmwareCache.has(cacheKey)){
            const latestVersion = await $.db_firmware.getLatestVersion(model.id,release,device.variant_id);
            const latestAppVersion = await $.db_firmware.getLatestAppVersion(model.id,release,device.variant_id);
            firmwareCache.set(cacheKey, { latestVersion, latestAppVersion });
          }

          const { latestVersion, latestAppVersion } = firmwareCache.get(cacheKey);
          //logger.info("latestVersion:",latestVersion?.version);
          //logger.info("latestAppVersion:",latestAppVersion?.app_version);

          if(!latestVersion && !latestAppVersion)
            continue;

          let obj = null;
          // insert filename on fota table for this device or update.
          if(latestAppVersion && device?.app_version != latestAppVersion.app_version){
            obj = {
              model_id : device.model_id,
              target_version : latestVersion.version,
              target_app_version : latestAppVersion.app_version,
              target_release : device.accept_release,
              firmware_id : latestAppVersion.id,
              nAttempts : 0,
              fUpdate : true,
            };
          }else if(latestVersion?.version && (device?.version != latestVersion.version)){
            obj = {
              model_id : device.model_id,
              target_version : latestVersion.version,
              target_app_version : latestAppVersion.app_version,
              target_release : device.accept_release,
              firmware_id : latestVersion.id,
              nAttempts : 0,
              fUpdate : true,
            };
          }
          if(obj != null){
            try {

              let res = await $.db_fota.getEntry(device.id, obj);

              if (res == null) {
                try {
                  deviceLogger(device).info("add fota entry");
                  await $.db_fota.update(device.id, obj);
                } catch (err) {
                  deviceLogger(device).error({ err }, "Error updating FOTA entry");
                }
              }
              
            } catch (error) {
              deviceLogger(device).error({ err: error }, "Error getting or processing FOTA entry");
            }
          }
        }
      }catch(error){
        logger.error(error);
        continue;
      }
    }
  },

  triggerFota : async (release = "dev")=>{

    const devices = await $.db_fota.getUpdatable(release);

    if(!devices || devices.length === 0)
      return;

    const batchSize = 10;
    for (let i = 0; i < devices.length; i += batchSize) {
      const batch = devices.slice(i, i + batchSize);
      await Promise.all(batch.map(async (device) => {

        const firmware = await $.db_firmware.getById(device?.firmware_id)
        if(firmware != null){
          const project = await $.db_project.getById(device.project_id);
          const project_name = project?.name;
          const model = await $.db_model.getById(firmware.model_id);
          const model_name = model?.name;
          let topic = "";
          if(model_name == "sniffer"){

            // get sniffer info associated to device
            const associatedDevice = await $.db_device.getAssociatedDevice(device.id);
            if(associatedDevice == null) return;

            // get device_uid from devices table
            const gw = await $.db_device.getById(associatedDevice)
            if(gw == null) return;

            const gwProject = await $.db_project.getById(gw?.project_id);
            const gwProjectName = gwProject?.name;

            let mqtt_prefix = `${gwProjectName}/${gw?.uid}`;
            if (semver.gt(gw.app_version, "1.0.5"))
              topic = mqtt_prefix+`/app/sniffer/${device.uid}/fota/update/set`;
            else // deprecate it as soon as all gws are updated
              topic = mqtt_prefix+`/app/sniffer/fota/update/set`;
          }
          else{
            let mqtt_prefix = `${project_name}/${device.uid}`;
            topic = mqtt_prefix+"/fw/fota/update/set";
          }
          let link = `${$.config.web.protocol}${$.config.web.domain}${$.config.web.fw_path}${firmware?.filename}/download?token=${firmware?.token}`;
          deviceLogger(device).info(`Requesting firmware update to ${firmware?.filename}`);
          $.mqtt_client.publish(topic,`{"url":"${link}"}`,{qos:1,retain:false});

          let obj = {
            nAttempts : ++device.nAttempts
          }
          
          await $.db_fota.update(device.id,obj);
          
          obj = {
            device_id : device.id,
            local_version : device.version,
            local_app_version : device.app_version,
            target_version : firmware.version,
            target_app_version : firmware.app_version,
            target_file : firmware.filename,
            nAttempt : device.nAttempts
          }
          await $.db_fota.newLog(device.id,obj);
        }
        
      }));

      // Wait for 1 minute after processing each batch
      if (i + batchSize < devices.length) {
        await new Promise(resolve => setTimeout(resolve, 60000));
      }
    }
  },

  updateSensor : async (device,ref,payload)=>{

    const table = "sensors"
    const logs_table = "logs_sensor";

    let sensors = await $.db_device.getSensorsByRef(device.id,ref)

    if(!sensors?.length)
      return;

    object = payload;
    value = null;
    error = null;
    timestamp = null;
    
    sensors.map( (sensor,index) =>{
      let value = null;
      let error = null;
      let remoteUnixTs = null;
      if(sensor?.type === "json" && typeof object === 'object'){
        if(object.hasOwnProperty(sensor?.property)){
          value = object[sensor.property];
        }
      }else{
        if (typeof object === 'object') {
          value = object?.value || object?.v;
          error = object?.error || object?.e;
          remoteUnixTs = object?.timestamp || object?.ts;
        }else{
          value = payload;
        }
      }
      if(value || error){

        if(!remoteUnixTs)
          remoteUnixTs = moment().unix()

        const data = {
          value,
          error,
          remoteUnixTs
        }

        let filter = {
          id : sensor.id
        }

        $.db_sensor.update(table,data,filter);    
        $.db_sensor.insert(logs_table,device.id,sensor.id,data);    
      }
    })
  },

  updateActuator : async (device,ref,payload)=>{

    const table = "actuators"
    const logs_table = "logs_actuators";

    let actuators = await $.db_device.getActuatorsByRef(device.id,ref)

    if(!actuators?.length)
      return;

    const object = payload;
    
    for (const actuator of actuators) {
      let value = null;
      let error = null;
      if(actuator?.type === "json" && object !== null && typeof object === 'object'){
        if(Object.hasOwnProperty.call(object,actuator?.property)){
          value = object[actuator.property];
        }
      }else{
        if (typeof object === 'object') {
          value = object?.value ?? object?.v;
          error = object?.error ?? object?.e;
        }else{
          value = payload;
        }
      }
      if(payload == null || value || error){

        const data = {
          value,
          error,
        }

        let filter = {
          id : actuator.id
        }

        await $.db_actuator.update(table,data,filter);
        if(payload == null){
          const lastLogId = await $.db_actuator.getLastLogId(logs_table,actuator.id);
          if(lastLogId != null)
            await $.db_actuator.confirmMessage(logs_table,lastLogId);
        }else
          await $.db_actuator.insert(logs_table,device.id,actuator.id,data);    
      }
    }
  },

  handleMqttTopic : async(device, dbTopic, payload, set)=>{
    if(set){
      if(payload === "" || payload == null){
        // acknowledgment
        $.db_device.setSynchedTopic(dbTopic.id,true);
        $.db_device.updateRemoteTopic(dbTopic.id,dbTopic?.localData?.value ? dbTopic.localData.value : dbTopic?.localData);
        let from = "device";
        let action = "ack"
        $.db_device.addMqttLog(device.id,dbTopic.id,from,action,null);
        return;
      }
      // update local topic
      let from = "server";
      let action = "write";
      $.db_device.addMqttLog(device.id,dbTopic.id,from,action,JSON.stringify(payload));

      $.db_device.updateLocalTopic(dbTopic.id,payload)
      .then(()=>{
        if(isDeepStrictEqual(payload, dbTopic?.remoteData))
          $.db_device.setSynchedTopic(dbTopic.id,true);
        else
          $.db_device.setSynchedTopic(dbTopic.id,false);
      })
      .catch((error)=>{
        logger.error(error);
      })
    }else{
      // update remote topic
      let from = "device";
      let action = "update";
      $.db_device.addMqttLog(device.id,dbTopic.id,from,action,JSON.stringify(payload));

      $.db_device.updateRemoteTopic(dbTopic.id,payload)
      .then(async (res)=>{
        // check if topics mismatch
        if(isDeepStrictEqual(dbTopic?.localData, dbTopic?.remoteData)){
          $.db_device.setSynchedTopic(dbTopic.id,true);
        }else{
          // set as not synched
          await $.db_device.setSynchedTopic(dbTopic.id,false);
          if(dbTopic?.synch){ // check if sync is enabled
            // synch topic
            synchMqttTopic(device,dbTopic);
          }
        }
      })
      .catch((error)=>{
        logger.error(error);
      })

    }
  },

  handleFotaSuccess: async (deviceId)=>{
    let object = {
      "nAttempts" : 0,
      "fUpdate" : 0,
    }
    $.db_fota.update(deviceId,object);
    object = {
      success : 1,
    }
    $.db_fota.updateLog(deviceId,object);
  },

  handleFotaError: async (deviceId, error)=>{
    let object = {
      error : error,
    }
    $.db_fota.updateLog(deviceId,object);
  }
}

async function parseLwm2mMessage(client, project_name, device, topic, payload, action){

  deviceLogger(device).info({ topic }, "parse lwm2m message");

  try{
    payload = JSON.parse(payload);
  }catch(error){}

  let word = $.parser.getFirstWord(topic);
  topic = $.parser.getTopicAfterSlash(topic);

  switch (word) {
    case "status":
      if (payload === "online" || payload === "offline") {
        $.db_device.update(device.id, "status", payload);
        $.db_device.addLog(device.id,"status",payload);
      }
      return;
      break;
    case "sensor":
      self.updateSensor(device,topic,payload)
  }

  if(_project[project_name]){
    _project[project_name]?.module?.parseMessage(client,project_name,device,`${word}/${topic}`,payload,action,()=>{});
  }
}

async function parseMqttMessage(client, project_name, device, topic, payload, retain){

  const log = deviceLogger(device);

  if(topic.endsWith("/get")){
    let findTopic = $.parser.getWordBeforeLastSlash(topic);
    const dbTopic = await $.db_device.getMqttTopic(device.id,findTopic)
    if(dbTopic != null){
      let from = "server";
      let action = "request";
      let data = null;
      $.db_device.addMqttLog(device.id,dbTopic.id,from,action,data);
    }
    return;
  }

  const topicBck = topic;
  //logger.info("[MQTT] parse topic: ",topic);

  try{
    payload = JSON.parse(payload);
    payload = cleanAndParse(payload);
  }catch(error){}

  let word = $.parser.getFirstWord(topic);
  topic = $.parser.getTopicAfterSlash(topic);

  switch (word) {
    case "status":
      if (payload === "online" || payload === "offline") {
        $.db_device.update(device.id, "status", payload);
        $.db_device.addLog(device.id,"status",payload);
      }

      // list mqtt topics and do calls to readable topics
      if (payload === "online"){
        let mqtt_prefix = `${project_name}/${device.uid}`;
        // check if remote settings are known, if not require it
        if(!device.remote_settings?.log){
          let topic = `${mqtt_prefix}/settings/log/get`
          $.mqtt_client.publish(topic,"",{qos:1,retain:false});
        }
        if(!device.remote_settings?.keepalive){
          let topic = `${mqtt_prefix}/settings/keepalive/get`
          $.mqtt_client.publish(topic,"",{qos:1,retain:false});
        }
        if(!device.remote_settings?.modem){
          let topic = `${mqtt_prefix}/settings/modem/get`
          $.mqtt_client.publish(topic,"",{qos:1,retain:false});
        }
        if(!device.remote_settings?.wifi){
          let topic = `${mqtt_prefix}/settings/wifi/get`
          $.mqtt_client.publish(topic,"",{qos:1,retain:false});
        }
        if(!device.remote_settings?.mqtt){
          let topic = `${mqtt_prefix}/settings/mqtt/get`
          $.mqtt_client.publish(topic,"",{qos:1,retain:false});
        }
        if(device?.tech.toLowerCase() === "wifi"){
          let topic = `${mqtt_prefix}/fw/wifi/get`
          $.mqtt_client.publish(topic,"",{qos:1,retain:false});
        }
      }
      break;
    case "model":
      let res = await $.db_model.getByName(payload);
      let model_id = res?.id;
      if (model_id != null && device?.tech != payload) {
        $.db_device.update(device.id, "model_id", model_id);
        $.db_device.addLog(device.id,"model_id",model_id);
      }
      break;
    case "tech":
      if (payload != null && payload != device?.tech) {
        $.db_device.update(device.id, "tech", payload);
        $.db_device.addLog(device.id,"tech",payload);
      }
      break;
    case "version":
      if (payload != null && payload != device?.version) {
        $.db_device.addLog(device.id,"version",payload);
        $.db_device.update(device.id, "version", payload);
        self.handleFotaSuccess(device.id);
      }
      break;
    case "app_version":
      if (payload != null && payload != device?.app_version) {
        $.db_device.addLog(device.id,"app_version",payload);
        $.db_device.update(device.id, "app_version", payload);
        self.handleFotaSuccess(device.id);
      }
      break;
    case "fw":
      if(topic === "fota/update/status"){
        self.handleFotaError(device.id, payload);
      }else{
        let word = $.parser.getFirstWord(topic);
        if(typeof payload === 'object' && payload !== null){
          try{
            let rows = await $.db_data.updateJson("fw",device.id,payload);
            rows = await $.db_data.addJsonLog("logs_fw",device.id,payload,word);
          }catch(error){
            log.error(error)
          } 
        }else if(typeof payload !== 'object' && payload !== null){
          // change it to topic.startsWith("fw")
          try{
            const column = $.parser.getWordAfterLastSlash(topic);
            let rows = await $.db_data.update("fw",device.id,column,payload);
            rows = await $.db_data.addLog("logs_fw",device.id,column,payload);
          }catch(error){
            log.error(error)
          } 
        }
      }
      break;
    case "settings": // deprecated
      if(topic.endsWith("/set")){
        updateLocalSettings(device,topic,payload);
      }else{
        updateRemoteSettings(device,topic,payload);
      }
      break;
    // Optional: default case if needed
    default:
      break;
  }

  // check if topic is associated with device
  let findTopic = topicBck;
  let set = false;
  if(topicBck.endsWith("/set")){ // remove set if exists on topic
    set = true;
    findTopic = $.parser.getWordBeforeLastSlash(topicBck);
  }

  const dbTopic = await $.db_device.getMqttTopic(device.id,findTopic)
  if(dbTopic != null){ // mqtt topic is known and it's a setting
    self.handleMqttTopic(device,dbTopic,payload,set);
  }

  
  if(!set) // check if topic is a sensor
    self.updateSensor(device,topicBck,payload);
  else{ // check if topic is an actuator
    self.updateActuator(device,findTopic,payload);
  }

  if(_project[project_name]){
    _project[project_name]?.module?.parseMessage(client,project_name,device,`${word}/${topic}`,payload,retain,()=>{});
  }
}

async function synchMqttTopic(device,dbTopic){
  
  const project = await $.db_project.getById(device.project_id);
  let mqtt_prefix = `${project.name}/${device.uid}`;
  let topic = `${mqtt_prefix}/${dbTopic.topic}/set`
  let payload = "";
  if(dbTopic?.localData && typeof dbTopic?.localData === 'object'){
    try{
      if(dbTopic?.localData?.value)
        payload = JSON.stringify(dbTopic?.localData?.value);
      else
        payload = JSON.stringify(dbTopic?.localData);
    }catch(err){
      logger.error(err);
      return;
    }
  }else{
    payload = dbTopic?.localData;
  }
  $.mqtt_client.publish(topic,payload,{qos:1,retain:false});
}

// keep a struct with all settings configured on the device
// only topics <project>/<uid>/settings are stored on this struct
// easier way to return all settings at once
async function updateLocalSettings(device,topic,payload){

  $.db_device.addLog(device.id,"local_settings",JSON.stringify(payload));

  let route = topic.split("/");

  if (route == null || route.length == 0) {
    deviceLogger(device).warn({ topic }, "updateLocalSettings: topic invalid");
    return;
  }

  // Retrieve existing settings
  let settings = await $.db_device.getLocalSettings(device.id);

  if (!settings || typeof settings !== 'object') {
    settings = {};
  }

  let obj = settings;

  // Traverse route parts to reach the target object
  route.slice(0, -1).forEach(property => {
    if (
      !Object.prototype.hasOwnProperty.call(obj, property) ||
      (obj.hasOwnProperty(property) && typeof obj[property] !== 'object') ||
      obj[property] === null
    ) {
      obj[property] = {}; // Create nested object if missing or not an object
    }
    obj = obj[property];
  });

  // Check if the data is a plain object, then merge
  if (typeof payload === 'object' && !Array.isArray(payload)) {
    Object.assign(obj, payload);
  } else {
    deviceLogger(device).warn({ payload }, "Payload is not a valid object");
    return;
  }

  try {
    // Update the settings in the database
    await $.db_device.updateLocalSettings(JSON.stringify(settings), device.id);
  } catch (err) {
    deviceLogger(device).error({ err }, "Failed to update local settings");
  }
}

// keep a struct with all settings configured on the device
// only topics <project>/<uid>/settings are stored on this struct
// easier way to return all settings at once
async function updateRemoteSettings(device,topic,payload){

  $.db_device.addLog(device.id,"remote_settings",JSON.stringify(payload));

  let route = topic.split("/");

  if(route == null){
    deviceLogger(device).warn({ topic }, "updateRemoteSettings: topic invalid");
    return;
  }
  // Parse existing settings
  let settings = await $.db_device.getRemoteSettings(device.id);

  if (!settings || typeof settings !== 'object') {
    settings = {};
  }

  let obj = settings;

  // Traverse route parts
  route.slice(0, route.length).forEach(property => {
    if (
      !Object.prototype.hasOwnProperty.call(obj, property) ||
      (obj.hasOwnProperty(property) && typeof obj[property] !== 'object') ||
      obj[property] === null
    ) {
      obj[property] = {}; // create nested object if missing or not an object
    }
    obj = obj[property];
  });

  if (typeof payload === 'object' && !Array.isArray(payload)) {
    // Merge payload properties
    for (const [key, value] of Object.entries(payload)) {
      obj[key] = value;
    }
  } else {
    // payload isn't an object, replace the nested object
    obj = payload;
  }

  try {
    await $.db_device.updateRemoteSettings(JSON.stringify(settings), device.id);
    // deprecated, only defined topics with synch enabled can be synched
    if(device?.synch && false)
      synchSettings(device,route[0]);
  } catch (err) {
    deviceLogger(device).error({ err }, "Failed to update remote settings");
  }
}

// deprecated - only defined mqtt topics can be synched
async function synchSettings(device,key){

  logger.info(`check topic ${key} from ${device.uid}`);
  // Retrieve existing settings
  let localSettings = await $.db_device.getLocalSettings(device.id);
  logger.info(localSettings)
  let remoteSettings = await $.db_device.getRemoteSettings(device.id);
  logger.info(remoteSettings)

  //let keys = await checkSettings(localSettings,remoteSettings);
  /*
  if(localSettings?.hasOwnProperty(key) && remoteSettings?.hasOwnProperty(key)){
    if(!isDeepStrictEqual(localSettings?.[key], remoteSettings?.[key])){
      const project = await $.db_project.getById(device.project_id);
      let mqtt_prefix = `${project.name}/${device.uid}`;
      let topic = `${mqtt_prefix}/settings/${key}/set`
      try{
        const payload = JSON.stringify(localSettings[key]);
        logger.info(`updating key: ${key} with data:`);
        logger.info(payload);
        $.mqtt_client.publish(topic,payload,{qos:1,retain:false});
      }catch(err){
        logger.error(localSettings[key])
        logger.error(err);
      }
    }
  }
  */
}

function cleanAndParse(payload) {
  if (typeof payload === 'string') {
    let cleaned = payload.trim();
    if (cleaned.startsWith('"') && cleaned.endsWith('"')) {
      cleaned = cleaned.slice(1, -1);
    }
    cleaned = cleaned.replace(/\\"/g, '"');
    try {
      return JSON.parse(cleaned);
    } catch (e) {
      return payload; // fallback: return original if still invalid
    }
  }
  return payload;
}