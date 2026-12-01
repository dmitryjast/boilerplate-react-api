// Optional (non-transactional) email categories. Users opt in: everything is off by default (GDPR).
// To add a category: add it here and to UpdateNotificationsDto. Stored in users.notificationPrefs (jsonb), no migration needed
export const NOTIFICATION_CATEGORIES = ['productUpdates', 'tips'] as const

export type NotificationCategory = typeof NOTIFICATION_CATEGORIES[number]

export type NotificationPrefs = Record<NotificationCategory, boolean>

export function isNotificationCategory(value: unknown): value is NotificationCategory {
    return typeof value === 'string' && (NOTIFICATION_CATEGORIES as readonly string[]).includes(value)
}
