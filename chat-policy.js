// A deliberate Send/Run agent click grants only the clearly labeled request scope.
// This function never grants command execution; session-tools still asks per command.
function agentPolicy(message){
  if(!['ask','plan','agent'].includes(message.mode))throw Error('Invalid chat mode.');
  if(message.mode!=='agent')return {autoEdits:false};
  if(message.workspaceAccess!==true)throw Error('Choose Agent and click Run agent to allow workspace access.');
  return {autoEdits:message.autoEdits===true};
}
module.exports={agentPolicy};
