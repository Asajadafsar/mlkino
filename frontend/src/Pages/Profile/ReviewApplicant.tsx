import {Avatar, Box, Button, Chip, Divider, Stack, Typography} from '@mui/material'
import BadgeOutlined from '@mui/icons-material/BadgeOutlined'

export type ProfileValue = string | number | boolean | string[] | null
export type Applicant = {
    id: number; name: string; phone: string; role: string; email?: string; avatar?: string; role_label: string
    status_label: string; verification_label: string; national_code?: string; birth_date?: string
    postal_code?: string; province?: string; city?: string; address?: string; office_code?: string
    national_card?: string; agency_profile?: Record<string, ProfileValue>; expert_profile?: Record<string, ProfileValue>
}

export const fieldLabels: Record<string, string> = {
    agency_name: 'نام دفتر', occupancy_type: 'نوع مالکیت', lease_end_date: 'پایان اجاره', landline: 'تلفن ثابت',
    office_province: 'استان دفتر', office_city: 'شهر دفتر', office_district: 'منطقه', office_neighborhood: 'محله',
    office_address: 'نشانی دفتر', description: 'توضیحات دفتر', has_business_license: 'پروانهٔ کسب',
    license_number: 'شمارهٔ پروانه', license_expires_at: 'پایان اعتبار پروانه', job_title: 'عنوان شغلی',
    specialties: 'تخصص‌ها', experience_years: 'سابقهٔ کار (سال)', job_details: 'توضیحات و رزومه',
    expert_code: 'کد کارشناس', agency_name_for_expert: 'دفتر محل همکاری', commission_share_rate: 'درصد سهم کارشناس',
    office_verification_status: 'وضعیت احراز دفتر', marital_status: 'وضعیت تأهل', latitude: 'عرض جغرافیایی',
    longitude: 'طول جغرافیایی',
}

export function displayProfileValue(value: ProfileValue | undefined) {
    if (typeof value === 'boolean') return value ? 'دارد' : 'ندارد'
    if (typeof value === 'number') return value.toLocaleString('fa-IR')
    if (Array.isArray(value)) return value.join('، ') || '—'
    const labels: Record<string, string> = {
        owner: 'ملکی', tenant: 'اجاره‌ای', single: 'مجرد', married: 'متأهل', verified: 'تأیید شده',
        rejected: 'رد شده', pending: 'در انتظار بررسی', not_started: 'شروع نشده',
    }
    return value ? labels[value] || value : '—'
}

function Facts({values}: {values: [string, ProfileValue | undefined][]}) {
    return <Box component="dl" sx={{display: 'grid', gridTemplateColumns: {xs: '1fr 1fr', sm: 'repeat(3,minmax(0,1fr))'}, gap: 1.25, my: 0}}>
        {values.map(([label, value]) => <Box key={label} sx={{bgcolor: 'action.hover', borderRadius: 2, px: 1.5, py: 1}}>
            <Typography component="dt" variant="caption" color="text.secondary">{label}</Typography>
            <Typography component="dd" variant="body2" sx={{m: 0, mt: 0.5, overflowWrap: 'anywhere', whiteSpace: 'pre-wrap'}}>{displayProfileValue(value)}</Typography>
        </Box>)}
    </Box>
}

export function ReviewApplicant({applicant}: {applicant: Applicant}) {
    const office = applicant.agency_profile
    const expert = applicant.expert_profile
    return <Stack component="section" spacing={2} aria-label="پروندهٔ متقاضی">
        <Stack direction="row" gap={1.5} alignItems="center">
            <Avatar src={applicant.avatar} sx={{width: 50, height: 50}}>{applicant.name?.[0]}</Avatar>
            <Box sx={{minWidth: 0}}>
                <Typography fontWeight={800}>{applicant.name || 'متقاضی'}</Typography>
                <Typography variant="caption" color="text.secondary">{applicant.role_label}</Typography>
            </Box>
            <Chip size="small" variant="outlined" label={applicant.status_label} sx={{marginInlineStart: 'auto'}}/>
        </Stack>
        <Facts values={[
            ['شماره همراه', applicant.phone], ['کد ملی', applicant.national_code], ['احراز هویت', applicant.verification_label],
            ['ایمیل', applicant.email], ['تاریخ تولد', applicant.birth_date], ['کد پستی', applicant.postal_code],
            ['استان', applicant.province], ['شهر', applicant.city], ['نشانی شخصی', applicant.address],
        ]}/>
        {applicant.national_card && <Button component="a" href={applicant.national_card} target="_blank" rel="noopener noreferrer" startIcon={<BadgeOutlined/>}
            size="small" variant="outlined" sx={{alignSelf: 'flex-start'}}>دریافت تصویر کارت ملی</Button>}
        {office && <>
            <Divider/>
            <Typography fontWeight={800}>پروفایل فعلی دفتر</Typography>
            <Facts values={[
                ['کد دفتر', applicant.office_code], ...['agency_name', 'office_verification_status', 'landline', 'office_province', 'office_city',
                    'office_district', 'office_neighborhood', 'office_address', 'occupancy_type', 'lease_end_date', 'has_business_license', 'license_number',
                    'license_expires_at', 'marital_status', 'latitude', 'longitude', 'description'].map(key => [fieldLabels[key], office[key]] as [string, ProfileValue]),
            ]}/>
            <Stack direction="row" gap={1} flexWrap="wrap">
                {typeof office.logo === 'string' && <Button component="a" href={office.logo} target="_blank" rel="noopener noreferrer" variant="outlined" size="small">لوگوی فعلی</Button>}
                {typeof office.license_image === 'string' && <Button component="a" href={office.license_image} target="_blank" rel="noopener noreferrer" variant="outlined" size="small">دریافت پروانهٔ کسب</Button>}
            </Stack>
        </>}
        {expert && <>
            <Divider/>
            <Typography fontWeight={800}>پروفایل فعلی کارشناسی</Typography>
            <Facts values={[
                [fieldLabels.agency_name_for_expert, expert.agency_name],
                ...['expert_code', 'job_title', 'specialties', 'experience_years', 'commission_share_rate', 'job_details'].map(key => [fieldLabels[key], expert[key]] as [string, ProfileValue]),
            ]}/>
            {typeof expert.professional_document === 'string' && <Button component="a" href={expert.professional_document} target="_blank"
                rel="noopener noreferrer" variant="outlined" size="small" sx={{alignSelf: 'flex-start'}}>دریافت مدرک کارشناسی</Button>}
        </>}
    </Stack>
}
