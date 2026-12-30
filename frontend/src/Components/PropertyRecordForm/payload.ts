export const RECORD_UPLOAD_TIMEOUT = 300000

export function recordPayload(values: Record<string, any>) {
 const {id,created_at,updated_at,technicalCustom,technicalCustomInput,...data}=values
 if(technicalCustomInput?.[data.propertyType])data.technicalCustomInput=technicalCustomInput[data.propertyType]
 if(data.contractType !== 'رهن و اجاره'){delete data.monthlyCharge;delete data.monthlyChargeFrom;delete data.monthlyChargeTo}
 const files=(data.images || []).filter((image:any)=>image instanceof File)
 const payload={...data}
 if(Array.isArray(data.images))payload.images=data.images.filter((image:unknown)=>typeof image==='string')
 if(!files.length)return payload
 const form=new FormData();form.append('payload',JSON.stringify(payload));files.forEach((file:File)=>form.append('images',file));return form
}

export function recordRequest(values: Record<string, any>) {
 const data=recordPayload(values)
 return data instanceof FormData ? {data,timeout:RECORD_UPLOAD_TIMEOUT} : {data}
}
