function abortCheck(signal){if(signal?.aborted)throw signal.reason||new Error('Cancelled');}
module.exports={abortCheck};
