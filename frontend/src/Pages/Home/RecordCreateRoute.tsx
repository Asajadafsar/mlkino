import {CreateFormRoute} from './CreateFormRoute'
import {FilesCreate} from '../Files/Create/FilesCreate'
import {RequestCreate} from '../Request/Create/RequestCreate'
import {OwnersRequestCreate} from '../OwnersRequest/Create/OwnersRequestCreate'
import {recordLocation, useProfileLocation} from '../../Components/Location/profileLocation'

type CreateKind = 'file' | 'request' | 'owner'

export function RecordCreateRoute({kind}: {kind: CreateKind}) {
    // Reset both the draft and the form's internal step/field state before the next form renders.
    const location = useProfileLocation()
    return <CreateFormRoute key={kind} initialData={recordLocation(location, kind === 'request')}>{props => kind === 'request' ? <RequestCreate {...props}/>
        : kind === 'owner' ? <OwnersRequestCreate {...props}/> : <FilesCreate {...props}/>}</CreateFormRoute>
}
