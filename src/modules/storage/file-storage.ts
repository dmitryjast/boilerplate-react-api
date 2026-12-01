// Where uploaded files live. Callers only use this abstract class, so the local folder
// can be replaced with S3 or similar later without touching controllers or services.
// A key is a relative path like 'user-pictures/<uuid>.webp'; it is what we store in the DB.
export abstract class FileStorage {
    abstract put(key: string, data: Buffer): Promise<void>
    abstract delete(key: string): Promise<void>
}

// Public URL of a stored file. Used when sending a key to the client (see User.userPicture).
// For S3 / CDN only this function changes.
export function fileUrl(key: string): string {
    const base = (process.env.PUBLIC_URL || `http://localhost:${process.env.PORT || 3000}`).replace(/\/+$/, '')
    return `${base}/uploads/${key}`
}
