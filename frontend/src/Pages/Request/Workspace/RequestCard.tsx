import {Avatar, Button} from '@mui/material'
import AssignmentOutlined from '@mui/icons-material/AssignmentOutlined'
import VisibilityOutlined from '@mui/icons-material/VisibilityOutlined'
import EditOutlined from '@mui/icons-material/EditOutlined'
import ForumOutlined from '@mui/icons-material/ForumOutlined'
import CloseRounded from '@mui/icons-material/CloseRounded'
import FileImage from '../../Files/FileImage'
import {RequestRecord, requestTitle, requestCode, requestState, requestTone, requestKind, requestLocation, requestArea, requestBudget} from './requestData'
export type RequestActions = {
    view: (r: RequestRecord) => void;
    edit: (r: RequestRecord) => void;
    follow: (r: RequestRecord) => void;
    close: (r: RequestRecord) => void;
    patch: (r: RequestRecord, p: Partial<RequestRecord>) => void;
    manage: boolean;
    busy: boolean;
};
export function RequestOperations({ row, actions, compact = false }: {
    row: RequestRecord;
    actions: RequestActions;
    compact?: boolean;
}) { return <div className={`file-operations${compact ? ' is-compact' : ''}`}><Button className="file-view-button" aria-label={`مشاهده ${requestTitle(row)}`} onClick={() => actions.view(row)}><VisibilityOutlined />{!compact && 'مشاهده'}</Button><Button aria-label={`پیگیری ${requestCode(row)}`} onClick={() => actions.follow(row)}><ForumOutlined />{!compact && 'پیگیری'}</Button>{actions.manage && <><Button disabled={actions.busy} aria-label={`ویرایش ${requestCode(row)}`} onClick={() => actions.edit(row)}><EditOutlined />{!compact && 'ویرایش'}</Button><Button disabled={actions.busy} aria-label={`بستن ${requestCode(row)}`} onClick={() => actions.close(row)}><CloseRounded />{!compact && 'بستن'}</Button></>}</div>; }
export default function RequestCard({ row, actions }: {
    row: RequestRecord;
    actions: RequestActions;
}) { return <article className="property-file-card request-card"><div className="file-card-image"><button className="file-card-open" aria-label={`تصاویر ${requestCode(row)}`} onClick={() => actions.view(row)}>{row.images?.[0] ? <FileImage src={String(row.images[0])} alt={requestTitle(row)} loading="lazy"/> : <span><AssignmentOutlined /><small>درخواست {row.propertyType || 'ملک'}</small></span>}</button><div className="request-card-top"><span className={`request-priority priority-${row.priority === 'فوری' ? 'urgent' : row.priority === 'بالا' ? 'high' : 'normal'}`}>{row.priority || 'عادی'}</span></div><div className="file-image-labels"><span className={`file-status is-${requestTone(row)}`}>{requestState(row)}</span><span className="file-code">{requestCode(row)}</span></div></div><div className="file-card-body"><button className="file-title-button" onClick={() => actions.view(row)}>{requestTitle(row)}</button><p className="request-applicant">♙ {row.requesterName || row.customerName || 'متقاضی مشخص نشده'}</p><p className="file-location">⌖ {requestLocation(row) || 'موقعیت ثبت نشده'}</p><div className="request-card-facts"><span>نوع درخواست: <strong>{requestKind(row)}</strong></span><span>بودجه: <strong>{requestBudget(row)}</strong></span><span>متراژ: <strong>{requestArea(row)}</strong></span><span>تعداد اتاق: <strong>{row.roomCount != null ? Number(row.roomCount).toLocaleString('fa-IR') + ' اتاق' : 'فرقی نمی‌کند'}</strong></span><span>فایل‌های منطبق: <strong>{row.matchedIds ? row.matchedIds.length.toLocaleString('fa-IR') : '—'}</strong></span></div><div className="file-registrar"><Avatar>{row.expertName?.slice(0, 1) || '؟'}</Avatar><span><small>کارشناس مسئول</small><strong>{row.expertName || 'تعیین نشده'}</strong></span></div><RequestOperations row={row} actions={actions}/></div></article>; }
