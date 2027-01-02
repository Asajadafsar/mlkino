import {useContext} from 'react'
import ExpandMoreRounded from '@mui/icons-material/ExpandMoreRounded'
import {CurrentUserContext} from '../../../Core/CurrentUser'
import {LAND_USE_OPTIONS} from '../constants'
import {OfficeMap} from '../../Location/OfficeMap'
import {PropertyLocationFields} from '../../Location/PropertyLocationFields'
import {Accordion,AccordionSummary,AccordionDetails,Box,FormControlLabel,InputAdornment,Switch,Typography} from '@mui/material'

import {
    PROPERTY_TYPE_OPTIONS,
    STATUS_OPTIONS,
} from '../constants'
import {RangeField} from '../components/RangeField'
import {CustomSelectField, CustomTextField, GridProducer} from '../shared'
import type {ModeStepProps} from '../types'
import {toSelectOptions} from '../utils'
import {SelectOption} from '../../Input/CustomSelectField'
import DatePickerFilter from '../../Filter/DatePicker'
import {useRecordFields} from '../RecordFormScope'

// در «رهن و اجاره» علاوه‌بر گزینه‌های عمومی نوع ملک، «تجاری» و «سوله» هم اضافه می‌شود

// گزینه‌های وضعیت اشغال فایل رهن و اجاره
const occupancyStatusOptions: SelectOption[] = [
    {label: 'تخلیه', value: 'تخلیه'},
    {label: 'تاریخ تخلیه', value: 'تاریخ تخلیه'},
]

// گزینه‌های شرایط پیش‌فرض رهن و اجاره
const mortgageTermsOptions: SelectOption[] = [
    {label: 'چک تخلیه می‌دهم', value: 'چک تخلیه می‌دهم'},
    {label: 'اجاره‌ها را چک می‌دهم', value: 'اجاره‌ها را چک می‌دهم'},
    {label: 'کل اجاره را یکجا پرداخت می‌کنم', value: 'کل اجاره را یکجا پرداخت می‌کنم'},
]

