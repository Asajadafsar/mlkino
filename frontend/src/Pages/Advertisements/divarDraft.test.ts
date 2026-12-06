import {fieldSuggestions, locationSuggestion} from './divarDraft'

test('only suggests a unique official city or neighborhood with the same normalized name', () => {
    const choices = [{slug:'qom',display:'قم'},{slug:'pardisan',display:'شهرک پردیسان'}]
    expect(locationSuggestion('شهرک  پرديسان', choices)?.slug).toBe('pardisan')
    expect(locationSuggestion('شهر پردیسان', choices)).toBeUndefined()
    expect(locationSuggestion('قم', [...choices,{slug:'other',display:'قم'}])).toBeUndefined()
})

test('suggests valid property facts and leaves saved values and demand ranges intact', () => {
    const schema = {properties:{size:{type:'integer',minimum:30},price:{type:'integer'},rent:{type:'integer',maximum:100},credit:{type:'string'}}}
    const facts = {area:'۱۱۰',totalPrice:'٢٬٥٠٠',monthlyRent:200,mortgagePrice:300}
    expect(fieldSuggestions(schema,facts,{size:180},'file')).toEqual({price:2500})
    expect(fieldSuggestions(schema,facts,{},'request')).toEqual({})
})
