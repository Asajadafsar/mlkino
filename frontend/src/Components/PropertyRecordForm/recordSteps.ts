import type {FormSection} from '../../Core/RecordFormTypes'
export type RecordStepId = 'contract' | 'base' | 'financial' | 'owner' | 'technical' | 'applicant' | 'description' | 'review'
export type RecordStep = {id: RecordStepId; title: string; hint: string; section?: FormSection}
export function recordSteps(mode: 'file' | 'request', hideContract: boolean): RecordStep[] {
    const request = mode === 'request'
    return [
        ...(!hideContract ? [{id: 'contract' as const, title: 'نوع معامله', hint: request ? 'خرید یا رهن و اجاره' : 'فروش یا رهن و اجاره'}] : []),
        {id: 'base', title: 'مشخصات و موقعیت', hint: 'نوع ملک و محدوده جغرافیایی', section: 'base'},
        {id: 'financial', title: request ? 'متراژ و بودجه' : 'اطلاعات مالی', hint: request ? 'بازه متراژ و بودجه موردنظر' : 'متراژ، قیمت و شرایط پرداخت', section: 'financial'},
        ...(!request ? [{id: 'owner' as const, title: 'اطلاعات مالک', hint: 'مشخصات مالک یا موجر'}] : []),
        {id: 'technical', title: 'مشخصات فنی', hint: 'ویژگی‌ها و امکانات ملک', section: 'technical'},
        ...(request ? [{id: 'applicant' as const, title: 'اطلاعات متقاضی', hint: 'مشخصات خریدار یا مستأجر', section: 'applicant' as const}] : []),
        {id: 'description', title: request ? 'توضیحات' : 'تصاویر و توضیحات', hint: request ? 'نیازها و یادداشت تکمیلی' : 'تصاویر و معرفی ملک', section: 'description'},
        {id: 'review', title: 'مرور و ثبت', hint: 'بررسی نهایی اطلاعات'},
    ]
}
export function recordErrorStep(key: string, mode: 'file' | 'request'): RecordStepId {
    if (key === 'contractType') return 'contract'
    if (/^(owner|customer)/.test(key)) return mode === 'request' ? 'applicant' : 'owner'
    if (/^(area|totalPrice|pricePerMeter|mortgagePrice|monthlyRent|budgetType)/.test(key)) return 'financial'
    if (/^(technical|roomCount|floor|totalFloor|buildYear|amenities|documentType|heating|cooling|facade)/.test(key)) return 'technical'
    if (/^(images|description|internalNote)/.test(key)) return 'description'
    return 'base'
}