export function BaseStep({property, setProperty, resource, mode, editMode}: ModeStepProps) {
    const fields = useRecordFields()
    const {user}=useContext(CurrentUserContext)
    const isMortgageRent = property.contractType === 'رهن و اجاره'
    const propertyTypeOptions = toSelectOptions(PROPERTY_TYPE_OPTIONS)
    // شارژ ماهانه فقط برای «آپارتمان» معنا دارد
    const isApartment = property.propertyType === 'آپارتمان'

    // وضعیت اشغال و شرایط پیش‌فرض رهن و اجاره فقط برای «ثبت فایل» + «رهن و اجاره» معنا دارند
    const isMortgageRentFile = isMortgageRent && mode === 'file'
    // فیلد تاریخ تخلیه فقط وقتی وضعیت اشغال «تاریخ تخلیه» انتخاب شده باشد
    const showVacateDate = isMortgageRentFile && property.occupancyStatus === 'تاریخ تخلیه'

    const additionalFields = [
                          <FormControlLabel key="allowOnlineChat" label="گفتگوی آنلاین برای این فایل" control={<Switch
                              checked={property.allowOnlineChat !== false}
                              onChange={(_, checked) => setProperty(previous => ({...previous, allowOnlineChat: checked}))}
                          />} />,
                          <CustomTextField key="virtualTourUrl" name="virtualTourUrl" setData={setProperty} resource={resource} label="لینک تور مجازی" defaultValue={property.virtualTourUrl||''} />,
                          <CustomTextField key="otherLink" name="otherLink" setData={setProperty} resource={resource} label="لینک تکمیلی مجاز" defaultValue={property.otherLink||''} />,
                          <CustomTextField
                              key="eitaa"
                              name="eitaa"
                              setData={setProperty}
                              resource={resource}
                              label="لینک ایتا"
                              defaultValue={property.virtualTourLink?.eitaa ?? ''}
                              change={e=>setProperty(prev=>({...prev,virtualTourLink:{...prev.virtualTourLink,eitaa:e.target.value}}))}
                          />,
                          <CustomTextField
                              key="telegram"
                              name="telegram"
                              setData={setProperty}
                              resource={resource}
                              label="لینک تلگرام"
                              defaultValue={property.virtualTourLink?.telegram ?? ''}
                              change={e=>setProperty(prev=>({...prev,virtualTourLink:{...prev.virtualTourLink,telegram:e.target.value}}))}
                          />,
                          <CustomTextField
                              key="instagram"
                              name="instagram"
                              setData={setProperty}
                              resource={resource}
                              label="لینک اینستاگرام"
                              defaultValue={property.virtualTourLink?.instagram ?? ''}
                              change={e=>setProperty(prev=>({...prev,virtualTourLink:{...prev.virtualTourLink,instagram:e.target.value}}))}
                          />,

    ]
    return (
        <><GridProducer
            sx={{marginBottom: '16px'}}
            data={[
                ...(mode === 'file' && ['agency', 'expert'].includes(user.role) ? [
                    <CustomSelectField key="publicationStatus" name="publicationStatus" setData={setProperty} resource={resource}
                        label="وضعیت انتشار" value={property.publicationStatus || property.publication_state || 'draft'}
                        disabled={user.role === 'expert' && user.permissions?.can_publish === false && property.publication_state === 'published'}
                        helperText={user.role === 'expert' && user.permissions?.can_publish === false
                            ? 'انتشار عمومی و خارج‌کردن فایل منتشرشده از لندینگ در اختیار مدیر دفتر است.'
                            : 'برای نمایش در لندینگ «منتشرشده» را انتخاب کنید؛ فعال‌بودن فایل به‌تنهایی کافی نیست.'}
                        options={[
                            ...(user.role !== 'expert' || user.permissions?.can_publish !== false || property.publication_state === 'published'
                                ? [{label:'منتشرشده',value:'published'}] : []),
                            {label:'پیش‌نویس',value:'draft'}, {label:'در انتظار بررسی',value:'pending'},
                        ]}/>,
                ] : []),
                // «وضعیت» فقط برای ثبت فایل معنا دارد
                ...(mode === 'file' && editMode
                    ? [
                          <CustomSelectField
                              key="status"
                              name="status"
                              setData={setProperty}
                              resource={resource}
                              label="وضعیت ملک"
                              defaultValue={property.status}
                              options={toSelectOptions(STATUS_OPTIONS)}
                          />,
                      ]
                    : []),

                ...(mode === 'request' && isMortgageRent
                    ? [
                          <DatePickerFilter
                              key="occupancyDate"
                              mode="controlled"
                              item={{label: 'زمان تصرف'}}
                              value={property.occupancyDate ?? null}
                              onChange={(value) =>
                                  setProperty((prev) => ({
                                      ...prev,
                                      occupancyDate: value ?? '',
                                  }))
                              }
                          />,
                      ]
                    : []),

                mode === 'request' && <CustomSelectField
                    key="priority" name="priority" setData={setProperty} resource={resource}
                    label="سطح درخواست" defaultValue={property.priority || 'متوسط'}
                    options={toSelectOptions(['متوسط', 'بالا', 'فوری'])}
                />,

                <CustomSelectField
                    key="propertyType"
                    name="propertyType"
                    setData={setProperty}
                    resource={resource}
                    label="نوع ملک (الزامی)"
                    defaultValue={property.propertyType}
                    options={propertyTypeOptions}
                />,

                ...(property.propertyType === 'زمین' ? [<CustomSelectField
                    key="landUse"
                    name="landUse"
                    setData={setProperty}
                    resource={resource}
                    label="کاربری زمین"
                    defaultValue={property.landUse || ''}
                    options={toSelectOptions(LAND_USE_OPTIONS)}
                />] : []),

                // شارژ ماهانه فقط وقتی نوع ملک «آپارتمان» باشد نمایش داده می‌شود
                ...(isApartment && isMortgageRent
                    ? [
                          mode === 'request' ? (
                              <RangeField
                                  key="monthlyCharge"
                                  baseName="monthlyCharge"
                                  label="شارژ ماهانه"
                                  unit="تومان"
                                  property={property}
                                  setProperty={setProperty}
                                  resource={resource}
                              />
                          ) : (
                              <CustomTextField
                                  key="monthlyCharge"
                                  name="monthlyCharge"
                                  setData={setProperty}
                                  resource={resource}
                                  label="شارژ ماهانه"
                                  defaultValue={property.monthlyCharge}
                                  thousandSeparator
                                  wholeNumber
                                  endIcon={<InputAdornment position="end">تومان</InputAdornment>}
                              />
                          ),
                      ]
                    : []),

                // وضعیت اشغال: فقط در «ثبت فایل» + «رهن و اجاره» نمایش داده می‌شه
                ...(isMortgageRentFile
                    ? [
                          <CustomSelectField
                              key="occupancyStatus"
                              name="occupancyStatus"
                              setData={setProperty}
                              resource={resource}
                              label="وضعیت اشغال"
                              defaultValue={property.occupancyStatus}
                              options={occupancyStatusOptions}
                          />,
                      ]
                    : []),

                // فیلد تاریخ تخلیه فقط وقتی وضعیت اشغال «تاریخ تخلیه» انتخاب شده باشد
                ...(showVacateDate
                    ? [
                          <DatePickerFilter
                              key="vacateDate"
                              mode="controlled"
                              item={{label: 'تاریخ تخلیه'}}
                              value={property.vacateDate ?? null}
                              onChange={(value) =>
                                  setProperty((prev) => ({
                                      ...prev,
                                      vacateDate: value ?? '',
                                  }))
                              }
                          />,
                      ]
                    : []),

                // در «آگهی» شرایط رهن و اجاره گرفته نمی‌شود
                ...(isMortgageRent && mode !== 'ad'
                    ? [
                          <CustomSelectField
                              key="mortgageTerms"
                              name="mortgageTerms"
                              setData={setProperty}
                              resource={resource}
                              label="شرایط پیش‌فرض رهن و اجاره"
                              defaultValue={property.mortgageTerms}
                              options={mortgageTermsOptions}
                          />,
                      ]
                    : []),

                <PropertyLocationFields key="location" property={property} setProperty={setProperty} resource={resource} mode={mode} editMode={editMode}/>,
                // آدرس دقیق در متن آگهی عمومی نمایش داده نمی‌شود
                ...(mode !== 'file'
                    ? []
                    : [
                          <CustomTextField
                              key="address"
                              name="address"
                              onChange={event => setProperty(previous => ({...previous,
                                  address: event.target.value.replace(/[0-9٠-٩]/g, digit =>
                                      String.fromCharCode(1776 + (digit.charCodeAt(0) >= 1632 ? digit.charCodeAt(0) - 1632 : Number(digit)))),
                              }))}
                              resource={resource}
                              label="آدرس (الزامی)"
                              value={property.address || ''}
                              multiline
                              minRows={3}
                          />,
                      ]),
                ...(mode === 'file'
                    ? [<Box key="propertyMap" sx={{gridColumn:'1 / -1',width:'100%'}}><OfficeMap placeLabel="ملک" title={fields.field('propertyMap')?.label} value={{...property,office_address:property.address}} onChange={next=>setProperty(previous=>({...previous,latitude:next.latitude,longitude:next.longitude}))}/></Box>,
                      ]
                    : []),
            ]}
        />
        {mode==='file'&&additionalFields.some(element=>element&&fields.visible(element.props.name||element.key))&&<Accordion className="record-additional-fields" disableGutters elevation={0}>
            <AccordionSummary expandIcon={<ExpandMoreRounded/>}><Typography fontWeight={700} fontSize={13}>لینک‌ها و تنظیمات نمایش</Typography></AccordionSummary>
            <AccordionDetails><GridProducer data={additionalFields}/></AccordionDetails>
        </Accordion>}
        </>
    )
}
