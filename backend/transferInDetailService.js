const {getTransferOutDetail,generateTransferOutExcel}=require('./transferOutDetailService');
const getTransferInDetail=(pool,locationId,date,mode,group,search,fromLocationId)=>getTransferOutDetail(pool,locationId,date,mode,group,search,fromLocationId,'in');
module.exports={getTransferInDetail,generateTransferInExcel:generateTransferOutExcel};
