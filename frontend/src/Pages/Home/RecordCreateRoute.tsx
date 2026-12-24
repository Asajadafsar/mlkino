import {CreateFormRoute} from './CreateFormRoute'
import {FilesCreate} from '../Files/Create/FilesCreate'
import {RequestCreate} from '../Request/Create/RequestCreate'
import {OwnersRequestCreate} from '../OwnersRequest/Create/OwnersRequestCreate'

type CreateKind = 'file' | 'request' | 'owner'

export function RecordCreateRoute({kind}: {kind: CreateKind}) {
    // Reset both the draft and the form's internal step/field state before the next form renders.
    return <CreateFormRoute key={kind}>{props => kind === 'request' ? <RequestCreate {...props}/>
        : kind === 'owner' ? <OwnersRequestCreate {...props}/> : <FilesCreate {...props}/>}</CreateFormRoute>
}
