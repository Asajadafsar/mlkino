import {HeroActions} from '../Workspace/HeroActions'
import {useSectionAppearance} from '../../Core/useSectionAppearance'
import {ReactNode} from 'react'
import {DescriptionOutlined,HeadsetMicOutlined} from '@mui/icons-material'
import './managementWorkspace.css'
export function ManagementHero({tickets=false,admin=false,action}:{tickets?:boolean;admin?:boolean;action?:ReactNode}){const copy=useSectionAppearance(tickets?(admin?'مدیریت تیکت‌ها و پشتیبانی':'تیکت‌ها و پشتیبانی'):'مدیریت قراردادها',tickets?(admin?'درخواست‌ها را بررسی کنید، پاسخ دهید و روند رسیدگی را مدیریت نمایید.':'درخواست خود را ثبت کنید و پاسخ‌ها و روند رسیدگی را در یک‌جا دنبال کنید.'):'ایجاد، مشاهده و مدیریت تمامی قراردادهای ملکی',tickets?'/assets/support-3d.webp':'');return <header className={'panel-section-hero management-hero '+(tickets?'is-support':'')} style={{'--management-image':"url('/assets/estate-hero-v1.webp')"} as React.CSSProperties}><span>{tickets?<HeadsetMicOutlined/>:<DescriptionOutlined/>}</span><div><h1>{copy.title}</h1><p>{copy.description}</p><HeroActions className="hero-actions-below">{action}</HeroActions></div>{copy.image&&<img src={copy.image} alt=""/>}</header>}
