import {categorySuggestion, draftIssues, fieldSuggestions, locationSuggestion, type AdDraft} from './divarDraft'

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

test('only selects official matching categories and never converts requests into sale ads', () => {
    const options = [{slug:'apartment-sell',display:'فروش آپارتمان'},{slug:'apartment-rent',display:'اجاره آپارتمان'}]
    expect(categorySuggestion('file', {propertyType:'آپارتمان',contractType:'فروش'}, options)?.slug).toBe('apartment-sell')
    expect(categorySuggestion('file', {propertyType:'آپارتمان',contractType:'رهن و اجاره'}, options)?.slug).toBe('apartment-rent')
    expect(categorySuggestion('request', {propertyType:'آپارتمان'}, options)).toBeUndefined()
    expect(categorySuggestion('request', {propertyType:'آپارتمان'}, [...options,{slug:'wanted-apartment',display:'درخواست آپارتمان'}])?.slug).toBe('wanted-apartment')
    expect(categorySuggestion('file', {propertyType:'نامعلوم'}, options)).toBeUndefined()
})

test('preserves valid zero and basement values when the official schema permits them', () => {
    const schema = {properties: {floor: {type: 'integer', minimum: -2}, rooms: {type: 'integer', minimum: 0}, rent: {type: 'integer', minimum: 0}, credit: {type: 'integer', minimum: 0}, size: {type: 'integer', minimum: 1}}}
    expect(fieldSuggestions(schema, {floor: '۰', roomCount: 0, monthlyRent: '٠', mortgagePrice: 0, area: 0}, {}, 'file')).toEqual({floor: 0, rooms: 0, rent: 0, credit: 0})
    expect(fieldSuggestions(schema, {floor: '-۱'}, {}, 'file')).toEqual({floor: -1})
    expect(fieldSuggestions(schema, {floor: -3, monthlyRent: -1}, {}, 'file')).toEqual({})
})

const complete: AdDraft = {title: 'آگهی ملک', description: 'توضیحات ملک', category: 'apartment-rent', city: 'qom', business: 'fixture', fields: {floor: 0, parking: false}, images: [], chat_enabled: true, hide_phone: false}
test('publication validates required fields, types and bounds while zero and false remain valid', () => {
    const schema = {required: ['floor', 'parking'], properties: {floor: {type: 'integer', minimum: -1, maximum: 10}, parking: {type: 'boolean'}}}
    expect(draftIssues(complete, schema, true)).toEqual({})
    expect(draftIssues({...complete, fields: {}}, schema)).toEqual({})
    expect(draftIssues({...complete, fields: {}}, schema, true)['fields.floor']).toBeTruthy()
    expect(draftIssues({...complete, fields: {floor: 11, parking: 'false'}}, schema, true)).toEqual(expect.objectContaining({'fields.floor': expect.any(String), 'fields.parking': expect.any(String)}))
    expect(draftIssues({...complete, title: '  ', chat_enabled: false, hide_phone: true}, schema)).toHaveProperty('contact')
})

test('publication validates enum values, array items and string lengths', () => {
    const schema = {properties: {rooms: {type: 'integer', enum: [0, 1, 2]}, features: {type: 'array', minItems: 1, items: {type: 'string', enum: ['parking']}}, note: {type: 'string', minLength: 2, maxLength: 10}}}
    const fields = {rooms: 0, features: ['parking'], note: 'متن'}
    expect(draftIssues({...complete, fields}, schema, true)).toEqual({})
    expect(Object.keys(draftIssues({...complete, fields: {rooms: true, features: [17], note: 'x'}}, schema, true))).toEqual(['fields.rooms', 'fields.features', 'fields.note'])
})
