export type AllocationDraft = {kind:'expert'|'office'|'tax'|'partner_office'; beneficiary_id?:number; mode:'amount'|'percent'|'agreement'; value:string;agreement_version?:string}
export type Allocation = {key:string;kind:AllocationDraft['kind']|'unallocated';beneficiary_id:number|null;name:string;mode:string;value:string;amount:string;earned:string;paid:string;balance:string;can_settle:boolean}
const zero=BigInt(0), hundred=BigInt(100), max=BigInt('10000000000000000000')
export function moneyCents(raw:string):bigint|null {
    if (!/^\d+(\.\d{1,2})?$/.test(raw)) return null
    const [whole,fraction='']=raw.split('.')
    const result=BigInt(whole)*hundred+BigInt(fraction.padEnd(2,'0'))
    return result<=max?result:null
}
export function moneyText(cents:bigint):string{return `${cents/hundred}.${(cents%hundred).toString().padStart(2,'0')}`}
export function exactCurrency(raw:string|number|undefined):string {
    const value=String(raw??'0'), match=value.match(/^(-?)(\d+)(?:\.(\d+))?$/)
    if(!match)return '—'
    const integer=match[2].replace(/\B(?=(\d{3})+(?!\d))/g,'٬')
    const fraction=(match[3]||'').replace(/0+$/,'')
    return (match[1]+integer+(fraction?'٫'+fraction:'')).replace(/[0-9]/g,c=>'۰۱۲۳۴۵۶۷۸۹'[Number(c)])+' تومان'
}
export function distributionPreview(owner:string,customer:string,rows:AllocationDraft[],taxMode:'included'|'added') {
    const a=moneyCents(owner||'0'),b=moneyCents(customer||'0')
    if(a===null||b===null)return {error:'مبلغ کمیسیون طرفین معتبر نیست.'}
    const total=a+b
    if(total>max)return {error:'جمع کمیسیون از محدودهٔ مجاز بیشتر است.'}
    let assigned=zero,tax=zero;const entries:{kind:AllocationDraft['kind']|'unallocated';amount:string}[]=[],seen=new Set<string>()
    for(const row of rows){
        const isPercent=row.mode==='percent'||row.mode==='agreement'
        const match=row.value.match(/^(\d+)(?:\.(\d{1,4}))?$/)
        const percentValue=match?BigInt(match[1])*BigInt(10000)+BigInt((match[2]||'').padEnd(4,'0')):null
        const value=isPercent?percentValue:moneyCents(row.value)
        if(value===null)return {error:'مبلغ یا درصد سهم معتبر نیست.'}
        if(isPercent&&value>BigInt(1000000))return {error:'درصد سهم باید بین صفر و صد باشد.'}
        const key=row.kind+':'+(row.beneficiary_id??'')
        if(seen.has(key))return {error:'برای هر دریافت‌کننده فقط یک ردیف سهم وارد کنید.'}
        seen.add(key)
        const amount=isPercent?(total*value+BigInt(500000))/BigInt(1000000):value
        if(row.kind==='tax')tax=amount
        if(row.kind!=='tax'||taxMode==='included')assigned+=amount
        entries.push({kind:row.kind,amount:moneyText(amount)})
    }
    if(assigned>total)return {error:'جمع سهم‌ها از کمیسیون بیشتر است؛ درصدها و مبلغ‌ها را اصلاح کنید.'}
    const remainder=total-assigned
    if(!rows.some(row=>row.kind==='office'))entries.push({kind:'office',amount:moneyText(remainder)})
    else if(remainder>zero)entries.push({kind:'unallocated',amount:moneyText(remainder)})
    const payable=total+(taxMode==='added'?tax:zero)
    if(payable>max)return {error:'جمع قابل‌دریافت از محدودهٔ مجاز بیشتر است.'}
    return {error:'',entries,total:moneyText(total),tax:moneyText(tax),payable:moneyText(payable)}
}
