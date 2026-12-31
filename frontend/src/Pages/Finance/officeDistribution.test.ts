import {distributionPreview, exactCurrency, moneyCents} from './officeDistribution'
test('handles exact large amounts beyond floating point cent precision',()=>{
    expect(moneyCents('99999999999999999.99')).toBe(BigInt('9999999999999999999'))
    expect(exactCurrency('99999999999999999.99')).toBe('۹۹٬۹۹۹٬۹۹۹٬۹۹۹٬۹۹۹٬۹۹۹٫۹۹ تومان')
    expect(distributionPreview('0.1','0.7',[{kind:'expert',beneficiary_id:1,mode:'amount',value:'0.81'}],'included').error).toMatch(/بیشتر/)
})
test('optional entries leave the entire commission to the office',()=>{
    expect(distributionPreview('1000','',[],'included')).toMatchObject({total:'1000.00',payable:'1000.00',entries:[{kind:'office',amount:'1000.00'}]})
})
test('tax is included or added without increasing experts percentage base',()=>{
    const rows=[{kind:'expert' as const,beneficiary_id:1,mode:'percent' as const,value:'40'},{kind:'tax' as const,mode:'percent' as const,value:'10'}]
    expect(distributionPreview('1000','2000',rows,'included')).toMatchObject({tax:'300.00',payable:'3000.00',entries:[{kind:'expert',amount:'1200.00'},{kind:'tax',amount:'300.00'},{kind:'office',amount:'1500.00'}]})
    expect(distributionPreview('1000','2000',rows,'added')).toMatchObject({payable:'3300.00',entries:[{kind:'expert',amount:'1200.00'},{kind:'tax',amount:'300.00'},{kind:'office',amount:'1800.00'}]})
})
test.each(['-1','NaN','Infinity','1.001','100000000000000000.01'])('invalid amount %s never becomes positive or rounded silently',raw=>{
    expect(moneyCents(raw)).toBeNull()
    expect(distributionPreview(raw,'',[],'included').error).toBeTruthy()
})
test('manual office shares keep the remainder visibly unallocated',()=>{
    expect(distributionPreview('1000','',[{kind:'office',mode:'amount',value:'250'}],'included')).toMatchObject({entries:[{kind:'office',amount:'250.00'},{kind:'unallocated',amount:'750.00'}]})
})

test('agreement percentages preserve four decimal places when previewing exact currency',()=>{
    expect(distributionPreview('1000000','',[{kind:'expert',beneficiary_id:1,mode:'agreement',value:'40.1234',agreement_version:'a:7'}],'included')).toMatchObject({entries:[{kind:'expert',amount:'401234.00'},{kind:'office',amount:'598766.00'}]})
})
