export function isRemovedPanelSectionLink(value: string) {
    try {
        const {pathname} = new URL(value, 'https://mlkino.com/')
        return /^\/(?:panel\/)?seller-requests(?:\/|$)/.test(pathname)
    } catch {
        return false
    }
}
