export function recentOperations(data:Record<string,any>){
 return [...(data.assignments?.results||[]).map((r:any)=>({id:'referral:'+r.id,title:'پرونده ارجاع شد',detail:r.property_title,at:r.created_at,to:'/assignments?referral='+r.id})),...(data.visits?.results||[]).map((r:any)=>({id:'visit:'+r.id,title:'بازدید ثبت شد',detail:r.property_title,at:r.created_at,to:'/visits'})),...(data.finance?.results||[]).map((r:any)=>({id:'finance:'+r.id,title:'سند مالی ثبت شد',detail:r.description,at:r.created_at,to:'/finance'}))].sort((a,b)=>String(b.at||'').localeCompare(String(a.at||''))).slice(0,5)
}
