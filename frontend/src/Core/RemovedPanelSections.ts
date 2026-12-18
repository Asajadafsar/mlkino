export function isRemovedPanelSectionLink(value: string) {
    try {
        const {pathname} = new URL(value, 'https://mlkino.com/')
        return /^\/(?:panel\/)?(?:assignments|routing-settings|seller-requests)(?:\/|$)/.test(pathname)
    } catch {
        return false
    }
}
